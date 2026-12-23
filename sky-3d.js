/* Atmospheric scattering and sunny clouds beneath the MapLibre terrain. */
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


// Local spherical atmosphere, using the published CesiumJS SkyAtmosphere
// Rayleigh/Mie coefficients, scale heights and anisotropy (converted to km).
// https://cesium.com/learn/cesiumjs/ref-doc/SkyAtmosphere.html
// Independent single-scattering approximation; no ion service or token.
function atmosphericRGB(dx,dy,dz){
  const earth=6371,top=earth+100,r=earth+0.3;
  const rayleigh=[0.0055,0.013,0.0284],mie=0.021,g=0.9;
  const sun=[0.5,Math.sqrt(0.66),-0.3];
  const mu=dx*sun[0]+dy*sun[1]+dz*sun[2];
  const phaseR=3/(16*Math.PI)*(1+mu*mu);
  const phaseM=3/(8*Math.PI)*(1-g*g)*(1+mu*mu)/
    ((2+g*g)*Math.pow(Math.max(0.01,1+g*g-2*g*mu),1.5));
  const b=r*dy,length=-b+Math.sqrt(b*b+top*top-r*r);
  let opticalR=0,opticalM=0;
  const sum=[0,0,0],steps=20;
  for(let i=0;i<steps;i++){
    const a=length*(i/steps)**2,z=length*((i+1)/steps)**2;
    const t=(a+z)/2,ds=z-a;
    const px=dx*t,py=r+dy*t,pz=dz*t;
    const radius=Math.hypot(px,py,pz),h=Math.max(0,radius-earth);
    const densityR=Math.exp(-h/10),densityM=Math.exp(-h/3.2);
    // Sun is above the horizon; local vertical optical depth with curvature.
    const cosSun=Math.max(0.15,(px*sun[0]+py*sun[1]+pz*sun[2])/radius);
    const sr=densityR*10/cosSun,sm=densityM*3.2/cosSun;
    for(let c=0;c<3;c++){
      const tau=rayleigh[c]*(opticalR+densityR*ds/2+sr)
        +mie*(opticalM+densityM*ds/2+sm);
      sum[c]+=Math.exp(-tau)*(rayleigh[c]*densityR*phaseR+mie*densityM*phaseM)*ds;
    }
    opticalR+=densityR*ds;
    opticalM+=densityM*ds;
  }
  // Tone-map the daylight radiance into the existing sRGB sky texture.
  return sum.map(v=>255*Math.pow(1-Math.exp(-50*v),1/2.2));
}

// Keep the low-angle aerosol colours intact while enriching the clear
// sky above them. This is a gradual colour grade of the scattered light,
// not a new cloud layer; retain the directional variation of the atmosphere.
function upperSkyRGB(rgb,elevation){
  const degrees=elevation*180/Math.PI;
  const t=Math.max(0,Math.min(1,(degrees-3)/12));
  const strength=0.76*t*t*(3-2*t);
  const height=Math.max(0,Math.min(1,(degrees-12)/78));
  const blue=[100-48*height,160-43*height,214-18*height];
  return rgb.map((v,c)=>v+(blue[c]-v)*strength);
}

function makeAtmosphereTexture(three,image){
  const width=2048,height=512;
  const low=document.createElement("canvas");low.width=128;low.height=32;
  const lc=low.getContext("2d"),sky=lc.createImageData(low.width,low.height);
  for(let y=0;y<low.height;y++){
    const elevation=(1-y/(low.height-1))*Math.PI/2;
    for(let x=0;x<low.width;x++){
      const azimuth=2*Math.PI*x/(low.width-1);
      const rgb=upperSkyRGB(atmosphericRGB(-Math.cos(azimuth)*Math.cos(elevation),
        Math.sin(elevation),Math.sin(azimuth)*Math.cos(elevation)),elevation);
      const i=4*(y*low.width+x);
      sky.data[i]=rgb[0];sky.data[i+1]=rgb[1];sky.data[i+2]=rgb[2];sky.data[i+3]=255;
    }
  }
  lc.putImageData(sky,0,0);
  const output=document.createElement("canvas");output.width=width;output.height=height;
  const oc=output.getContext("2d");
  oc.drawImage(low,0,0,width,height);
  // Preserve the original sunny cloud panorama in the lower sky band.
  // Desaturated bright pixels are clouds; the blue photo sky is replaced.
  if(image){
    const clouds=document.createElement("canvas");clouds.width=width;
    clouds.height=Math.ceil(height*14/90);
    const cc=clouds.getContext("2d",{willReadFrequently:true});
    const band=clouds.height;
    cc.drawImage(image,0,0,width/2,band);
    cc.save();cc.translate(width,0);cc.scale(-1,1);
    cc.drawImage(image,0,0,width/2,band);cc.restore();
    const cloudy=cc.getImageData(0,0,width,band);
    for(let y=0;y<band;y++)for(let x=0;x<width;x++){
      const i=4*(y*width+x),r=cloudy.data[i],b=cloudy.data[i+2];
      const neutral=1-Math.min(1,Math.max(0,(b-r-20)/95));
      const light=Math.min(1,Math.max(0,(r-95)/100));
      const fade=Math.min(1,y/Math.max(1,band*0.22));
      // Keep the original blue sky and cloud detail instead of bleaching the photo.
      // Its gradual transition leaves the computed atmosphere visible above it.
      const lowerFade=Math.min(1,(band-1-y)/Math.max(1,band*0.10));
      const opacity=(0.60+0.38*neutral*light)*fade*lowerFade;
      cloudy.data[i+3]=Math.round(255*opacity);
    }
    cc.putImageData(cloudy,0,0);oc.drawImage(clouds,0,height-band);
  }
  // A soft grey-blue aerosol veil behind the terrain, for contrast with
  // white turbines at near-horizontal viewing angles. Fade over 12 degrees
  // and composite after the clouds so the horizon blends without a seam.
  const hazeTop=height*(1-12/90);
  const haze=oc.createLinearGradient(0,hazeTop,0,height);
  for(let i=0;i<=8;i++){
    const t=i/8;
    const alpha=0.64*t*t*(3-2*t);
    haze.addColorStop(t,`rgba(132,145,154,${alpha})`);
  }
  oc.fillStyle=haze;
  oc.fillRect(0,hazeTop,width,height-hazeTop);
  const texture=new three.CanvasTexture(output);
  texture.colorSpace=three.SRGBColorSpace;
  return texture;
}

// A deep, moonless-looking sky with a subtle light-pollution horizon.
// Stars are point primitives at fixed directions on the sky sphere, not
// blurry pixels baked into a stretched panorama. This is a visual sky,
// not an ephemeris or a catalogue of measured star positions.
function seededStars(){
 let seed=812731;
 const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 return Array.from({length:2600},()=>{
   const azimuth=rand()*Math.PI*2,elevation=Math.asin(rand()),magnitude=Math.pow(rand(),4);
   return {azimuth,elevation,magnitude,visibility:Math.min(1,elevation/(8*Math.PI/180))};
 });
}
function nightCanvas(withStars=false){
 const c=document.createElement("canvas");c.width=2048;c.height=512;
 const ctx=c.getContext("2d"),gradient=ctx.createLinearGradient(0,0,0,c.height);
 gradient.addColorStop(0,"#020306");gradient.addColorStop(.65,"#05070c");
 gradient.addColorStop(1,"#11151b");
 ctx.fillStyle=gradient;ctx.fillRect(0,0,c.width,c.height);
 if(withStars)for(const {azimuth,elevation,magnitude,visibility} of seededStars()){
   const x=azimuth/(2*Math.PI)*c.width,y=(1-elevation/(Math.PI/2))*c.height;
   ctx.fillStyle=`rgba(242,245,250,${(.20+.75*magnitude)*visibility})`;
   ctx.fillRect(x,y,magnitude>.94?1.5:0.8,magnitude>.94?1.5:0.8);
 }
 return c;
}
function makeStarField(three,pixelRatio){
 const positions=[],brightness=[],sizes=[];
 for(const {azimuth,elevation,magnitude,visibility} of seededStars()){
   const cos=Math.cos(elevation);
   positions.push(.96*Math.cos(azimuth)*cos,.96*Math.sin(elevation),.96*Math.sin(azimuth)*cos);
   brightness.push((.20+.78*magnitude)*visibility);
   sizes.push(.75+1.55*magnitude);
 }
 const geometry=new three.BufferGeometry();
 geometry.setAttribute("position",new three.Float32BufferAttribute(positions,3));
 geometry.setAttribute("brightness",new three.Float32BufferAttribute(brightness,1));
 geometry.setAttribute("size",new three.Float32BufferAttribute(sizes,1));
 const material=new three.ShaderMaterial({transparent:true,depthTest:false,depthWrite:false,
   uniforms:{pixelRatio:{value:pixelRatio}},
   vertexShader:`attribute float brightness;attribute float size;varying float vBrightness;uniform float pixelRatio;void main(){vBrightness=brightness;gl_PointSize=max(1.,size*pixelRatio);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader:`varying float vBrightness;void main(){float r=length(gl_PointCoord-.5);float a=1.-smoothstep(.20,.50,r);gl_FragColor=vec4(.94,.96,1.,vBrightness*a);}`});
 const stars=new three.Points(geometry,material);stars.renderOrder=1;stars.frustumCulled=false;return stars;
}
let night=false,nightImage=null;
function flatBackground(){
 if(!flatSky)return;
 if(night){nightImage??=nightCanvas(true).toDataURL();backdrop.style.background=`#020306 url('${nightImage}') center top / cover no-repeat`;}
 else backdrop.style.background=`${horizonColor} url('${panorama}') center top / max(100%, 110vh) auto no-repeat`;
}
function createDome(three){
  const renderer=new three.WebGLRenderer({depth:false,powerPreference:"low-power"});
  renderer.setClearColor(horizonColor);
  const pixelRatio=Math.min(window.devicePixelRatio||1,1.5);renderer.setPixelRatio(pixelRatio);
  const canvas=renderer.domElement;
  Object.assign(canvas.style,{width:"100%",height:"100%"});
  backdrop.append(canvas);

  const scene=new three.Scene();
  const camera=new three.PerspectiveCamera(36.87,1,0.01,2);
  // Extend the dome below the geometric horizon so a low-pitch map view
  // never exposes a horizontal strip of the renderer's clear color.
  const geometry=new three.SphereGeometry(1,72,48);
  const uv=geometry.getAttribute("uv");
  for(let i=0;i<uv.count;i++)uv.setY(i,Math.max(0,2*uv.getY(i)-1));
  uv.needsUpdate=true;
  let texture=makeAtmosphereTexture(three);
 const nightTexture=new three.CanvasTexture(nightCanvas());nightTexture.colorSpace=three.SRGBColorSpace;
  const material=new three.MeshBasicMaterial({map:texture,side:three.BackSide,depthTest:false,depthWrite:false});
  scene.add(new three.Mesh(geometry,material));
  const stars=makeStarField(three,pixelRatio);stars.visible=false;scene.add(stars);
  let disposed=false;
  new three.ImageLoader().load(panorama,image=>{
    if(disposed)return;
    try{
      const blended=makeAtmosphereTexture(three,image);
      texture.dispose();
      texture=blended;
      material.map=night?nightTexture:blended;
      material.needsUpdate=true;
      lastView="";
      draw();
    }catch(error){console.warn("Via Eolica cloud texture",error);}
  });

  let lastView="",lastWidth=0,lastHeight=0;
  function draw(){
    if(disposed||backdrop.hidden||flatSky)return;
    const width=backdrop.clientWidth,height=backdrop.clientHeight;
    if(!width||!height)return;
    const pitch=map.getPitch(),bearing=map.getBearing(),fov=map.transform?.fov||36.87;
    const padding=map.getPadding();
    const x=(padding.right-padding.left)/2,y=(padding.bottom-padding.top)/2;
    const view=[width,height,pitch,bearing,fov,x,y,night].join(",");
    if(view===lastView)return;
    lastView=view;
    if(material.map!==(night?nightTexture:texture)){material.map=night?nightTexture:texture;material.needsUpdate=true;}
    stars.visible=night;
    renderer.setClearColor(night?"#11151b":horizonColor);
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
    disposed=true;
    geometry.dispose();
    material.dispose();
    texture.dispose();nightTexture.dispose();stars.geometry.dispose();stars.material.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }};
}

const originalBasePaint=new Map();
const nightPaint={"raster-brightness-min":0,"raster-brightness-max":.28,"raster-saturation":-.55};
let applyingBasePaint=false;
function syncBasemapLighting(enabled){
 if(applyingBasePaint)return;
 applyingBasePaint=true;
 try{
   const ids=new Set(window.BM_ALL||["osm","sat","lbl","dg","mt_topo","mt_winter","mt_landscape"]);
   const style=map.getStyle();if(!style){originalBasePaint.clear();return;}
   for(const layer of style.layers||[]){
     if(layer.type!=="raster"||!(ids.has(layer.id)||layer.id.startsWith("kade_")||layer.id.startsWith("google_")))continue;
     const id=layer.id,identity=map.getLayer(id),record=originalBasePaint.get(id);
     if(enabled){
       if(record?.identity!==identity)originalBasePaint.set(id,{identity,values:Object.fromEntries(Object.keys(nightPaint).map(p=>[p,map.getPaintProperty(id,p)]))});
       for(const [p,value] of Object.entries(nightPaint))if(map.getPaintProperty(id,p)!==value)map.setPaintProperty(id,p,value);
     }else if(originalBasePaint.has(id)){
       originalBasePaint.delete(id);
       if(record.identity===identity)for(const [p,value] of Object.entries(record.values))map.setPaintProperty(id,p,value??null);
     }
   }
   for(const id of originalBasePaint.keys())if(!map.getLayer(id))originalBasePaint.delete(id);
 }finally{applyingBasePaint=false;}
}
function syncSky(){
  const enabled=window.wxMode==="3d"&&Boolean(map.getTerrain());
  backdrop.hidden=!enabled;
  night=window.veSolarScene?.state(map).night??false;
  syncBasemapLighting(enabled&&night);
  backdrop.dataset.night=String(night);
  backdrop.style.backgroundColor=night?"#020306":horizonColor;
  flatBackground();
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
    catch(error){backdrop.querySelector("canvas")?.remove();showFlatSky();console.warn("Via Eolica sky dome",error);}
  }
  if(enabled&&map.getLayer(ground)){
    const color=night?"#11151b":"#c3d0c7";
    if(map.getPaintProperty(ground,"background-color")!==color)map.setPaintProperty(ground,"background-color",color);
  }
  flatBackground();
  dome?.draw();
}
window.addEventListener("veSceneModeChanged",()=>{syncSky();map.triggerRepaint();});
map.on("terrain",syncSky);
map.on("style.load",syncSky);
map.on("styledata",()=>syncBasemapLighting(window.wxMode==="3d"&&Boolean(map.getTerrain())&&night));
map.once("load",syncSky);
map.on("move",()=>dome?.draw());
map.on("moveend",syncSky);
map.on("resize",()=>dome?.draw());
const themeObserver=new MutationObserver(()=>{syncSky();map.triggerRepaint();});
themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});
document.getElementById("thmseg")?.addEventListener("click",()=>{setTimeout(()=>{syncSky();map.triggerRepaint();},0);});
const clock=setInterval(()=>{if(window.wxMode==="3d"){syncSky();map.triggerRepaint();}},30000);
map.once("remove",()=>{clearInterval(clock);themeObserver.disconnect();dome?.dispose();backdrop.remove();});
syncSky();
})();

