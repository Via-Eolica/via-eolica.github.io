/* Browser regression probe for the MapLibre 5 upgrade.
   Synthetic flat DEM and small CHM samples; no external GIS services. */
const assert=require("node:assert/strict");
const fs=require("node:fs");
const http=require("node:http");
const path=require("node:path");
const {chromium}=require("playwright-core");
const root=path.resolve(process.argv[2]||"_site");
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAQAAAAEACAIAAADTED8xAAACvklEQVR4nO3TMQEAIAzAMEArQpCOjB1NFPTpfndB1pkOgEkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDEDaBzkXAuRA01BKAAAAAElFTkSuQmCC","base64");
const html=`<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/vendor/maplibre-gl-5.24.2.css"><style>html,body{height:100%;margin:0}body{display:flex;font:13px system-ui}#panel{width:280px;padding:8px}#map{flex:1}</style><div id="panel"></div><div id="map"></div>
<script src="/vendor/maplibre-gl-5.24.2.js"></script><script src="/vendor/three-0.160.1.min.js"></script><script>
window.wxMode="3d";
window.map=new maplibregl.Map({container:"map",center:[25.2,42.7],zoom:14.5,pitch:55,maxPitch:85,style:{version:8,sources:{dem:{type:"raster-dem",tiles:[location.origin+"/dem/{z}/{x}/{y}.png"],tileSize:256,encoding:"terrarium",maxzoom:13}},layers:[{id:"background",type:"background",paint:{"background-color":"#dae3d4"}}]}});
window.wxSetMode=function(mode){window.wxMode=mode;map.setMaxPitch(mode==="2d"?0:85);map.setTerrain(mode==="3d"?{source:"dem",exaggeration:1}:null);};
map.on("load",()=>{map.setTerrain({source:"dem",exaggeration:1});});
window.mapErrors=[];
map.on("error",event=>mapErrors.push(event.error?.message||String(event.error||event)));
window.GeoTIFF={fromUrl:async url=>({readRasters:async({width,height})=>{
 const samples=new Uint8Array(width*height);
 if(url.includes("dlt2018"))samples.fill(2);
 else samples[Math.floor(height/2)*width+Math.floor(width/2)]=20;
 return samples;
}})};
window.drawnOpacity=null;
const Renderer=THREE.WebGLRenderer;
THREE.WebGLRenderer=function(...args){
 const renderer=new Renderer(...args),render=renderer.render.bind(renderer);
 renderer.render=function(scene,camera){
   const mesh=scene.children.find(m=>m.isInstancedMesh&&m.count>0);
   if(mesh)window.drawnOpacity=mesh.material.opacity;
   return render(scene,camera);
 };
 return renderer;
};
THREE.WebGLRenderer.prototype=Renderer.prototype;
</script><script src="/canopy-height.js" defer></script><script src="/camera-look.js" defer></script>`;
const files=new Set(["vendor/maplibre-gl-5.24.2.js","vendor/maplibre-gl-5.24.2.css","vendor/three-0.160.1.min.js","canopy-height.js","camera-look.js"]);
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,"http://127.0.0.1");
 if(url.pathname==="/"){res.setHeader("content-type","text/html; charset=utf-8");res.end(html);return;}
 if(url.pathname.startsWith("/dem/")){res.setHeader("content-type","image/png");res.end(png);return;}
 const file=url.pathname.slice(1);
 if(!files.has(file)){res.writeHead(404);res.end();return;}
 res.setHeader("content-type",file.endsWith(".css")?"text/css":"application/javascript");
 res.end(fs.readFileSync(path.join(root,file)));
});
(async()=>{
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  const page=await browser.newPage({viewport:{width:1250,height:800}});
  const errors=[];page.on("pageerror",error=>errors.push(error.message));
  await page.route("https://image.discomap.eea.europa.eu/**",route=>route.abort());
  await page.goto("http://127.0.0.1:"+server.address().port);
  await page.waitForFunction(()=>window.map?.getTerrain()&&Number.isFinite(map.queryTerrainElevation(map.getCenter()))&&document.getElementById("veCameraPitch")&&document.getElementById("veChmToggle"),undefined,{timeout:30000});
  const slide=async(id,value)=>page.locator("#"+id).evaluate((el,n)=>{el.value=String(n);el.dispatchEvent(new Event("input",{bubbles:true}));},value);
  await slide("veCameraPitch",110);
  await page.waitForFunction(()=>Math.abs(map.getPitch()-110)<.1&&!map.getCenterClampedToGround(),undefined,{timeout:12000});
  const view=await page.evaluate(()=>({pitch:map.getPitch(),elevation:map.transform.getCameraAltitude(),ground:map.queryTerrainElevation(map.transform.getCameraLngLat())}));
  assert.ok(view.pitch>90&&Number.isFinite(view.elevation));
  if(Number.isFinite(view.ground))assert.ok(view.elevation>=view.ground-.1);
  console.log("PASS real MapLibre 5 above-horizon camera",JSON.stringify(view));
  await page.locator("#veCameraReset").click();
  await page.waitForFunction(()=>map.getPitch()===60&&map.getCenterClampedToGround()&&map.getMaxPitch()===85);
  await page.locator("#veChmToggle").check();
  await page.waitForFunction(()=>map.getLayer("ve-chm-raster")&&map.getLayer("ve-chm-3d"),undefined,{timeout:30000});
  await slide("veChmOpacity",0);
  await page.waitForFunction(()=>map.getPaintProperty("ve-chm-raster","raster-opacity")===0&&map.getLayoutProperty("ve-chm-raster","visibility")==="none"&&map.getLayer("ve-chm-3d"));
  assert.equal(await page.locator("#veChmVegetationOpacity").inputValue(),"100");
  await slide("veChmVegetationOpacity",45);
  await page.waitForFunction(()=>window.drawnOpacity===.45,undefined,{timeout:30000});
  assert.equal(await page.evaluate(()=>map.getLayoutProperty("ve-chm-raster","visibility")),"none");
  await slide("veChmOpacity",40);
  await page.waitForFunction(()=>map.getPaintProperty("ve-chm-raster","raster-opacity")===.4&&map.getLayoutProperty("ve-chm-raster","visibility")==="visible");
  assert.equal(await page.locator("#veChmVegetationOpacity").inputValue(),"45");
  console.log("PASS independent raster visibility and true Three.js vegetation opacity");
  await slide("veCameraPitch",100);
  await page.evaluate(()=>window.wxSetMode("2d"));
  await page.waitForFunction(()=>map.getPitch()===0&&map.getCenterClampedToGround()&&document.getElementById("veCameraLook").hidden);
  assert.deepEqual(errors,[]);
  console.log("PASS safe return to map/2D and no browser exceptions");
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exit(1);});
