/* One free camera in 3D; native MapLibre interactions in 2D.
   The 3D camera has an eye (position), a direction and a local focus distance.
   Tilting never intersects or snaps to the ground/horizon. Pinching is a dolly.
   MapLibre still renders the terrain, GIS layers and custom 3D objects. */
(function(){
"use strict";
const SKY_MAX=150, CLEARANCE_M=2;
const rad=v=>v*Math.PI/180;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
function direction(pitch,bearing){
 const p=rad(pitch),b=rad(bearing);
 return [Math.sin(p)*Math.sin(b),-Math.sin(p)*Math.cos(b),-Math.cos(p)];
}
function offset(p,distance,pitch,bearing){
 const d=direction(pitch,bearing);
 return p.map((v,i)=>v+distance*d[i]);
}
function panEye(eye,dx,dy,pixel,bearing){
 const a=rad(bearing),right=[Math.cos(a),Math.sin(a)],forward=[Math.sin(a),-Math.cos(a)];
 return [eye[0]+(-dx*right[0]+dy*forward[0])*pixel,eye[1]+(-dx*right[1]+dy*forward[1])*pixel,eye[2]];
}
function dolly(eye,distance,delta,pitch,bearing){
 const next=distance*Math.pow(2,-delta);
 return {eye:offset(eye,distance-next,pitch,bearing),distance:next};
}
if(typeof module==="object"&&module.exports){module.exports={SKY_MAX,direction,offset,panEye,dolly};return;}
const map=window.map, ML=window.maplibregl;
if(!map||!ML)return;
const canvas=map.getCanvas(),container=map.getCanvasContainer();
const handlers=["dragPan","dragRotate","touchPitch","touchZoomRotate","scrollZoom","doubleClickZoom","keyboard","boxZoom"];
const initial=new Map();
const pointers=new Map();
let active=false,frame=0,deltaZoom=0,dx=0,dy=0,dp=0,db=0,dragged=false,blockClickUntil=0,pose=null;
const nativeZoomTo=map.zoomTo;
const threeD=()=>window.wxMode==="3d";
function readPose(){
 const tr=map.transform,distance=tr.cameraToCenterDistance/tr.worldSize;
 const c=ML.MercatorCoordinate.fromLngLat(map.getCenter(),tr.elevation||0);
 const pitch=map.getPitch(),bearing=map.getBearing();
 return {eye:offset([c.x,c.y,c.z],-distance,pitch,bearing),distance,pitch,bearing,zoom:map.getZoom()};
}
function applyPose(p){
 const eyeCoord=new ML.MercatorCoordinate(...p.eye),ll=eyeCoord.toLngLat();
 const ground=map.queryTerrainElevation(ll);
 if(Number.isFinite(ground))p.eye[2]=Math.max(p.eye[2],ML.MercatorCoordinate.fromLngLat(ll,ground+CLEARANCE_M).z);
 const c=new ML.MercatorCoordinate(...offset(p.eye,p.distance,p.pitch,p.bearing));
 // A floating target is allowed to be above the ground. Every gesture uses
 // the same local pose even when the look direction passes through 90°.
 map.setCenterClampedToGround(false);
 map.jumpTo({center:c.toLngLat(),elevation:c.toAltitude(),zoom:p.zoom,pitch:p.pitch,bearing:p.bearing},{veFreeCamera:true});
}
function clearDeltas(){dx=dy=dp=db=deltaZoom=0;}
function flush(){
 frame=0;if(!active||!threeD()){clearDeltas();return;}
 if(!dx&&!dy&&!dp&&!db&&!deltaZoom)return;
 const p=pose||readPose();pose=p;
 p.pitch=clamp(p.pitch+dp,0,SKY_MAX);p.bearing+=db;
 const pixel=p.distance/map.transform.cameraToCenterDistance;
 p.eye=panEye(p.eye,dx,dy,pixel,p.bearing);
 const z=clamp(p.zoom+deltaZoom,map.getMinZoom(),map.getMaxZoom());
 const movement=dolly(p.eye,p.distance,z-p.zoom,p.pitch,p.bearing);
 p.eye=movement.eye;p.distance=movement.distance;p.zoom=z;
 clearDeltas();
 applyPose(p);
 if(!pointers.size)pose=null;
}
function queue(){if(!frame)frame=requestAnimationFrame(flush);}
function finishPending(){if(frame){cancelAnimationFrame(frame);flush();}}
function start(){if(!pose){map.stop();pose=readPose();}}
function consume(e){e.preventDefault();e.stopPropagation();}
function two(){
 const [a,b]=pointers.values();
 return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,gap:Math.hypot(b.x-a.x,b.y-a.y),angle:Math.atan2(b.y-a.y,b.x-a.x)};
}
canvas.addEventListener("pointerdown",e=>{
 if(!active||!threeD()||(e.pointerType==="mouse"&&![0,1,2].includes(e.button)))return;
 if(!pointers.size){finishPending();pose=null;dragged=false;blockClickUntil=0;}
 if(pointers.size>=2)return;
 start();pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,button:e.button,look:e.button!==0||e.ctrlKey});
 // Keep a simple tap available to MapLibre's separate feature-click handling.
 if(e.button!==0&&e.pointerType==="mouse")consume(e);
},true);
canvas.addEventListener("pointermove",e=>{
 const p=pointers.get(e.pointerId);if(!active||!p)return;
 const x=e.clientX,y=e.clientY;
 if(pointers.size===2){
   const before=two();p.x=x;p.y=y;const after=two();
   if(before.gap>8&&after.gap>8)deltaZoom+=Math.log2(after.gap/before.gap);
   db-=Math.atan2(Math.sin(after.angle-before.angle),Math.cos(after.angle-before.angle))*180/Math.PI;
   // Vertical movement of both fingers tilts at a stationary eye.
   dp+=(before.y-after.y)*.45;
   dx+=after.x-before.x;
 }else{
   if(Math.hypot(x-p.x,y-p.y)<1&&!dragged)return;
   if(p.look){db+=(x-p.x)*.35;dp+=(p.y-y)*.45;}
   else{dx+=x-p.x;dy+=y-p.y;}
   p.x=x;p.y=y;
 }
 dragged=true;consume(e);
 if(!canvas.hasPointerCapture(e.pointerId))try{canvas.setPointerCapture(e.pointerId);}catch(_){}
 queue();
},true);
function end(e){
 if(!pointers.has(e.pointerId))return;
 pointers.delete(e.pointerId);if(dragged)blockClickUntil=performance.now()+320;
 if(!pointers.size){finishPending();pose=null;dragged=false;}
}
for(const type of ["pointerup","pointercancel","lostpointercapture"])window.addEventListener(type,end,true);
canvas.addEventListener("click",e=>{if(active&&performance.now()<blockClickUntil){e.preventDefault();e.stopImmediatePropagation();}},true);
canvas.addEventListener("contextmenu",e=>{if(active)consume(e);},true);
container.addEventListener("wheel",e=>{
 if(!active||!e.deltaY||e.target!==canvas)return;
 consume(e);start();
 const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?container.clientHeight:1);
 deltaZoom+=clamp(-pixels*.003,-1,1);queue();
},{capture:true,passive:false});
container.addEventListener("dblclick",e=>{if(active&&e.target===canvas){consume(e);start();deltaZoom+=e.shiftKey?-1:1;queue();}},true);
container.addEventListener("keydown",e=>{
 if(!active||e.target!==canvas)return;
 const pan=60,turn=8;
 switch(e.key){
 case "+":case "=":deltaZoom++;break;case "-":case "_":deltaZoom--;break;
 case "ArrowUp":if(e.shiftKey)dp+=turn;else dy+=pan;break;
 case "ArrowDown":if(e.shiftKey)dp-=turn;else dy-=pan;break;
 case "ArrowLeft":if(e.shiftKey)db-=turn;else dx+=pan;break;
 case "ArrowRight":if(e.shiftKey)db+=turn;else dx-=pan;break;
 default:return;
 }
 consume(e);start();queue();
},true);
// Navigation +/- buttons call zoomTo; explicit programmatic camera moves
// remain native (search, geolocation, fitBounds and the compass).
map.zoomTo=function(zoom,options,eventData){
 if(!active||!threeD()||options&&(options.around||options.center||options.offset||options.pitch!==undefined||options.bearing!==undefined))return nativeZoomTo.apply(this,arguments);
 const value=Number(zoom);if(!Number.isFinite(value))return this;
 start();deltaZoom=value-map.getZoom();queue();return this;
};
function resetInputs(){if(frame)cancelAnimationFrame(frame);frame=0;clearDeltas();pointers.clear();pose=null;dragged=false;blockClickUntil=0;}
function sync(mode){
 resetInputs();
 if(mode==="3d"){
   if(!active){
     for(const name of handlers){const h=map[name];if(h){initial.set(name,h.isEnabled());h.disable();}}
     active=true;
     canvas.style.touchAction="none";
     container.style.touchAction="none";
   }
   map.setMaxBounds(null);window.wxFitRegion?.();
   map.setMaxPitch(SKY_MAX);
   // Terrain mode switch may retain a stale requested pitch cap. Commit it.
   map.jumpTo({pitch:map.getPitch(),elevation:map.transform.elevation});
   map.setCenterClampedToGround(false);
 }else{
   if(active){
     active=false;for(const [name,on] of initial)if(on)map[name]?.enable();initial.clear();
     canvas.style.touchAction="";container.style.touchAction="";
   }
   map.setCenterClampedToGround(true);map.setMaxPitch(0);
   map.jumpTo({pitch:0,elevation:0});window.wxFitRegion?.();
 }
}
const oldMode=window.wxSetMode;
if(typeof oldMode==="function")window.wxSetMode=function(mode){
 const previous=window.wxMode;
 // Leaving the aerial view at an ordinary downward angle before the
 // underlying 2D switch avoids projecting a virtual target into the sky.
 if(previous==="3d"&&mode==="2d"){
   resetInputs();const p=readPose(),eye=new ML.MercatorCoordinate(...p.eye).toLngLat();
   map.setCenterClampedToGround(true);map.jumpTo({center:eye,pitch:0,elevation:map.queryTerrainElevation(eye)||0});
 }
 const result=oldMode.apply(this,arguments);
 if(previous!==mode&&window.wxMode===mode)sync(mode);
 return result;
};
if(threeD())sync("3d");
})();
