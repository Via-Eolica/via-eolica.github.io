// Real CORS/PMTiles/full-geometry checks from the production site's origin.
import {chromium} from 'playwright-core';
const complete=process.env.VE_REQUIRE_COMPLETE==='1';
const browser=await chromium.launch({headless:true,
 executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',
 args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
const page=await browser.newPage({viewport:{width:1420,height:900}});
const driveRequests=[];
page.on('request',request=>{
 const url=new URL(request.url());
 if(url.hostname==='drive.google.com'||url.pathname.startsWith('/drive/v3/'))driveRequests.push(url.hostname+url.pathname);
});
try{
 await page.goto(process.env.VE_SITE||'https://via-eolica.github.io/',{waitUntil:'domcontentloaded',timeout:90000});
 await page.addScriptTag({url:'https://via-eolica.github.io/vendor/pmtiles.js'});
 await page.addScriptTag({url:'https://via-eolica.github.io/vendor/turf.min.js'});
 const control=await page.evaluate(async requireComplete=>{
   const base='https://raw.githubusercontent.com/Via-Eolica/via-eolica.github.io/dataset-cadastre-original/';
   const response=await fetch(base+'manifest.json?v='+Date.now(),{cache:'no-store'});
   if(!response.ok)throw Error('Cadastral manifest HTTP '+response.status);
   const index=await response.json();
   if(requireComplete&&(index.ready!==true||index.archive_count!==5103))throw Error('National cadastre not ready');
   if(index.archive_count<20||!index.tiles?.length)throw Error('Verified cadastral baseline is absent');
   const source=index.files[0],sourceResponse=await fetch(base+source.path);
   if(!sourceResponse.ok)throw Error('Original geometry HTTP '+sourceResponse.status);
   const compressed=await sourceResponse.arrayBuffer();
   if(compressed.byteLength!==source.bytes)throw Error('Truncated original geometry');
   const digest=await crypto.subtle.digest('SHA-256',compressed);
   const hash=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');
   if(hash!==source.sha256)throw Error('Original geometry SHA-256 mismatch');
   const text=await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
   const rows=text.trimEnd().split('\n');
   if(rows.length!==source.count)throw Error('Original feature count mismatch');
   const feature=JSON.parse(rows[0]),point=turf.pointOnFeature(feature),center=point.geometry.coordinates;
   const archiveEntry=index.tiles.find(t=>t.batch==='cadastre-batches-0001-0002')||index.tiles[0];
   const url=base+archiveEntry.file+'?v='+archiveEntry.sha256;
   const range=await fetch(url,{headers:{Range:'bytes=0-16383'},mode:'cors'});
   const prefix=new Uint8Array(await range.arrayBuffer());
   if(range.status!==206||prefix.byteLength!==16384||new TextDecoder().decode(prefix.slice(0,7))!=='PMTiles'||prefix[7]!==3)
      throw Error('CORS byte-range PMTiles response is invalid');
   const archive=new pmtiles.PMTiles(url),header=await archive.getHeader();
   const z=Math.min(14,header.maxZoom),n=2**z,lat=center[1]*Math.PI/180;
   const x=Math.floor((center[0]+180)/360*n),y=Math.floor((1-Math.log(Math.tan(lat)+1/Math.cos(lat))/Math.PI)/2*n);
   const tile=await archive.getZxy(z,x,y);
   if(!tile?.data?.byteLength)throw Error('Representative original parcel has no visual tile');
   window.veCadastreBrowserControl={index,feature,center};
   return {archives:index.archive_count,ready:index.ready,identifier:feature.properties.cadnum,
     verified_features:source.count,range_status:range.status,range_bytes:prefix.byteLength,
     tile_bytes:tile.data.byteLength,minzoom:header.minZoom,maxzoom:header.maxZoom};
 },complete);
 console.log('PASS BROWSER CADASTRE CORS / RANGES / ORIGINAL SHA256',JSON.stringify(control));
 if(complete){
   await page.waitForFunction(()=>document.getElementById('veCadastreEnabled')&&!document.getElementById('veCadastreEnabled').disabled,
      undefined,{timeout:120000});
   await page.evaluate(()=>{
     const m=typeof map!=='undefined'?map:window.map;
     m.jumpTo({center:window.veCadastreBrowserControl.center,zoom:15});
   });
   await page.locator('#cadPanel .ve-flat-main-check').check();
   await page.waitForFunction(()=>{
     const m=typeof map!=='undefined'?map:window.map;
     return Object.keys(m.getStyle().sources).filter(id=>id.startsWith('ve-kais-'))
       .some(id=>m.isSourceLoaded(id)&&m.querySourceFeatures(id,{sourceLayer:'cadastral_parcels'}).length>0);
   },undefined,{timeout:120000});
   const stats=await page.evaluate(async()=>{
     if(!await window.veCadastreStatsReady())throw Error('Full cadastral geometry unavailable');
     const feature=window.veCadastreBrowserControl.feature,point=turf.pointOnFeature(feature);
     const polygon=turf.buffer(point,0.01,{units:'kilometers',steps:8});
     const cut=turf.intersect(polygon,feature),expected=cut?turf.area(cut):0;
     if(!(expected>0))throw Error('Control polygon has no positive original intersection');
     const source=window.veCadastreStatsSource(),hits=[];
     if(!source?.available)throw Error('Cadastral source absent from polygon statistics');
     await source.processPolygon(polygon,turf,x=>hits.push(x),()=>{});
     const hit=hits.find(x=>x.featureId===String(feature.properties.cadnum));
     if(!hit||Math.abs(hit.area-expected)>Math.max(1e-5,expected*1e-8))throw Error('Full cadastral intersection mismatch');
     return {identifier:hit.featureId,area_m2:hit.area,intersections:hits.length,method:source.method};
   });
   console.log('PASS LIVE MAP LAYER / ORIGINAL CADASTRAL INTERSECTION',JSON.stringify(stats));
   // Both overlays must share a working PMTiles protocol in the same map.
   await page.evaluate(()=>{
     const cb=document.getElementById('vePhysicalEnabled');cb.checked=true;cb.dispatchEvent(new Event('change',{bubbles:true}));
   });
   await page.waitForFunction(()=>{
     const m=typeof map!=='undefined'?map:window.map;
     return m.getSource('ve-physical-2025')&&m.isSourceLoaded('ve-physical-2025');
   },undefined,{timeout:120000});
   console.log('PASS SHARED PMTILES PROTOCOL WITH PHYSICAL BLOCKS');
 }
 if(driveRequests.length)throw Error('Unexpected runtime dependency on Drive: '+driveRequests.join(','));
 console.log('PASS NO GOOGLE DRIVE RUNTIME REQUESTS');
}finally{await browser.close();}
