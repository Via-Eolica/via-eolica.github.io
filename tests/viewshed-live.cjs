/* Network integration: real project catalogue coordinates, real terrain tiles and MapLibre 4.7.1.
   User-selected Vestas scenario parameters, not verified project specifications. */
'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'..');
const maplibre=require.resolve('maplibre-gl');
const geotiff=path.resolve(path.dirname(require.resolve('geotiff')),'../dist-browser/geotiff.js');
const projects=JSON.parse(fs.readFileSync(path.join(root,'data/wind-projects.geojson'),'utf8'));
const features=projects.features.filter(f=>f.properties.project_id==='lozenec').slice(0,2);
assert.equal(features.length,2);
const fixture={type:'FeatureCollection',projects:projects.projects.filter(p=>p.id==='lozenec'),features};
const html=`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><style>html,body,#map{height:100%;margin:0}#veToolsMenu{position:fixed;z-index:101;top:10px;left:10px}</style></head><body><div id="veToolsMenu"><div class="prow"></div></div><div id="map"></div><script src="maplibre-gl.js"></script><script>
var baseStyle=()=>({version:8,sources:{dem:{type:'raster-dem',encoding:'terrarium',tileSize:256,maxzoom:13,tiles:['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png']},boundary:{type:'geojson',data:{type:'FeatureCollection',features:[]}}},layers:[{id:'background',type:'background',paint:{'background-color':'#e5e9e9'}},{id:'wxnat-line',type:'line',source:'boundary'}]});
var map=new maplibregl.Map({container:'map',style:baseStyle(),center:${JSON.stringify(features[0].geometry.coordinates)},zoom:10,attributionControl:false});
</script><script src="viewshed-core.js" defer></script><script src="viewshed.js" defer></script></body></html>`;
(async()=>{
 const server=http.createServer((req,res)=>{const p=new URL(req.url,'http://localhost').pathname;
   if(p==='/'){res.setHeader('content-type','text/html; charset=utf-8');res.end(html);return;}
   if(p.startsWith('/data/wind-')){res.setHeader('content-type','application/json');res.end(JSON.stringify(p.includes('existing')?{type:'FeatureCollection',features:[]}:fixture));return;}
   if(p==='/maplibre-gl.js'){res.setHeader('content-type','application/javascript');res.end(fs.readFileSync(maplibre));return;}
   if(p==='/vendor/geotiff-2.1.3.js'){res.setHeader('content-type','application/javascript');res.end(fs.readFileSync(geotiff));return;}
   if(['/viewshed-core.js','/viewshed-worker.js','/viewshed-chm.js','/viewshed.js'].includes(p)){res.setHeader('content-type','application/javascript; charset=utf-8');res.end(fs.readFileSync(path.join(root,p)));return;}
   res.writeHead(404);res.end();
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
   browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
   const context=await browser.newContext({viewport:{width:1100,height:800},acceptDownloads:true});
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error('Page error:',e.message);});
   page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.log(m.type()+': '+m.text());});
   await page.goto('http://127.0.0.1:'+server.address().port);
   await page.waitForFunction(()=>map.loaded());
   await page.locator('#veViewshedMenuButton').click();
   await page.locator('#veViewshedPark option[value="project:lozenec"]').waitFor({state:'attached'});
   await page.locator('#veViewshedPark').selectOption('project:lozenec');
   assert.match(await page.locator('#veViewshedPanel').innerText(),/Vestas V172-7\.2 MW · HH 166 m · RD 172 m · tip 252 m/);
   await page.getByLabel('Radius (km)',{exact:true}).selectOption('5');
   assert.equal(await page.locator('#veViewshedCanopy').isChecked(),true);
   await page.locator('#veViewshedCanopy').uncheck();
   await page.locator('#veViewshedRun').click();
   try{await page.getByText('Analysis complete.',{exact:true}).waitFor({timeout:180000});}catch(e){console.error('Analysis status:',await page.locator('#veViewshedStatus').innerText());throw e;}
   await page.waitForFunction(()=>map.loaded()&&map.isSourceLoaded('ve-viewshed-source'));
   const layerOrder=await page.evaluate(()=>map.getStyle().layers.map(l=>l.id));
   assert.ok(layerOrder.indexOf('ve-viewshed-raster')<layerOrder.indexOf('wxnat-line')&&layerOrder.includes('ve-viewshed-raster'));
   const filePromise=page.waitForEvent('download');await page.getByRole('button',{name:'Export CSV'}).click();const download=await filePromise;
   const csv=fs.readFileSync(await download.path(),'utf8').trim().split('\n');
   const rows=csv.slice(1).map(l=>l.split(',').map(Number));
   assert.ok(rows.length>1000,'expected a nontrivial raster');
   assert.ok(rows.every(r=>r.length===8&&r.every(Number.isFinite)&&r[2]+r[3]<=r[4]&&r[5]+r[6]<=r[7]));
   assert.ok(rows.every(r=>r[3]===0&&r[6]===0),'all DEM paths should be known in test extent');
   assert.ok(rows.some(r=>r[2]===2),'real terrain scenario has overlapping theoretical visibility');
   assert.ok(rows.every(r=>r[5]===Number(r[2]>0)&&r[7]===1),'one selected park');
   console.log('REAL DEM TEST: project',fixture.projects[0].name,'positions',features.map(f=>f.geometry.coordinates),'; scenario Vestas V172-7.2 MW HH=166 m, RD=172 m (not permit data); sampled cells',rows.length,'with visibility',rows.filter(r=>r[2]>0).length,'screened',rows.filter(r=>r[2]===0).length,'two turbines visible',rows.filter(r=>r[2]===2).length);
   // Same coordinates and Vestas scenario: live CHM must never increase known visibility.
   await page.locator('#veViewshedCanopy').check();
   await page.locator('#veViewshedRun').click();
   try{await page.waitForFunction(()=>/^(Analysis complete\.|Completed with missing data)/.test(document.querySelector('#veViewshedStatus').textContent),{},{timeout:180000});}
   catch(e){console.error('CHM analysis status:',await page.locator('#veViewshedStatus').innerText());throw e;}
   assert.match(await page.locator('#veViewshedPanel').innerText(),/Terrain \+ vegetation CHMv2/);
   await page.waitForFunction(()=>map.loaded()&&map.isSourceLoaded('ve-viewshed-source'));
   const chmPromise=page.waitForEvent('download');await page.getByRole('button',{name:'Export CSV'}).click();const chmFile=await chmPromise;
   assert.match(chmFile.suggestedFilename(),/-chm\.csv$/);
   const veg=fs.readFileSync(await chmFile.path(),'utf8').trim().split('\n').slice(1).map(l=>l.split(',').map(Number));
   assert.equal(veg.length,rows.length);
   for(let i=0;i<rows.length;i++){assert.deepEqual(veg[i].slice(0,2),rows[i].slice(0,2));assert.ok(veg[i][2]<=rows[i][2],'CHM cannot increase known visibility');}
   const reduced=veg.filter((r,i)=>r[3]===0&&r[2]<rows[i][2]).length;
   assert.ok(reduced>0,'real canopy must screen some cells');
   console.log('REAL CHM TEST: cells',veg.length,'visible',veg.filter(r=>r[2]>0).length,'screened relative to terrain-only (known cells)',reduced,'unknown',veg.filter(r=>r[3]>0).length);
   await page.evaluate(()=>{map.setStyle(baseStyle(),{diff:false});});
   await page.waitForFunction(()=>map.loaded()&&map.getLayer('ve-viewshed-raster')&&map.isSourceLoaded('ve-viewshed-source'));
   await page.getByRole('button',{name:'Clear',exact:true}).click();
   assert.equal(await page.evaluate(()=>!!map.getLayer('ve-viewshed-raster')),false);
   assert.deepEqual(errors,[]);
   console.log('PASS: live AWS terrain, real MapLibre local XYZ raster source and style recreation, project coordinates, real DEM cumulative counts, CSV. Not field validation.');
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(err=>{console.error(err);process.exitCode=1;});
