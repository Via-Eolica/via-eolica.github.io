/* Native CesiumJS sky and clouds behind the existing MapLibre terrain.
 * CesiumJS (Apache-2.0) is served from the pinned, unmodified web distribution.
 * MapLibre remains responsible for all GIS layers, terrain and turbines.
 */
(function(){
"use strict";
const map=window.map;
if(!map)return;
const ground="ve-sky-ground",panorama="assets/sky-sunny.webp";
const base=new URL("vendor/cesium/",document.baseURI).href;
const backdrop=document.createElement("div");
backdrop.id="veSunnySky";
backdrop.hidden=true;
backdrop.dataset.skyRenderer="inactive";
backdrop.setAttribute("aria-hidden","true");
Object.assign(backdrop.style,{position:"absolute",inset:"0",pointerEvents:"none",backgroundColor:"#a2c5e3",overflow:"hidden"});
map.getContainer().prepend(backdrop);

let scene,canvas,clouds,cloudItems=[],cloudAnchor="",loading,failed=false,removed=false,frame=0,lastView="",needsFollowup=false;
function enabled(){return !removed&&window.wxMode==="3d"&&Boolean(map.getTerrain());}
function loadCesium(){
  if(window.Cesium?.SkyAtmosphere)return Promise.resolve(window.Cesium);
  if(!loading)loading=new Promise((resolve,reject)=>{
    const script=document.createElement("script");
    window.CESIUM_BASE_URL=base;
    script.src=new URL("Cesium.js",base).href;
    script.async=true;
    script.onload=()=>window.Cesium?.SkyAtmosphere?resolve(window.Cesium):reject(new Error("Cesium SkyAtmosphere not available"));
    script.onerror=()=>reject(new Error("CesiumJS could not be loaded"));
    document.head.append(script);
  });
  return loading;
}
function release(){
  if(frame){cancelAnimationFrame(frame);frame=0;}
  if(scene&&!scene.isDestroyed())scene.destroy();
  scene=undefined;canvas?.remove();canvas=undefined;
  clouds=undefined;cloudItems=[];cloudAnchor="";lastView="";needsFollowup=false;
}
function fallback(error){
  console.warn("Via Eolica: native Cesium sky unavailable",error);
  failed=true;
  release();
  backdrop.dataset.skyRenderer="fallback";
  backdrop.style.background=`#a2c5e3 url('${panorama}') center top / max(100%, 110vh) auto no-repeat`;
}
function createScene(C){
  canvas=document.createElement("canvas");
  Object.assign(canvas.style,{position:"absolute",inset:"0",width:"100%",height:"100%",display:"block"});
  backdrop.append(canvas);
  // No Cesium Globe, imagery, terrain, ion services, or input controller.
  scene=new C.Scene({canvas,scene3DOnly:true,msaaSamples:1,orderIndependentTranslucency:false,
    contextOptions:{webgl:{alpha:false,antialias:false,powerPreference:"low-power"}}});
  scene.rethrowRenderErrors=true;
  scene.backgroundColor=C.Color.BLACK;
  scene.skyAtmosphere=new C.SkyAtmosphere(C.Ellipsoid.WGS84);
  scene.skyAtmosphere.show=true;
  scene.atmosphere.dynamicLighting=C.DynamicAtmosphereLightingType.NONE;
  scene.screenSpaceCameraController.enableInputs=false;
  scene.fog.enabled=false;
  scene.highDynamicRange=false;
  // Original Cesium cumulus clouds are separate from the atmosphere.
  clouds=scene.primitives.add(new C.CloudCollection({noiseDetail:16}));
  for(let i=0;i<16;i++){
    const width=2200+(i%4)*420,height=450+(i%3)*170;
    cloudItems.push(clouds.add({position:new C.Cartesian3(),
      scale:new C.Cartesian2(width,height),
      maximumSize:new C.Cartesian3(width,height,900),
      slice:0.36+(i%3)*0.1,brightness:0.94+(i%3)*0.025}));
  }
  canvas.addEventListener("webglcontextlost",event=>{event.preventDefault();if(!removed&&scene)fallback(new Error("WebGL context lost"));},{once:true});
}
function updateClouds(C,center){
  // Fixed daylight scene, with low cloud clusters distributed around the view.
  // Local east/north/up coordinates keep the ring geographically oriented.
  const key=center.lng.toFixed(2)+","+center.lat.toFixed(2);
  if(key===cloudAnchor)return;
  cloudAnchor=key;
  const frame=C.Transforms.eastNorthUpToFixedFrame(C.Cartesian3.fromDegrees(center.lng,center.lat,0));
  for(let i=0;i<cloudItems.length;i++){
    const azimuth=(i*22.5+(i%3-1)*3)*Math.PI/180;
    const distance=15000+(i%4)*4200;
    const altitude=1250+(i%3)*220;
    const local=new C.Cartesian3(Math.sin(azimuth)*distance,Math.cos(azimuth)*distance,altitude);
    cloudItems[i].position=C.Matrix4.multiplyByPoint(frame,local,new C.Cartesian3());
  }
}
function draw(force=false){
  if(!enabled()||!scene||failed)return;
  const width=backdrop.clientWidth,height=backdrop.clientHeight;
  if(!width||!height)return;
  const C=window.Cesium,center=map.getCenter(),padding=map.getPadding();
  const pitch=map.getPitch(),bearing=map.getBearing();
  const fovy=C.Math.toRadians(map.transform?.fov||36.87),aspect=width/height;
  const x=(padding.right-padding.left)/2,y=(padding.bottom-padding.top)/2;
  const view=[width,height,center.lng,center.lat,pitch,bearing,fovy,x,y].join(",");
  if(view===lastView&&!force)return;
  lastView=view;
  try{
    // At most one CSS pixel per device pixel; limit fill rate on large screens.
    const ratio=Math.min(1,Math.sqrt(1000000/(width*height)));
    const cw=Math.max(1,Math.round(width*ratio)),ch=Math.max(1,Math.round(height*ratio));
    if(canvas.width!==cw)canvas.width=cw;
    if(canvas.height!==ch)canvas.height=ch;
    const camera=scene.camera,frustum=camera.frustum;
    // The local daylight sky is viewed at a fixed 300 m reference elevation;
    // the map's own terrain camera and all map content remain untouched.
    camera.setView({destination:C.Cartesian3.fromDegrees(center.lng,center.lat,300),
      orientation:{heading:C.Math.toRadians(bearing),pitch:C.Math.toRadians(pitch-90),roll:0}});
    frustum.aspectRatio=aspect;
    frustum.fov=aspect>1?2*Math.atan(Math.tan(fovy/2)*aspect):fovy;
    frustum.near=1;frustum.far=40000000;
    const hh=Math.tan(fovy/2)*frustum.near,hw=hh*aspect;
    frustum.xOffset=2*hw*x/width;
    frustum.yOffset=-2*hh*y/height;
    updateClouds(C,center);
    scene.initializeFrame();
    scene.render(C.JulianDate.now());
    backdrop.dataset.skyRenderer="cesium";
    if(needsFollowup){needsFollowup=false;schedule(true);}
  }catch(error){fallback(error);}
}
function schedule(force=false){
  if(frame||!enabled()||!scene||failed)return;
  frame=requestAnimationFrame(()=>{frame=0;draw(force);});
}
function syncSky(){
  const active=enabled();
  backdrop.hidden=!active;
  const groundExists=Boolean(map.getLayer(ground));
  if(active&&!groundExists){
    map.addLayer({id:ground,type:"background",paint:{"background-color":"#c3d0c7"}},map.getLayersOrder()[0]);
  }else if(!active&&groundExists){map.removeLayer(ground);}
  if(!active){
    release();backdrop.dataset.skyRenderer="inactive";return;
  }
  if(failed){backdrop.dataset.skyRenderer="fallback";return;}
  if(scene){schedule();return;}
  backdrop.dataset.skyRenderer="loading";
  loadCesium().then(C=>{
    if(!enabled()||scene||failed)return;
    try{createScene(C);needsFollowup=true;draw(true);}catch(error){fallback(error);}
  }).catch(error=>{if(enabled())fallback(error);});
}
map.on("terrain",syncSky);
map.on("style.load",syncSky);
map.once("load",syncSky);
map.on("move",()=>schedule());
map.on("resize",()=>schedule());
map.once("remove",()=>{removed=true;release();backdrop.remove();});
syncSky();
})();
