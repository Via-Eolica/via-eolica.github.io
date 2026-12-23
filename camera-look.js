/* 3D camera: use a local virtual target near/above the horizon, not a
   terrain intersection at infinity. Wheel, +/- and pinch use the same pose. */
(function(){
"use strict";
const NORMAL_MAX=85,SKY_MAX=120,FREE_PITCH=78,RETURN_PITCH=72,RESET_PITCH=60;
const radians=value=>value*Math.PI/180;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
function direction(pitch,bearing){
 const p=radians(pitch),b=radians(bearing);
 return [Math.sin(p)*Math.sin(b),-Math.sin(p)*Math.cos(b),-Math.cos(p)];
}
function eyeFromTarget(target,distance,pitch,bearing){
 const d=direction(pitch,bearing);
 return target.map((value,i)=>value-distance*d[i]);
}
function targetFromEye(eye,distance,pitch,bearing){
 const d=direction(pitch,bearing);
 return eye.map((value,i)=>value+distance*d[i]);
}
// A real dolly with a changing zoom scale: reversing a zoom reverses the eye
// motion (unless terrain clearance or a native zoom limit was reached).
function dolly(eye,distance,delta,pitch,bearing){
 const nextDistance=distance*Math.pow(2,-delta);
 return {position:targetFromEye(eye,distance-nextDistance,pitch,bearing),distance:nextDistance};
}
if(typeof module==="object"&&module.exports){
 module.exports={NORMAL_MAX,SKY_MAX,RESET_PITCH,FREE_PITCH,RETURN_PITCH,direction,eyeFromTarget,targetFromEye,dolly};return;
}
const map=window.map,ML=window.maplibregl;
if(!map||!ML)return;
let free=false,updating=false,drag=null,gesture=null,frame=0,pendingZoom=0,pendingLook=null;
const canvas=map.getCanvas(),container=map.getCanvasContainer();
function threeD(){return window.wxMode==="3d";}
function readPose(){
 const tr=map.transform,distance=tr?.cameraToCenterDistance/tr?.worldSize;
 if(!Number.isFinite(distance)||distance<=0)return null;
 const bearing=map.getBearing(),pitch=map.getPitch(),zoom=map.getZoom();
 const target=ML.MercatorCoordinate.fromLngLat(map.getCenter(),Number.isFinite(tr.elevation)?tr.elevation:0);
 return {position:eyeFromTarget([target.x,target.y,target.z],distance,pitch,bearing),distance,bearing,pitch,zoom};
}
function clearance(position){
 const coord=new ML.MercatorCoordinate(...position),ll=coord.toLngLat();
 const el=map.queryTerrainElevation(ll);
 if(Number.isFinite(el))position[2]=Math.max(position[2],ML.MercatorCoordinate.fromLngLat(ll,el+5).z);
 return position;
}
function beginFree(){
 if(free)return true;
 if(typeof map.setCenterClampedToGround!=="function")return false;
 map.stop();map.setCenterClampedToGround(false);map.setMaxPitch(SKY_MAX);free=true;
 return true;
}
function applyPose(position,distance,pitch,bearing,zoom){
 const [x,y,z]=targetFromEye(clearance(position),distance,pitch,bearing);
 const center=new ML.MercatorCoordinate(x,y,z);
 map.jumpTo({center:center.toLngLat(),elevation:center.toAltitude(),zoom,bearing,pitch});
}
// When looking down again, find a nearby terrain anchor along the current ray.
// Never return to the historical ground point from before the user zoomed/panned.
function leaveFree(pitch){
 if(!free)return;
 const pose=readPose();
 free=false;
 if(!pose){map.setCenterClampedToGround(true);map.setMaxPitch(NORMAL_MAX);return;}
 const eye=new ML.MercatorCoordinate(...pose.position),ll=eye.toLngLat(),bearing=pose.bearing;
 pitch=clamp(pitch,0,NORMAL_MAX);
 let center=ll,el=map.queryTerrainElevation(ll);
 if(!Number.isFinite(el))el=0;
 let distance=pose.distance;
 const d=direction(pitch,bearing),maxDistance=pose.distance*Math.pow(2,pose.zoom-map.getMinZoom()),minDistance=pose.distance*Math.pow(2,pose.zoom-map.getMaxZoom());
 for(let i=0;i<5;i++){
   const height=ML.MercatorCoordinate.fromLngLat(center,el).z;
   distance=clamp((pose.position[2]-height)/Math.max(.05,-d[2]),minDistance,maxDistance);
   const p=targetFromEye(pose.position,distance,pitch,bearing);
   center=new ML.MercatorCoordinate(p[0],p[1],0).toLngLat();
   const next=map.queryTerrainElevation(center);if(!Number.isFinite(next))break;el=next;
 }
 const zoom=clamp(pose.zoom+Math.log2(pose.distance/distance),map.getMinZoom(),map.getMaxZoom());
 map.setCenterClampedToGround(true);
 // Set the cap before committing the grounded camera. MapLibre's terrain
 // camera retains a requested transform until moveend; changing the cap
 // last can leave a stale transform (e.g. maxPitch=0 after a mode switch).
 map.setMaxPitch(NORMAL_MAX);
 map.jumpTo({center,elevation:el,zoom,bearing,pitch});
}
function setLook(pitch,bearing){
 if(!threeD())return;
 pitch=clamp(pitch,0,SKY_MAX);
 if(!Number.isFinite(pitch)||!Number.isFinite(bearing))return;
 if(free&&pitch<=RETURN_PITCH){
   // Apply the bearing as part of the virtual pose before re-anchoring.
   const pose=readPose();if(pose)applyPose(pose.position,pose.distance,pitch,bearing,pose.zoom);
   leaveFree(pitch);return;
 }
 if(pitch>=FREE_PITCH||free){
   if(!beginFree())return;
   const pose=readPose();if(pose)applyPose(pose.position,pose.distance,pitch,bearing,pose.zoom);
 }else map.jumpTo({pitch:clamp(pitch,0,NORMAL_MAX),bearing});
}
function highPitch(){return threeD()&&(free||map.getPitch()>=FREE_PITCH);}
function zoom(delta){
 if(!Number.isFinite(delta)||!delta||!beginFree())return;
 const pose=readPose();if(!pose)return;
 const targetZoom=clamp(pose.zoom+delta,map.getMinZoom(),map.getMaxZoom());
 const movement=dolly(pose.position,pose.distance,targetZoom-pose.zoom,pose.pitch,pose.bearing);
 applyPose(movement.position,movement.distance,pose.pitch,pose.bearing,targetZoom);
}
function flush(){
 frame=0;const look=pendingLook,delta=pendingZoom;
 pendingLook=null;pendingZoom=0;
 if(!threeD())return;
 updating=true;
 try{if(look)setLook(look.pitch,look.bearing);if(delta&&highPitch())zoom(clamp(delta,-1.25,1.25));}
 finally{updating=false;}
}
function queue(){if(!frame)frame=requestAnimationFrame(flush);}
function queueZoom(delta){pendingZoom=clamp(pendingZoom+delta,-3,3);queue();}
function cancelPending(){if(frame)cancelAnimationFrame(frame);frame=0;pendingLook=null;pendingZoom=0;}
canvas.addEventListener("pointerdown",e=>{
 if(!threeD()||e.button!==2)return;
 e.preventDefault();e.stopImmediatePropagation();
 drag={id:e.pointerId,x:e.clientX,y:e.clientY,pitch:map.getPitch(),bearing:map.getBearing(),rotate:map.dragRotate.isEnabled()};
 map.stop();map.dragRotate.disable();canvas.setPointerCapture(e.pointerId);
},true);
canvas.addEventListener("pointermove",e=>{
 if(!drag||drag.id!==e.pointerId)return;
 e.preventDefault();e.stopImmediatePropagation();
 pendingLook={pitch:drag.pitch+(drag.y-e.clientY)*.35,bearing:drag.bearing+(e.clientX-drag.x)*.35};queue();
},true);
function endDrag(e){
 if(!drag||drag.id!==e.pointerId)return;
 const rotate=drag.rotate;drag=null;if(rotate)map.dragRotate.enable();
 if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);
}
canvas.addEventListener("pointerup",endDrag,true);
canvas.addEventListener("pointercancel",endDrag,true);
canvas.addEventListener("lostpointercapture",endDrag,true);
canvas.addEventListener("contextmenu",e=>{if(threeD())e.preventDefault();});
// Capture before MapLibre's native scroll handler can try to zoom toward an
// unprojectable sky pixel. At ordinary angles, retain normal cursor zoom.
container.addEventListener("wheel",e=>{
 if(!highPitch()||!e.deltaY)return;
 e.preventDefault();e.stopImmediatePropagation();
 const pixels=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?container.clientHeight:1);
 queueZoom(clamp(-pixels*.003,-.8,.8));
},{capture:true,passive:false});
// NavigationControl's +/- buttons use zoomTo. Keyboard and double-click
// can reach it too. Preserve regular map navigation at lower pitch.
const nativeZoomTo=map.zoomTo;
map.zoomTo=function(level,options,eventData){
 if(!highPitch())return nativeZoomTo.apply(this,arguments);
 queueZoom(Number(level)-map.getZoom());return this;
};
container.addEventListener("dblclick",e=>{
 if(!highPitch())return;
 e.preventDefault();e.stopImmediatePropagation();queueZoom(e.shiftKey?-1:1);
},true);
container.addEventListener("keydown",e=>{
 if(!highPitch()||!["+","=","-","_"].includes(e.key))return;
 e.preventDefault();e.stopImmediatePropagation();queueZoom(e.key==="-"||e.key==="_"?-1:1);
},true);
// Preserve native two-finger gestures below free-look pitch. Above it,
 // combine pinch, twist and vertical two-finger movement.
function touchPose(t){
 const dx=t[1].clientX-t[0].clientX,dy=t[1].clientY-t[0].clientY;
 return {gap:Math.hypot(dx,dy),angle:Math.atan2(dy,dx),y:(t[0].clientY+t[1].clientY)/2};
}
container.addEventListener("touchstart",e=>{
 if(!highPitch()||e.touches.length!==2)return;
 gesture=touchPose(e.touches);map.stop();
 e.preventDefault();e.stopImmediatePropagation();
},{capture:true,passive:false});
container.addEventListener("touchmove",e=>{
 if(!gesture||e.touches.length!==2)return;
 const next=touchPose(e.touches);e.preventDefault();e.stopImmediatePropagation();
 const twist=Math.atan2(Math.sin(next.angle-gesture.angle),Math.cos(next.angle-gesture.angle))*180/Math.PI;
 const base=pendingLook||{pitch:map.getPitch(),bearing:map.getBearing()};
 pendingLook={pitch:base.pitch+(gesture.y-next.y)*.35,bearing:base.bearing-twist};
 if(next.gap>0&&gesture.gap>0)queueZoom(Math.log2(next.gap/gesture.gap));
 gesture=next;queue();
},{capture:true,passive:false});
for(const event of ["touchend","touchcancel"])container.addEventListener(event,()=>{gesture=null;},true);
// A different map control may lower the pitch. Re-anchor the actual new eye.
map.on("pitchend",()=>{
 if(!updating&&free&&map.getPitch()<=RETURN_PITCH){updating=true;try{leaveFree(map.getPitch());}finally{updating=false;}}
});
const oldMode=window.wxSetMode;
if(typeof oldMode==="function")window.wxSetMode=function(mode){
 const previous=window.wxMode;
 if(mode==="2d"){cancelPending();gesture=null;if(free)leaveFree(0);}
 const result=oldMode.apply(this,arguments);
 if(previous!==mode&&window.wxMode===mode){
   // Commit the new pitch cap even when the actual pitch was already zero.
   // jumpTo emits moveend, discarding the engine's old requested transform
   // before DEM removal/re-addition (which the main map may defer a frame).
   map.jumpTo({pitch:mode==="2d"?0:map.getPitch(),bearing:map.getBearing()});
 }
 return result;
};
})();
