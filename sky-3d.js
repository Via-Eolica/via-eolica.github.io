/* A camera-oriented sunny hemisphere beneath the MapLibre terrain. */
(function(){
"use strict";
const map=window.map;
if(!map)return;
const ground="ve-sky-ground";
const panorama="assets/sky-sunny.webp";
const horizonColor="#a2c5e3";

const backdrop=document.createElement("div");
backdrop.id="veSunnySky";
backdrop.hidden=true;
backdrop.setAttribute("aria-hidden","true");
Object.assign(backdrop.style,{
  position:"absolute",
  inset:"0",
  pointerEvents:"none",
  backgroundColor:horizonColor
});
map.getContainer().prepend(backdrop);

let dome,flatSky=false;
function showFlatSky(){
  flatSky=true;
  backdrop.style.background=`${horizonColor} url('${panorama}') center top / max(100%, 110vh) auto no-repeat`;
}

function createDome(three){
  const renderer=new three.WebGLRenderer({depth:false,powerPreference:"low-power"});
  renderer.setClearColor(horizonColor);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
  const canvas=renderer.domElement;
  Object.assign(canvas.style,{width:"100%",height:"100%"});
  backdrop.append(canvas);

  const scene=new three.Scene();
  const camera=new three.PerspectiveCamera(36.87,1,0.01,2);
  const geometry=new three.SphereGeometry(1,72,36,0,2*Math.PI,0,Math.PI/2);
  const coordinates=geometry.getAttribute("uv");
  const positions=geometry.getAttribute("position");
  // The panorama covers the band of sky visible above this map's horizon.
  const photoElevation=three.MathUtils.degToRad(10);
  for(let i=0;i<positions.count;i++){
    const elevation=Math.asin(Math.min(1,positions.getY(i)));
    coordinates.setY(i,Math.min(1,elevation/photoElevation));
  }
  const texture=new three.TextureLoader().load(panorama,draw,undefined,()=>{
    canvas.remove();
    showFlatSky();
  });
  texture.colorSpace=three.SRGBColorSpace;
  texture.wrapS=three.MirroredRepeatWrapping;
  texture.repeat.x=2;
  const material=new three.MeshBasicMaterial({map:texture,side:three.BackSide,depthTest:false,depthWrite:false});
  scene.add(new three.Mesh(geometry,material));

  let lastView="",lastWidth=0,lastHeight=0;
  function draw(){
    if(backdrop.hidden||!texture.image||flatSky)return;
    const width=backdrop.clientWidth,height=backdrop.clientHeight;
    if(!width||!height)return;
    const pitch=map.getPitch(),bearing=map.getBearing(),fov=map.transform?.fov||36.87;
    const padding=map.getPadding();
    const x=(padding.right-padding.left)/2,y=(padding.bottom-padding.top)/2;
    const view=[width,height,pitch,bearing,fov,x,y].join(",");
    if(view===lastView)return;
    lastView=view;
    if(width!==lastWidth||height!==lastHeight){
      renderer.setSize(width,height,false);
      lastWidth=width;lastHeight=height;
    }
    camera.fov=fov;
    camera.setViewOffset(width,height,x,y,width,height);
    camera.rotation.set(three.MathUtils.degToRad(pitch-90),three.MathUtils.degToRad(-bearing),0,"YXZ");
    renderer.render(scene,camera);
  }
  return {draw,dispose(){
    geometry.dispose();
    material.dispose();
    texture.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }};
}

function syncSky(){
  const enabled=window.wxMode==="3d"&&Boolean(map.getTerrain());
  backdrop.hidden=!enabled;
  const groundExists=Boolean(map.getLayer(ground));
  if(enabled&&!groundExists){
    // Keep terrain opaque while aerial or street-map tiles are being fetched.
    map.addLayer({id:ground,type:"background",paint:{"background-color":"#c3d0c7"}},
      map.getLayersOrder()[0]);
  }else if(!enabled&&groundExists){
    map.removeLayer(ground);
  }
  if(enabled&&!dome&&!flatSky){
    if(!window.THREE)showFlatSky();
    else try{dome=createDome(window.THREE);}
    catch(error){showFlatSky();console.warn("Via Eolica sky dome",error);}
  }
  dome?.draw();
}
map.on("terrain",syncSky);
map.on("style.load",syncSky);
map.once("load",syncSky);
map.on("move",()=>dome?.draw());
map.on("resize",()=>dome?.draw());
map.once("remove",()=>{dome?.dispose();backdrop.remove();});
syncSky();
})();
