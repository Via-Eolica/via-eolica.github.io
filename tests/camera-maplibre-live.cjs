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
map.addControl(new maplibregl.NavigationControl({showCompass:false}),"bottom-right");
window.wxSetMode=function(mode){window.wxMode=mode;map.setMaxPitch(mode==="2d"?0:85);map.setTerrain(mode==="3d"?{source:"dem",exaggeration:1}:null);};
map.on("load",()=>{map.setTerrain({source:"dem",exaggeration:1});});
window.mapErrors=[];
map.on("error",event=>mapErrors.push(event.error?.message||String(event.error||event)));
window.GeoTIFF={fromUrl:async url=>({readRasters:async({width,height})=>{
 const samples=new Uint8Array(width*height);
 if(url.includes("dlt2018"))samples.fill(2);
 else for(let i=0;i<samples.length;i++)samples[i]=i%5===0?0:(i%7===0?3:20);
 return samples;
}})};
window.drawnOpacity=null;window.drawnTriangles=0;window.drawnCount=0;
const Renderer=THREE.WebGLRenderer;
THREE.WebGLRenderer=function(...args){
 const renderer=new Renderer(...args),render=renderer.render.bind(renderer);
 renderer.render=function(scene,camera){
   const mesh=scene.children.find(m=>m.isInstancedMesh&&m.count>0);
   if(mesh){
     window.drawnOpacity=mesh.material.opacity;
     const meshes=scene.children.filter(m=>m.isInstancedMesh);
     window.drawnTriangles=meshes.reduce((sum,m)=>sum+m.count*m.geometry.index.count/3,0);
     window.drawnCount=meshes.reduce((sum,m)=>sum+m.count,0);
   }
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
  const page=await browser.newPage({viewport:{width:1050,height:680}});
  const errors=[];page.on("pageerror",error=>{errors.push(error.message);console.error("PAGE ERROR:",error.message);});
  await page.route("https://image.discomap.eea.europa.eu/**",route=>route.abort());
  await page.goto("http://127.0.0.1:"+server.address().port);
  await page.waitForFunction(()=>window.map?.getTerrain()&&Number.isFinite(map.queryTerrainElevation(map.getCenter()))&&document.getElementById("veChmToggle"),undefined,{timeout:30000});
  const slide=async(id,value)=>page.locator("#"+id).evaluate((el,n)=>{el.value=String(n);el.dispatchEvent(new Event("input",{bubbles:true}));},value);
  assert.equal(await page.locator("#veCameraLook").count(),0);
  await page.mouse.move(800,550);
  await page.mouse.down({button:"right"});
  await page.mouse.move(800,350,{steps:10});
  await page.mouse.up({button:"right"});
  await page.waitForFunction(()=>map.getPitch()>90);
  const pose=()=>page.evaluate(()=>({zoom:map.getZoom(),pitch:map.getPitch(),eye:map.transform.getCameraLngLat().toArray(),alt:map.transform.getCameraAltitude()}));
  const before=await pose();
  await page.mouse.wheel(0,-120);
  await page.waitForFunction(z=>map.getZoom()>z+.1,before.zoom);
  const closer=await pose();
  assert.ok(Math.abs(closer.pitch-before.pitch)<.1);
  assert.ok(Math.hypot(closer.eye[0]-before.eye[0],closer.eye[1]-before.eye[1])>1e-7);
  await page.mouse.wheel(0,120);
  await page.waitForFunction(z=>map.getZoom()<z-.1,closer.zoom);
  const reverse=await pose();
  assert.ok(Math.abs(reverse.zoom-before.zoom)<.01);
  assert.ok(Math.abs(reverse.pitch-before.pitch)<.1);
  await page.locator(".maplibregl-ctrl-zoom-in").click();
  await page.waitForFunction(z=>map.getZoom()>z+.9,reverse.zoom);
  const buttonZoom=await pose();
  await page.locator(".maplibregl-ctrl-zoom-out").click();
  await page.waitForFunction(z=>map.getZoom()<z-.9,buttonZoom.zoom);
  assert.ok(Math.abs((await pose()).pitch-before.pitch)<.1);
  console.log("PASS wheel and +/- zoom change the true camera eye above the horizon");
  await page.evaluate(()=>window.wxSetMode("2d"));
  assert.equal(await page.evaluate(()=>map.getMaxPitch()),0);
  await page.evaluate(()=>window.wxSetMode("3d"));
  assert.equal(await page.evaluate(()=>map.getMaxPitch()),85);
  await page.evaluate(()=>map.jumpTo({center:[25.2,42.7],zoom:14.5,pitch:60}));
  assert.ok(Math.abs((await pose()).pitch-60)<.1,"3D pitch must work again after switching modes");
  console.log("PASS pitch limit restored after 2D / 3D switch");
  await page.locator("#veChmToggle").check();
  await page.waitForFunction(()=>map.getLayer("ve-chm-raster")&&map.getLayer("ve-chm-3d"),undefined,{timeout:30000});
  await slide("veChmOpacity",0);
  await page.waitForFunction(()=>map.getPaintProperty("ve-chm-raster","raster-opacity")===0&&map.getLayoutProperty("ve-chm-raster","visibility")==="none"&&map.getLayer("ve-chm-3d"));
  assert.equal(await page.locator("#veChmVegetationOpacity").inputValue(),"100");
  await slide("veChmVegetationOpacity",45);
  await page.waitForFunction(()=>window.drawnOpacity===.45,undefined,{timeout:30000});
  assert.equal(await page.evaluate(()=>map.getLayoutProperty("ve-chm-raster","visibility")),"none");
  assert.ok(await page.evaluate(()=>window.drawnCount>0&&window.drawnTriangles<=240000));
  // Repeat navigation with a dense synthetic canopy still enabled. The GPU
  // budget remains bounded and the camera accepts both directions of zoom.
  await page.evaluate(()=>map.setPitch(82));
  console.log("Dense canopy pitch cap:",await page.evaluate(()=>({pitch:map.getPitch(),maxPitch:map.getMaxPitch(),ground:map.getCenterClampedToGround()})));
  await page.waitForFunction(()=>map.getPitch()>=78);
  await page.mouse.move(750,430);
  const denseStart=await pose();
  console.log("Dense canopy initial pose:",JSON.stringify(denseStart));
  await page.mouse.wheel(0,-120);
  await page.waitForFunction(z=>map.getZoom()>z+.1,denseStart.zoom);
  await page.mouse.wheel(0,120);
  await page.waitForFunction(z=>Math.abs(map.getZoom()-z)<.05,denseStart.zoom);
  assert.ok(await page.evaluate(()=>window.drawnTriangles<=240000));
  assert.ok(Math.abs((await pose()).pitch-denseStart.pitch)<.1);
  // One right-button gesture should still rotate the actual view with
  // canopy enabled, rather than locking to the horizontal virtual target.
  await page.mouse.move(750,440);
  await page.mouse.down({button:"right"});
  await page.mouse.move(750,300,{steps:6});
  await page.mouse.up({button:"right"});
  console.log("Dense canopy drag pose:",JSON.stringify(await pose()));
  await page.waitForFunction(()=>map.getPitch()>90,undefined,{timeout:45000});
  console.log("PASS dense 3D vegetation remains bounded during horizon zoom and look");
  await slide("veChmOpacity",40);
  await page.waitForFunction(()=>map.getPaintProperty("ve-chm-raster","raster-opacity")===.4&&map.getLayoutProperty("ve-chm-raster","visibility")==="visible");
  assert.equal(await page.locator("#veChmVegetationOpacity").inputValue(),"45");
  console.log("PASS independent raster visibility and true Three.js vegetation opacity");
  await page.evaluate(()=>window.wxSetMode("2d"));
  await page.waitForFunction(()=>map.getPitch()===0&&!document.getElementById("veCameraLook"));
  assert.deepEqual(errors,[]);
  console.log("PASS safe return to map/2D and no browser exceptions");
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exit(1);});

