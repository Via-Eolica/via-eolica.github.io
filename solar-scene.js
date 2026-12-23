/* Solar position per NOAA GML fractional-year equations, UTC and longitude.
   https://gml.noaa.gov/grad/solcalc/solareqns.PDF
   Visual lighting, not a certified shadow-flicker assessment. */
(function(root){
"use strict";
const RAD=Math.PI/180,DAY=86400000;
function sunPosition(date,lng,lat){
 const year=date.getUTCFullYear(),start=Date.UTC(year,0,1),days=(Date.UTC(year+1,0,1)-start)/DAY;
 const gamma=2*Math.PI/days*((date.getTime()-start)/DAY-.5);
 const eq=229.18*(.000075+.001868*Math.cos(gamma)-.032077*Math.sin(gamma)-.014615*Math.cos(2*gamma)-.040849*Math.sin(2*gamma));
 const decl=.006918-.399912*Math.cos(gamma)+.070257*Math.sin(gamma)-.006758*Math.cos(2*gamma)+.000907*Math.sin(2*gamma)-.002697*Math.cos(3*gamma)+.00148*Math.sin(3*gamma);
 const utc=date.getUTCHours()*60+date.getUTCMinutes()+date.getUTCSeconds()/60;
 const hour=((utc+eq+4*lng)%1440+1440)%1440*RAD/4-Math.PI;
 const phi=lat*RAD,east=-Math.cos(decl)*Math.sin(hour);
 const north=Math.cos(phi)*Math.sin(decl)-Math.sin(phi)*Math.cos(decl)*Math.cos(hour);
 const up=Math.sin(phi)*Math.sin(decl)+Math.cos(phi)*Math.cos(decl)*Math.cos(hour);
 return {east,south:-north,up,azimuth:(Math.atan2(east,north)/RAD+360)%360,elevation:Math.asin(Math.max(-1,Math.min(1,up)))/RAD};
}
// Project a 3D point along sunlight onto the locally fitted terrain plane.
// Coordinates in the map's east/south/up axis convention.
function shadowProjection(sun,gx=0,gy=0){
 const {east:x,south:y,up:z}=sun,d=z-gx*x-gy*y;
 if(z<=0||d<.035)return null;
 return [1+x*gx/d,x*gy/d,-x/d,y*gx/d,1+y*gy/d,-y/d,z*gx/d,z*gy/d,1-z/d];
}
let override="auto";
try{override=localStorage.getItem("veSceneOverride")||"auto";}catch{}
if(!["auto","day","night"].includes(override))override="auto";
function state(map,date=new Date(),mode=override){
 const c=map.getCenter();let sun=sunPosition(date,c.lng,c.lat),effective=date;
 // Forced daytime during real night uses local solar noon of the same date.
 if(mode==="day"&&sun.elevation<=0){
   effective=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate())+(12-c.lng/15)*3600000);
   sun=sunPosition(effective,c.lng,c.lat);
 }
 return {sun,night:mode==="night"||(mode==="auto"&&sun.elevation<-.833),mode,minute:Math.floor(effective.getTime()/60000)};
}
function correctSurfaceMaterial(T,mat){
 // The map's combined projection reverses screen winding. Authored world
 // normals on closed meshes must not be reversed again by DoubleSide.
 mat.onBeforeCompile=shader=>{
   const chunk=T.ShaderChunk.normal_fragment_begin.replace(/float faceDirection = gl_FrontFacing \? 1\.0 : - 1\.0;/,"float faceDirection = 1.0;");
   shader.fragmentShader=shader.fragmentShader.replace("#include <normal_fragment_begin>",chunk);
 };
 mat.customProgramCacheKey=()=>"ve-authored-world-normals-v1";
 return mat;
}
function mount(){
 const anchor=document.getElementById("thmseg");if(!anchor){setTimeout(mount,250);return;}
 if(document.getElementById("veSceneOverride"))return;
 const seg=document.createElement("div");seg.id="veSceneOverride";seg.className="thmseg";
 seg.style.cssText="display:flex;width:max-content;max-width:100%;margin-top:5px;align-self:flex-end";
 seg.setAttribute("role","group");seg.setAttribute("aria-label","Осветление на 3D сцената");
 seg.innerHTML='<button type="button" data-scene="day">☀ Ден</button><button type="button" data-scene="night">☾ Нощ</button>';
 anchor.after(seg);
 anchor.parentElement.style.setProperty("flex-direction","column","important");anchor.parentElement.style.alignItems="flex-end";
 function paint(){for(const b of seg.children){const on=b.dataset.scene===override;b.classList.toggle("on",on);b.setAttribute("aria-pressed",String(on));b.title=on?"Повторно натискане връща реалния час":"Ръчен режим на 3D сцената, независимо от реалния час";}}
 for(const b of seg.children)b.addEventListener("click",()=>{
   override=override===b.dataset.scene?"auto":b.dataset.scene;
   try{localStorage.setItem("veSceneOverride",override);}catch{}
   paint();root.dispatchEvent(new CustomEvent("veSceneModeChanged"));root.map?.triggerRepaint();
 });
 paint();
}
const api={sunPosition,shadowProjection,state,correctSurfaceMaterial};
if(typeof module!=="undefined"&&module.exports)module.exports=api;
else{root.veSolarScene=api;if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mount);else mount();}
})(typeof window!=="undefined"?window:globalThis);
