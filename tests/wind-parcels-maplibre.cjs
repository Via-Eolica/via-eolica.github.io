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
// Synthetic software-test data only. No actual bird positions, identities or archive data.
const crypto=require('node:crypto'),zlib=require('node:zlib');
const gpsColumns=['id','source','source_keys','track_id','timestamp_utc','lon','lat','h_egm96_m','h_ellipsoid_m','dem_m','agl_m','behaviour_code','vertical_qc'];
const gpsRows=[
 ['synthetic-a','rotics',['rotics'],'TEST:tag-a','2000-01-01T10:00:00Z',25.000,42.000,250,290,100,150,null,'agl_checked'],
 ['synthetic-b','rotics',['rotics'],'TEST:tag-a','2000-01-01T10:01:00Z',25.001,42.001,300,340,120,180,null,'agl_checked'],
 ['synthetic-c','kosova',['kosova'],'TEST:tag-b','2000-01-01T10:02:00Z',25.002,42.002,7000,7040,1000,6000,null,'height_review_high'],
 ['synthetic-d','niches',['niches'],'TEST:tag-c','2000-01-01T10:03:00Z',25.003,42.003,null,null,80,null,'TEST','no_confirmed_height'],
 ['synthetic-e','kosova',['kosova'],'TEST:tag-d','2000-01-01T10:04:00Z',25.004,42.004,150,190,100,50,null,'agl_checked'],
 ['synthetic-f','rotics',['rotics'],'TEST:tag-e','2000-01-01T10:05:00Z',25.005,42.005,90,130,100,-10,null,'height_review_below_dem']
];
const gpsAssets=new Map();
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function gpsPart(name,data){const raw=Buffer.from(JSON.stringify(data)),gzip=zlib.gzipSync(raw);gpsAssets.set(name+'.gz',gzip);return {path:name,bytes:raw.length,sha256:hash(raw),count:data.length,remote_path:name+'.gz',compressed_bytes:gzip.length,compressed_sha256:hash(gzip)};}
const gpsManifest={schema:'via-eolica-private-bird-gps-v1',private_only:true,branch:'bird-gps-agl-2026-12-30',columns:gpsColumns,summary:{unique_points:6,altitude_confirmed:5,agl_points:5,default_3d_points:3,links_3d:1,sources:{rotics:['Synthetic A','TEST'],kosova:['Synthetic B','TEST'],niches:['Synthetic C','TEST']}},point_files:[gpsPart('gps-points-00.json',gpsRows)],link_files:[gpsPart('gps-links-00.json',[[0,1]])]};
gpsAssets.set('manifest.json',Buffer.from(JSON.stringify(gpsManifest)));
const gpsHtml=`<!DOCTYPE html><html lang="bg" data-theme="dark"><meta charset="utf-8"><link rel="stylesheet" href="/maplibre.css"><style>body{margin:0}#panel{position:absolute;z-index:5;left:8px;top:8px;background:#fff;padding:6px;max-width:330px}#map{position:absolute;inset:0}</style><div id="map"></div><div id="panel"></div><script src="/maplibre.js"></script><script src="/three.js"></script><script src="/wind-parcels.js"></script><script>
window.wxMode="3d";window.ST={};window.gpsRender={points:0,links:0,frames:0,width:0,animate:0,time:0,errors:[]};window.mapErrors=[];
const original=THREE.WebGLRenderer;THREE.WebGLRenderer=function(...a){const r=new original(...a),f=r.render.bind(r);r.debug.onShaderError=(gl,program,vertex,fragment)=>gpsRender.errors.push(gl.getProgramInfoLog(program),gl.getShaderInfoLog(vertex),gl.getShaderInfoLog(fragment));r.render=function(scene,cam){gpsRender.points=gpsRender.links=0;for(const x of scene.children){if(x.isPoints){gpsRender.points=x.geometry.attributes.position.count;gpsRender.pointColor=new THREE.Color().fromArray(x.geometry.attributes.color.array).getHexString();}if(x.userData.veBirdGpsLineQuads){gpsRender.links=x.userData.segmentCount;gpsRender.vertices=x.geometry.attributes.position.count;gpsRender.lineColor=new THREE.Color().fromArray(x.geometry.attributes.aColor.array).getHexString();gpsRender.width=x.material.uniforms.uWidth.value;gpsRender.animate=x.material.uniforms.uAnimate.value;gpsRender.time=x.material.uniforms.uTime.value;}}const v=f(scene,cam);if(r.info.render.calls>0)gpsRender.frames++;return v;};return r;};
window.m=new maplibregl.Map({container:"map",style:{version:8,sources:{},layers:[{id:"background",type:"background",paint:{"background-color":"#273845"}}]},center:[25.001,42.001],zoom:13,pitch:55,attributionControl:false,renderWorldCopies:false});
m.on("error",e=>mapErrors.push(e.error?.message||String(e.error||e)));
window.fixtureToken="";window.auth=()=>fixtureToken;window.startGps=()=>window.editor=veMountPrivateBirdGPS(m,document.getElementById("panel"),auth,()=>{fixtureToken="";editor?.dispose();});m.on("load",()=>window.gpsReady=true);
</script></html>`;
async function verifyPrivateGps(browser,base){
 const p=await browser.newPage({viewport:{width:1000,height:700}});let api=0,unexpected=0;const pageErrors=[];p.on('pageerror',e=>pageErrors.push(e.message));
 await p.route('**/*',async r=>{const req=r.request(),u=new URL(req.url());if(u.origin===base)return r.continue();
  if(u.origin==='https://api.github.com'&&u.pathname.startsWith('/repos/'+REPO+'/contents/')&&u.searchParams.get('ref')==='bird-gps-agl-2026-12-30'){
   const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,OPTIONS','access-control-allow-headers':'authorization,accept'};if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
   api++;assert.equal(req.headers().authorization,'Bearer github_pat_synthetic_fixture');assert.equal(req.headers().accept,'application/vnd.github.raw+json');
   const name=u.pathname.split('/').at(-1);assert.ok(gpsAssets.has(name));return r.fulfill({status:200,contentType:'application/octet-stream',body:gpsAssets.get(name),headers});
  }unexpected++;return r.abort();
 });
 try{
  await p.goto(base+'/?gps-test=1');await p.waitForFunction(()=>window.gpsReady);assert.equal(await p.evaluate(()=>{fixtureToken='github_pat_synthetic_fixture';return startGps()===null}),true);assert.equal(api,0);
  await p.goto(base+'/?gps-test=1&private=1');await p.waitForFunction(()=>window.gpsReady);assert.equal(await p.evaluate(()=>startGps()===null),true);assert.equal(api,0);
  assert.equal(await p.evaluate(()=>{fixtureToken='github_pat_synthetic_fixture';ST.shared={test:true};return startGps()===null}),true);assert.equal(api,0);
  await p.evaluate(()=>{ST.shared=null;startGps();});assert.equal(api,0);
  await p.getByText('GPS на птици · личен 3D слой',{exact:true}).click();
  await p.getByRole('button',{name:'Зареди от частното хранилище'}).click();
  await p.waitForFunction(()=>gpsRender.points===3&&gpsRender.links===1&&gpsRender.vertices===6&&gpsRender.width>1&&gpsRender.animate===1&&gpsRender.frames>0&&m.getSource('ve-private-bird-gps-footprints'));
  assert.equal(api,3);assert.equal(await p.evaluate(()=>m.getLayoutProperty('ve-private-bird-gps-footprints-known','visibility')),'none');
  await p.waitForFunction(()=>gpsRender.pointColor==='00d9ff'&&gpsRender.lineColor==='00d9ff');
  await p.evaluate(()=>document.documentElement.setAttribute('data-theme','light'));
  await p.waitForFunction(()=>gpsRender.pointColor==='640a91'&&gpsRender.lineColor==='640a91');
  await p.evaluate(()=>document.documentElement.setAttribute('data-theme','dark'));
  await p.waitForFunction(()=>gpsRender.pointColor==='00d9ff'&&gpsRender.lineColor==='00d9ff');
  assert.equal(api,3);
  const t=await p.evaluate(()=>gpsRender.time);await p.waitForFunction(t=>gpsRender.time>t+.1,t);
  await p.getByLabel('Анимирай посоката на връзките').uncheck();await p.waitForFunction(()=>gpsRender.animate===0);
  await p.getByLabel('GPS източник',{exact:true}).selectOption('kosova');await p.getByLabel('Покажи височини за проверка (само 2D)').check();await p.waitForFunction(()=>gpsRender.points===1&&gpsRender.links===0);
  await p.waitForFunction(()=>document.querySelector('#vePrivateBirdGPS [role=status]').textContent.includes('2 GPS точки'));
  await p.getByLabel('GPS източник',{exact:true}).selectOption('');await p.waitForFunction(()=>gpsRender.points===3);
  await p.getByLabel('AGL от (m)').fill('100');await p.getByLabel('AGL от (m)').press('Tab');await p.waitForFunction(()=>gpsRender.points===2&&gpsRender.links===1);
  await p.getByLabel('AGL от (m)').fill('');await p.getByLabel('AGL от (m)').press('Tab');await p.waitForFunction(()=>gpsRender.points===3);
  assert.deepEqual(await p.evaluate(()=>gpsRender.errors),[]);

  await p.evaluate(()=>{wxMode='2d';m.setPitch(0);m.triggerRepaint();});await p.waitForFunction(()=>m.getLayoutProperty('ve-private-bird-gps-footprints-known','visibility')==='visible');
  await p.evaluate(()=>{wxMode='3d';m.setPitch(55);m.setStyle({version:8,sources:{},layers:[{id:'new-bg',type:'background',paint:{'background-color':'#273845'}}]},{diff:false});});
  await p.waitForFunction(()=>m.getLayer('ve-private-bird-gps')&&m.getLayer('ve-private-bird-gps-footprints-known')&&m.getLayoutProperty('ve-private-bird-gps-footprints-known','visibility')==='none');
  assert.deepEqual(await p.evaluate(()=>mapErrors),[]);
  await p.evaluate(()=>{fixtureToken='';editor.dispose();});await p.waitForFunction(()=>!m.getLayer('ve-private-bird-gps')&&!m.getSource('ve-private-bird-gps-footprints'));assert.equal(await p.locator('#vePrivateBirdGPS').count(),0);
  assert.equal(api,3);assert.equal(unexpected,0);assert.deepEqual(pageErrors,[]);
  console.log('PASS: Real MapLibre + Three.js private GPS (synthetic fixture only), anonymous/shared/no-token routes send no GPS requests, authenticated gzip validated, actual WebGL point/line draw, filters, visibility/style reset, session removal.');
 }finally{await p.close();}
}
const server=http.createServer((req,res)=>{if(req.url.startsWith('/?')){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(new URL(req.url,'http://127.0.0.1').searchParams.has('gps-test')?gpsHtml:html);}const f={'/maplibre.js':vendor+'/maplibre-gl-4.7.1.js','/maplibre.css':vendor+'/maplibre-gl-4.7.1.css','/three.js':vendor+'/three-0.160.1.min.js','/wind-parcels.js':'wind-parcels.js'}[req.url];if(!f){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':req.url.endsWith('.css')?'text/css':'application/javascript'});res.end(fs.readFileSync(f));});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1200,height:680}});page.on('pageerror',err=>console.error(err));
  await page.route('https://api.github.com/**',async route=>{const req=route.request(),headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,content-type,accept'};if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});let body;
   if(req.url().endsWith('/user'))body={login:OWNER};else if(req.method()==='POST'&&req.url().endsWith('/git/blobs'))body={sha:'66b7952b5620e1b78e0b4962e73e13f1151f6918'};else if(req.method()==='GET'&&req.url().includes('/repos/'+PUBLIC_REPO+'/'))body={sha:'1'.repeat(40)};else if(req.method()==='GET'&&req.url().includes('/repos/'+REPO+'/')){const str='{"type":"FeatureCollection","features":[]}';body={type:'file',size:str.length,sha:'1'.repeat(40),encoding:'base64',content:encode(str)};}else throw Error('Unexpected request in read-only browser fixture: '+req.method());
   return route.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify(body)});});
  await page.goto('http://127.0.0.1:'+server.address().port+'/?private=1');await page.waitForFunction(()=>window.realReady&&m.isSourceLoaded('ve-ne-cadastre'));
  await page.locator('input[type=password]').fill('github_pat_browser_fixture');await page.getByRole('button',{name:'Отключи редактирането',exact:true}).click();await page.getByText('Правото за запис в личния слой е потвърдено.',{exact:true}).waitFor();assert.equal(await page.locator('#vePrivateBirdGPS').count(),1);
  const click=async(index,shift=false)=>{const pt=await page.evaluate(i=>{const p=m.project([i===1?25:25.008,42]),r=m.getCanvas().getBoundingClientRect();return [p.x+r.left,p.y+r.top];},index);if(shift)await page.keyboard.down('Shift');try{await page.mouse.click(...pt);}finally{if(shift)await page.keyboard.up('Shift');}};
  const expectCount=async(n)=>{await page.getByText(n+' · Избрани кадастрални имоти',{exact:true}).waitFor();assert.equal(await page.locator('.maplibregl-popup').count(),0);assert.ok(await page.evaluate(()=>!!m.getSource('ve-wind-parcels-selection')&&!!m.getLayer('ve-wind-parcels-selection-line')));};
  assert.equal(await page.evaluate(()=>m.boxZoom.isEnabled()),false);await click(1);await expectCount(1);await click(2,true);await expectCount(2);await click(1,true);await expectCount(1);await click(2,true);assert.equal(await page.locator('#veWindBoxResult').count(),0);
  await click(1);await expectCount(1);await click(2,true);await expectCount(2);
  await page.evaluate(()=>m.jumpTo({pitch:45,bearing:20}));await page.waitForFunction(()=>!m.isMoving());await expectCount(2);await click(1,true);await expectCount(1);
  await page.locator('#veWindBoxResult button').filter({hasText:'Режим атрибути'}).click();await click(2);await page.locator('.maplibregl-popup').getByText('Parcel attributes').waitFor();assert.equal(await page.locator('#veWindBoxResult').count(),0);
  await click(2,true);await expectCount(1);await page.keyboard.press('Escape');assert.equal(await page.locator('#veWindBoxResult').count(),0);
  await page.getByRole('button',{name:'Заключи редактирането'}).click();assert.equal(await page.evaluate(()=>m.boxZoom.isEnabled()),true);assert.equal(await page.locator('#veWindClickSelect').count(),0);assert.equal(await page.locator('#vePrivateBirdGPS').count(),0);
  console.log('PASS: real MapLibre 4.7.1 canvas, transparent cadastral fills, plain and Shift clicks, yellow overlay, pitched 3D view, attributes popup and owner-only gesture restoration.');
  await verifyPrivateGps(browser,'http://127.0.0.1:'+server.address().port);
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);server.close();process.exitCode=1;});
