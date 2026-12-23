/* Browser regression probe for the MapLibre 5 upgrade.
   Synthetic flat DEM and small CHM samples; no external GIS services. */
const assert=require("node:assert/strict");
const fs=require("node:fs");
const http=require("node:http");
const path=require("node:path");
const {chromium}=require("playwright-core");
const root=path.resolve(process.argv[2]||"_site");
const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAQAAAAEACAIAAADTED8xAAACvklEQVR4nO3TMQEAIAzAMEArQpCOjB1NFPTpfndB1pkOgEkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDECaAUgzAGkGIM0ApBmANAOQZgDSDEDaBzkXAuRA01BKAAAAAElFTkSuQmCC","base64");
const html=`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/vendor/maplibre-gl-5.24.2.css"><style>html,body{height:100%;margin:0}body{display:flex;font:13px system-ui}#panel{width:280px;padding:8px}#map{flex:1}@media(max-width:700px){body{display:block}#panel{position:absolute;z-index:2;width:140px;max-height:160px;overflow:auto;background:white}#map{position:absolute;inset:0}}</style><div id="panel"></div><div id="map"></div>
<script src="/vendor/maplibre-gl-5.24.2.js"></script><script src="/vendor/three-0.160.1.min.js"></script><script>
window.wxMode="3d";
window.map=new maplibregl.Map({container:"map",center:[25.2,42.7],zoom:14.5,pitch:55,maxPitch:80,style:{version:8,sources:{dem:{type:"raster-dem",tiles:[location.origin+"/dem/{z}/{x}/{y}.png"],tileSize:256,encoding:"terrarium",maxzoom:13}},layers:[{id:"background",type:"background",paint:{"background-color":"#dae3d4"}}]}});
map.addControl(new maplibregl.NavigationControl({showCompass:false}),"bottom-right");
window.wxSetMode=function(mode){window.wxMode=mode;map.setMaxPitch(mode==="2d"?0:80);map.setTerrain(mode==="3d"?{source:"dem",exaggeration:1}:null);};
map.on("load",()=>{map.setTerrain({source:"dem",exaggeration:1});});
window.nativeZoomTo=map.zoomTo;window.mapErrors=[];window.cameraEvents={start:0,move:0,end:0};map.on("movestart",()=>cameraEvents.start++);map.on("move",()=>cameraEvents.move++);map.on("moveend",()=>cameraEvents.end++);
map.on("error",event=>mapErrors.push(event.error?.message||String(event.error||event)));
window.GeoTIFF={fromUrl:async url=>({readRasters:async({width,height})=>{
 const samples=new Uint8Array(width*height);
 if(url.includes("dlt2018"))samples.fill(2);
 else for(let i=0;i<samples.length;i++)samples[i]=i%5===0?0:(i%7===0?3:20);
 return samples;
}})};
window.drawnOpacity=null;window.drawnTriangles=0;window.drawnCount=0;window.drawnFrames=0;
const Renderer=THREE.WebGLRenderer;
THREE.WebGLRenderer=function(...args){
 const renderer=new Renderer(...args),render=renderer.render.bind(renderer);
 renderer.render=function(scene,camera){
   const mesh=scene.children.find(m=>m.isInstancedMesh&&m.count>0);
   if(mesh){
     window.drawnOpacity=mesh.material.opacity;window.drawnFrames++;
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
  const url="http://127.0.0.1:"+server.address().port;
  const errors=[];
  async function setup(options){
    const page=await browser.newPage(options);
    page.on("pageerror",error=>{errors.push(error.message);console.error("PAGE ERROR:",error.message);});
    await page.route("https://image.discomap.eea.europa.eu/**",async route=>{await new Promise(r=>setTimeout(r,2000));await route.abort().catch(()=>{});});
    await page.goto(url);
    await page.waitForFunction(()=>window.map?.getTerrain()&&Number.isFinite(map.queryTerrainElevation(map.getCenter()))&&document.getElementById("veChmToggle"),undefined,{timeout:30000});
    assert.ok(await page.evaluate(()=>map.zoomTo===window.nativeZoomTo&&map.dragPan.isEnabled()&&map.dragRotate.isEnabled()&&map.touchZoomRotate.isEnabled()&&map.touchPitch.isEnabled()&&map.scrollZoom.isEnabled()));
    return page;
  }
  const pose=page=>page.evaluate(()=>({zoom:map.getZoom(),pitch:map.getPitch(),bearing:map.getBearing(),center:map.getCenter().toArray(),eye:map.transform.getCameraLngLat().toArray(),alt:map.transform.getCameraAltitude()}));
  const idle=page=>page.waitForFunction(()=>!map.isMoving(),undefined,{timeout:15000});
  const slide=(page,id,value)=>page.locator("#"+id).evaluate((el,n)=>{el.value=String(n);el.dispatchEvent(new Event("input",{bubbles:true}));},value);
  const canopy=async(page,budget)=>{
    await page.locator("#veChmToggle").evaluate(el=>{el.checked=true;el.dispatchEvent(new Event("change",{bubbles:true}));});
    await page.waitForFunction(()=>map.getLayer("ve-chm-raster")&&map.getLayer("ve-chm-3d"),undefined,{timeout:30000});
    await page.waitForFunction(()=>map.getLayoutProperty("ve-chm-raster","visibility")==="none");
    await page.waitForFunction(()=>window.drawnCount>0&&window.drawnOpacity===1,undefined,{timeout:30000});
    const triangles=await page.evaluate(()=>window.drawnTriangles);
    assert.ok(triangles>0&&triangles<=budget,"actual rendered triangle budget");
    await slide(page,"veChmVegetationOpacity",45);
    await page.waitForFunction(()=>window.drawnOpacity===.45,undefined,{timeout:30000});
    await page.locator("#veChmRaster3d").evaluate(el=>{el.checked=true;el.dispatchEvent(new Event("change",{bubbles:true}));});
    await slide(page,"veChmOpacity",40);
    await page.waitForFunction(()=>map.getPaintProperty("ve-chm-raster","raster-opacity")===.4&&map.getLayoutProperty("ve-chm-raster","visibility")==="visible");
    assert.equal(await page.locator("#veChmVegetationOpacity").inputValue(),"45");
    await page.locator("#veChmRaster3d").evaluate(el=>{el.checked=false;el.dispatchEvent(new Event("change",{bubbles:true}));});
    await slide(page,"veChmVegetationOpacity",100);
    return triangles;
  };
  const page=await setup({viewport:{width:1050,height:680}});
  // Native mouse-wheel, right-drag and navigation buttons near the horizon.
  await page.evaluate(()=>map.jumpTo({pitch:78}));
  const start=await pose(page);
  await page.mouse.move(700,430);
  await page.mouse.wheel(0,-180);
  await page.waitForFunction(z=>map.getZoom()>z+.15,start.zoom);
  await idle(page);const near=await pose(page);
  await page.mouse.wheel(0,180);
  await page.waitForFunction(z=>map.getZoom()<z-.15,near.zoom);
  await idle(page);
  const before=await pose(page);
  await page.locator(".maplibregl-ctrl-zoom-in").click();
  await page.waitForFunction(z=>map.getZoom()>z+.8,before.zoom);
  await idle(page);const plus=await pose(page);
  await page.locator(".maplibregl-ctrl-zoom-out").click();
  await page.waitForFunction(z=>map.getZoom()<z-.8,plus.zoom);await idle(page);
  await page.evaluate(()=>{window.cameraEvents={start:0,move:0,end:0};});
  await page.mouse.move(700,410);await page.mouse.down({button:"right"});
  await page.mouse.move(750,220,{steps:10});await page.mouse.up({button:"right"});await idle(page);
  const after=await pose(page);
  const desktopEvents=await page.evaluate(()=>cameraEvents);
  assert.ok(desktopEvents.move>=3&&desktopEvents.start===1&&desktopEvents.end===1,"one native lifecycle per drag: "+JSON.stringify(desktopEvents));
  assert.ok(after.pitch>110,"desktop right drag must look above horizon: "+JSON.stringify(after));
  assert.ok(Math.hypot(after.eye[0]-before.eye[0],after.eye[1]-before.eye[1])<.00002,"tilt should keep eye stationary");
  await page.mouse.move(720,440);await page.mouse.wheel(0,-120);await page.waitForFunction(z=>map.getZoom()>z+.07,after.zoom,{timeout:10000});
  await idle(page);const skyNear=await pose(page);await page.mouse.wheel(0,120);await page.waitForFunction(z=>map.getZoom()<z-.07,skyNear.zoom,{timeout:10000});
  assert.ok((await pose(page)).pitch>110,"wheel above horizon preserves direction");
  await page.evaluate(()=>window.wxSetMode("2d"));
  assert.equal(await page.evaluate(()=>map.getMaxPitch()),0);
  assert.ok(await page.evaluate(()=>map.dragPan.isEnabled()&&map.touchZoomRotate.isEnabled()));
  await page.evaluate(()=>window.wxSetMode("3d"));
  assert.equal(await page.evaluate(()=>map.getMaxPitch()),150);
  await page.evaluate(()=>map.jumpTo({center:[25.2,42.7],zoom:14.5,pitch:60}));
  assert.ok(Math.abs((await pose(page)).pitch-60)<.1);
  console.log("PASS desktop wheel, buttons, above-horizon right drag and 2D/3D switching");
  console.log("PASS desktop dense CHM triangles:",await canopy(page,600000));
  const shot=await page.screenshot({clip:{x:350,y:180,width:600,height:400}});
  const green=await page.evaluate(async data=>{
    const i=new Image();i.src="data:image/png;base64,"+data;await i.decode();
    const c=document.createElement("canvas");c.width=i.width;c.height=i.height;
    const ctx=c.getContext("2d");ctx.drawImage(i,0,0);
    const pixels=ctx.getImageData(0,0,c.width,c.height).data;
    let count=0;for(let j=0;j<pixels.length;j+=4){
      const [r,g,b]=pixels.subarray(j,j+3);
      if(r<150&&g>r+7&&g>b+7)count++;
    }return count;
  },shot.toString("base64"));
  assert.ok(green>50,"visible foliage pixels in raster-free WebGL screenshot: "+green);
  console.log("PASS real screenshot contains visible green foliage without raster:",green);
  await page.close();

  // Exercise actual native touch handlers, not an emulated call to map.zoomTo.
  const phone=await setup({viewport:{width:420,height:740},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  await phone.evaluate(()=>map.jumpTo({center:[25.2,42.7],zoom:14.5,pitch:40}));
  console.log("PASS mobile dense CHM triangles:",await canopy(phone,260000));
  const cdp=await phone.context().newCDPSession(phone);
  async function touch(from,to){
    const coords=(positions)=>positions.map(([x,y],id)=>({x,y,id,radiusX:2,radiusY:2,force:1}));
    await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:coords(from)});
    for(let i=1;i<=8;i++){
      const points=from.map(([x,y],j)=>[x+(to[j][0]-x)*i/8,y+(to[j][1]-y)*i/8]);
      await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:coords(points)});
      await new Promise(r=>setTimeout(r,25));
    }
    await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    await idle(phone);
  }
  let p=await pose(phone);
  await touch([[165,420],[255,420]],[[110,420],[310,420]]);
  await phone.waitForFunction(z=>map.getZoom()>z+.25,p.zoom, {timeout:15000});
  const pinchIn=await pose(phone);
  assert.ok(Math.abs(pinchIn.pitch-p.pitch)<1&&Math.abs(pinchIn.bearing-p.bearing)<1,"pinch must not inadvertently tilt/rotate");
  p=pinchIn;
  await touch([[110,420],[310,420]],[[165,420],[255,420]]);
  await phone.waitForFunction(z=>map.getZoom()<z-.25,p.zoom,{timeout:15000});
  p=await pose(phone);
  await touch([[200,420]],[[280,455]]);
  const moved=await pose(phone);
  assert.ok(Math.hypot(moved.center[0]-p.center[0],moved.center[1]-p.center[1])>1e-6,"pan after pinch must remain free");
  await phone.evaluate(()=>map.jumpTo({center:[25.2,42.7],zoom:14.5,pitch:78}));
  p=await pose(phone);
  await touch([[155,460],[265,460]],[[155,310],[265,310]]);
  const tilted=await pose(phone);
  assert.ok(tilted.pitch>110,"two-finger tilt must pass the horizon: "+JSON.stringify(tilted));
  assert.ok(Math.abs(tilted.alt-p.alt)<3,"tilt retains eye altitude");
  p=await pose(phone);
  await touch([[165,420],[255,420]],[[110,420],[310,420]]);
  assert.ok((await pose(phone)).zoom>p.zoom+.25,"pinch up toward sky");
  p=await pose(phone);
  await touch([[110,420],[310,420]],[[165,420],[255,420]]);
  assert.ok((await pose(phone)).zoom<p.zoom-.25&&(await pose(phone)).pitch>110,"pinch back above horizon");
  p=await pose(phone);
  await touch([[155,420],[265,420]],[[171,381],[249,459]]);
  const rotated=await pose(phone);
  assert.ok(Math.abs(rotated.bearing-p.bearing)>3,"two-finger rotation must still operate");
  assert.ok(await phone.evaluate(()=>window.drawnTriangles<=260000&&!map.getCenterClampedToGround()&&map.touchPitch.isEnabled()));
  await phone.evaluate(()=>{window.cameraEvents={start:0,move:0,end:0};});
  const sky=await pose(phone);
  await touch([[155,315],[265,315]],[[155,550],[265,550]]);
  const down=await pose(phone);
  assert.ok(down.pitch<60,"same gesture returns from sky: "+JSON.stringify(down));
  assert.ok(await phone.evaluate(()=>map.getCenterClampedToGround()),"ground anchor restored after looking down");
  const life=await phone.evaluate(()=>cameraEvents);
  assert.ok(life.move>=3&&life.end<=2,"a gesture does not refresh layers at each frame: "+JSON.stringify(life));
  assert.ok(Math.hypot(sky.eye[0]-down.eye[0],sky.eye[1]-down.eye[1])<.0001,"downward tilt preserves the physical position at the transition");
  await touch([[200,420]],[[260,445]]);
  assert.ok(Math.hypot((await pose(phone)).center[0]-down.center[0],(await pose(phone)).center[1]-down.center[1])>1e-6);
  assert.ok(await phone.evaluate(()=>map.dragPan.isEnabled()&&map.touchZoomRotate.isEnabled()));
  assert.deepEqual(errors,[]);
  console.log("PASS mobile pinch in/out including above horizon, pan, two-finger tilt and rotation with dense CHM enabled");
  await phone.close();
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exit(1);});
