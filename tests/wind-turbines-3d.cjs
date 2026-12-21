/* Real MapLibre 4.7.1 + Three.js browser smoke test with the converted DAE.
 * Local run: LIB_DIR=... CHROMIUM_PATH=/usr/bin/chromium node tests/wind-turbines-3d.cjs
 * LIB_DIR must contain maplibre-gl.js and three.min.js (pinned versions).
 */
const assert=require("node:assert/strict");
const fs=require("node:fs"),http=require("node:http"),path=require("node:path"),zlib=require("node:zlib");
const {chromium}=require("playwright");
const root=path.resolve(__dirname,".."),libs=process.env.LIB_DIR||path.join(root,"vendor");
const assetPath=path.join(root,"data/models/wind-turbine-04.json.gz");
const asset=JSON.parse(zlib.gunzipSync(fs.readFileSync(assetPath)));
assert.ok(asset.reference_hub_m>99&&asset.reference_hub_m<101);
assert.ok(asset.reference_rd_m>106&&asset.reference_rd_m<107);
for(const part of [...asset.tower,...asset.nacelle,...asset.rotor]){
 assert.equal(part.positions.length%3,0);
 assert.equal(part.indices.length%3,0);
 assert.ok(part.indices.every(i=>i>=0&&i<part.positions.length/3));
 assert.ok(part.positions.every(Number.isFinite));
}
const fixture=`<!doctype html><meta charset="utf-8"><style>
html,body{height:100%;margin:0}body{display:flex}#panel{width:240px}#map{flex:1}
</style><div id="panel"><div class="phead">Layers</div></div><div id="map"></div>
<script src="/maplibre-gl.js"></script><script src="/three.min.js"></script>
<script>
window.wxMode="2d";
window.map=new maplibregl.Map({container:"map",center:[27.7,43.8],zoom:15,style:{version:8,sources:{},layers:[{id:"background",type:"background",paint:{"background-color":"#bcc9ae"}}]}});
window.mapErrors=[];
map.on("error",e=>mapErrors.push(e.error?.message||String(e.error||e)));
</script>
<script defer src="/wind-turbines-3d.js"></script><script defer src="/wind-projects.js"></script><script defer src="/thematic-layer-order.js"></script>`;
const feature=(id,co,properties)=>({type:"Feature",id,geometry:{type:"Point",coordinates:co},properties});
const existing={type:"FeatureCollection",metadata:{source_date:"2026-12-12"},features:[feature("existing-a",[27.7,43.8],{name:"Тестова съществуваща",height_m:125,height_typical:true})]};
const projects={type:"FeatureCollection",projects:[{id:"demo",name:"Тестов проект",color:"#e31a1c",procedure:"test",registry:"https://example.com"}],features:[feature("project-a",[27.7015,43.8],{project_id:"demo"}),feature("project-b",[27.703,43.8],{project_id:"demo",rotor_diameter_m:172,hub_height_m:150})]};
(async()=>{
 const server=http.createServer((req,res)=>{
   const name=new URL(req.url,"http://localhost").pathname.slice(1);
   if(!name){res.setHeader("Content-type","text/html; charset=utf-8");return res.end(fixture);}
   if(name==="data/wind-existing.geojson"||name==="data/wind-projects.geojson"){res.setHeader("Content-type","application/json");return res.end(JSON.stringify(name.includes("existing")?existing:projects));}
   if(name==="data/models/wind-turbine-04.json.gz"){res.setHeader("Content-type","application/gzip");return res.end(fs.readFileSync(assetPath));}
   const file=/^(maplibre-gl|three\.min)\.js$/.test(name)?path.join(libs,name):/^(wind-turbines-3d|wind-projects|thematic-layer-order)\.js$/.test(name)?path.join(root,name):null;
   if(!file||!fs.existsSync(file)){res.writeHead(404);return res.end();}
   res.setHeader("Content-type","text/javascript");res.end(fs.readFileSync(file));
 });
 await new Promise(r=>server.listen(0,"127.0.0.1",r));let browser;
 try{
   browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader"]});
   const page=await browser.newPage({viewport:{width:1200,height:800}}),errors=[];
   page.on("pageerror",e=>errors.push(e.message));page.on("console",m=>{if(m.type()==="warning"||m.type()==="error")console.log("browser:",m.text().slice(0,250));});
   await page.goto("http://127.0.0.1:"+server.address().port);
   await page.waitForFunction(()=>map.getLayer("ve-wind-existing-turbines-styled")&&map.getLayer("ve-wind-projects-turbines-styled"));
   assert.equal(await page.evaluate(()=>!!map.getLayer("ve-wind-3d-models")),false);
   await page.evaluate(()=>{window.wxMode="3d";map.jumpTo({pitch:60,bearing:20});map.triggerRepaint();});
   await page.waitForFunction(()=>window.veWind3DStatus?.().active&&window.veWind3DStatus().count===3);
   await page.evaluate(()=>map.addLayer({id:"ve-eso-test",type:"background",paint:{"background-opacity":0}}));
   await page.waitForFunction(()=>map.getLayersOrder().at(-1)==="ve-wind-3d-models");
   const status=await page.evaluate(()=>window.veWind3DStatus());
   console.log("models",status.models);
   assert.equal(status.models.find(x=>x.id==="existing-a").hub,80);
   assert.equal(status.models.find(x=>x.id==="existing-a").tip,125);
   assert.equal(status.models.find(x=>x.id==="project-a").rd,185);
   assert.equal(status.models.find(x=>x.id==="project-a").modelHeight,true);
   assert.equal(status.models.find(x=>x.id==="project-a").hub,180);
   assert.equal(status.models.find(x=>x.id==="project-b").hub,150);
   assert.equal(status.models.find(x=>x.id==="project-b").tip,236);
   assert.equal(await page.evaluate(()=>map.getPaintProperty("ve-wind-existing-turbines-styled","icon-opacity")),0);
   await page.waitForTimeout(600);
   if(process.env.SCREENSHOT)await page.screenshot({path:process.env.SCREENSHOT});
   const hit=await page.evaluate(()=>{const p=map.project([27.7,43.8]);return window.veWind3DHitAt(p)?.feature?.id;});
   assert.equal(hit,"existing-a");
   await page.evaluate(()=>{document.getElementById("veWindExistingToggle").checked=false;document.getElementById("veWindExistingToggle").dispatchEvent(new Event("change"));});
   await page.waitForFunction(()=>veWind3DStatus().count===2);
   await page.evaluate(()=>{document.getElementById("veWindProjectsToggle").checked=false;document.getElementById("veWindProjectsToggle").dispatchEvent(new Event("change"));});
   await page.waitForFunction(()=>veWind3DStatus().count===0);
   await page.evaluate(()=>{window.wxMode="2d";map.jumpTo({pitch:0});map.triggerRepaint();});
   await page.waitForFunction(()=>!map.getLayer("ve-wind-3d-models"));
   assert.equal(await page.evaluate(()=>map.getPaintProperty("ve-wind-existing-turbines-styled","icon-opacity")),1);
   assert.deepEqual(errors,[]);assert.deepEqual(await page.evaluate(()=>mapErrors),[]);
   console.log("PASS: real WebGL, DAE geometry, dimensions, independent toggles, hit test, 2D fallback.");
 }finally{await browser?.close();server.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
