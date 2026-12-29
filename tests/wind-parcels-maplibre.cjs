// Real MapLibre 4.7.1 (the exact deployed vendor file), no real credentials or writes.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs');
const {encode,OWNER,REPO,PUBLIC_REPO}=require('../wind-parcels.js');
const vendor=process.env.MAPLIBRE_PATH;
if(!vendor||!fs.existsSync(vendor+'/maplibre-gl-4.7.1.js'))throw Error('Missing exact deployed MapLibre bundle');
const html=`<!DOCTYPE html><html lang="bg"><head><link rel="stylesheet" href="/maplibre.css"></head><body style="margin:0"><div id="panel" style="width:340px"></div><div id="map" style="position:fixed;left:360px;right:0;top:0;bottom:0"></div><script src="/maplibre.js"></script><script src="/wind-parcels.js"></script><script>
const m=new maplibregl.Map({container:'map',style:{version:8,sources:{},layers:[]},center:[25.004,42],zoom:14.5,attributionControl:false});window.m=m;window.normalClicks=0;
const features=[25,25.008].map((x,i)=>({type:'Feature',geometry:{type:'Polygon',coordinates:[[[x-.001,41.999],[x+.001,41.999],[x+.001,42.001],[x-.001,42.001],[x-.001,41.999]]]},properties:{cadnum:'12345.1.'+(i+1),scope_ekatte:'12345',AREA:1234}}));
m.on('load',()=>{
 m.addSource('ve-ne-cadastre',{type:'geojson',data:{type:'FeatureCollection',features},tolerance:0});m.addLayer({id:'parcel-fill',type:'fill',source:'ve-ne-cadastre',paint:{'fill-color':'#666','fill-opacity':0}});m.addLayer({id:'parcel-outline',type:'line',source:'ve-ne-cadastre',paint:{'line-color':'#444','line-width':2}});
 const ctl=veWindParcelsMount(m,document.querySelector('#panel'));
 const choose=point=>m.queryRenderedFeatures(point,{layers:['parcel-fill']}).map(hit=>features.find(f=>f.properties.cadnum===hit.properties.cadnum)).filter(Boolean).map(exact=>({id:exact.properties.cadnum,exact,admin:{province:'Test',municipality:'Test',land:'Test'},revision:'a'.repeat(40)}));
 let popup;ctl.setBoxSelector({ready:()=>m.isSourceLoaded('ve-ne-cadastre')?null:'boxLoading',select:choose,selectPoint:choose,closePopup:()=>{popup?.remove();popup=null;}});
 // The shipped cadastral popup checks the same controller before opening.
 m.on('click',e=>{if(ctl.handleParcelClick?.(e.point,e.originalEvent))return;normalClicks++;const hit=m.queryRenderedFeatures(e.point,{layers:['parcel-fill']})[0];if(hit){popup?.remove();popup=new maplibregl.Popup({closeOnClick:false}).setLngLat(e.lngLat).setText('Parcel attributes').addTo(m);}});
 window.realReady=true;
});</script></body></html>`;
const server=http.createServer((req,res)=>{if(req.url.startsWith('/?')){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(html);}const f={'/maplibre.js':vendor+'/maplibre-gl-4.7.1.js','/maplibre.css':vendor+'/maplibre-gl-4.7.1.css','/wind-parcels.js':'wind-parcels.js'}[req.url];if(!f){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':req.url.endsWith('.css')?'text/css':'application/javascript'});res.end(fs.readFileSync(f));});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1200,height:680}});page.on('pageerror',err=>console.error(err));
  await page.route('https://api.github.com/**',async route=>{const req=route.request(),headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,content-type,accept'};if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});let body;
   if(req.url().endsWith('/user'))body={login:OWNER};else if(req.method()==='POST'&&req.url().endsWith('/git/blobs'))body={sha:'66b7952b5620e1b78e0b4962e73e13f1151f6918'};else if(req.method()==='GET'&&req.url().includes('/repos/'+PUBLIC_REPO+'/'))body={sha:'1'.repeat(40)};else if(req.method()==='GET'&&req.url().includes('/repos/'+REPO+'/')){const str='{"type":"FeatureCollection","features":[]}';body={type:'file',size:str.length,sha:'1'.repeat(40),encoding:'base64',content:encode(str)};}else throw Error('Unexpected request in read-only browser fixture: '+req.method());
   return route.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify(body)});});
  await page.goto('http://127.0.0.1:'+server.address().port+'/?private=1');await page.waitForFunction(()=>window.realReady&&m.isSourceLoaded('ve-ne-cadastre'));
  await page.locator('input[type=password]').fill('github_pat_browser_fixture');await page.getByRole('button',{name:'Отключи редактирането',exact:true}).click();await page.getByText('Правото за запис в личния слой е потвърдено.',{exact:true}).waitFor();
  const click=async(index,shift=false)=>{const pt=await page.evaluate(i=>{const p=m.project([i===1?25:25.008,42]),r=m.getCanvas().getBoundingClientRect();return [p.x+r.left,p.y+r.top];},index);if(shift)await page.keyboard.down('Shift');try{await page.mouse.click(...pt);}finally{if(shift)await page.keyboard.up('Shift');}};
  const expectCount=async(n)=>{await page.getByText(n+' · Избрани кадастрални имоти',{exact:true}).waitFor();assert.equal(await page.locator('.maplibregl-popup').count(),0);assert.ok(await page.evaluate(()=>!!m.getSource('ve-wind-parcels-selection')&&!!m.getLayer('ve-wind-parcels-selection-line')));};
  assert.equal(await page.evaluate(()=>m.boxZoom.isEnabled()),false);await click(1);await expectCount(1);await click(2,true);await expectCount(2);await click(1,true);await expectCount(1);await click(2,true);assert.equal(await page.locator('#veWindBoxResult').count(),0);
  await click(1);await expectCount(1);await click(2,true);await expectCount(2);
  await page.evaluate(()=>m.jumpTo({pitch:45,bearing:20}));await page.waitForFunction(()=>!m.isMoving());await expectCount(2);await click(1,true);await expectCount(1);
  await page.locator('#veWindBoxResult button').filter({hasText:'Режим атрибути'}).click();await click(2);await page.locator('.maplibregl-popup').getByText('Parcel attributes').waitFor();assert.equal(await page.locator('#veWindBoxResult').count(),0);
  await click(2,true);await expectCount(1);await page.keyboard.press('Escape');assert.equal(await page.locator('#veWindBoxResult').count(),0);
  await page.getByRole('button',{name:'Заключи редактирането'}).click();assert.equal(await page.evaluate(()=>m.boxZoom.isEnabled()),true);assert.equal(await page.locator('#veWindClickSelect').count(),0);
  console.log('PASS: real MapLibre 4.7.1 canvas, transparent cadastral fills, plain and Shift clicks, yellow overlay, pitched 3D view, attributes popup and owner-only gesture restoration.');
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);server.close();process.exitCode=1;});
