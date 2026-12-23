/* Native MapLibre 5.24.2 navigation, extended with a continuous eye pose
   for near-horizontal / upward views. No DOM event interception, no
   disabled gesture handlers, no jumpTo on each pointer event. */
(function(){
"use strict";
const SKY_MAX=150, FREE_START=68, FREE_END=58, CLEARANCE_M=2;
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
function panEye(eye,dx,dy,pixel,bearing,pitch=0){
 const a=rad(bearing),right=[Math.cos(a),Math.sin(a)],forward=[Math.sin(a),-Math.cos(a)];
 // A bounded ground-plane drag, with no division by a horizon ray.
 const speed=1/Math.max(.38,Math.abs(Math.cos(rad(pitch))));
 return [eye[0]+(-dx*right[0]+dy*forward[0]*speed)*pixel,
         eye[1]+(-dx*right[1]+dy*forward[1]*speed)*pixel,eye[2]];
}
function dolly(eye,distance,delta,pitch,bearing){
 const next=distance*Math.pow(2,-delta);
 return {eye:offset(eye,distance-next,pitch,bearing),distance:next};
}
function bearingDelta(from,to){return ((to-from+540)%360)-180;}
function movePose(p,d,limits){
 const pitch=clamp(p.pitch+(d.pitchDelta||0),0,SKY_MAX);
 const bearing=p.bearing+(d.bearingDelta||0);
 const zoom=clamp(p.zoom+(d.zoomDelta||0),limits.min,limits.max);
 const pan=d.panDelta||{x:0,y:0};
 const eye=panEye(p.eye,pan.x,pan.y,p.pixel,p.bearing,p.pitch);
 const motion=dolly(eye,p.distance,zoom-p.zoom,pitch,bearing);
 // Keep the zoom point under the cursor/pinch midpoint on a local plane
 // perpendicular to the view, including when that point is in the sky.
 const anchor=d.zoomAnchor;
 if(anchor&&zoom!==p.zoom){
   const b=rad(bearing),a=rad(pitch),ratio=(1-motion.distance/p.distance)*p.pixel;
   const right=[Math.cos(b),Math.sin(b),0],up=[Math.cos(a)*Math.sin(b),-Math.cos(a)*Math.cos(b),Math.sin(a)];
   motion.eye=motion.eye.map((v,i)=>v+ratio*(anchor.x*right[i]-anchor.y*up[i]));
 }
 return {eye:motion.eye,distance:motion.distance,zoom,pitch,bearing,pixel:p.pixel*motion.distance/p.distance};
}
if(typeof module==="object"&&module.exports){
 module.exports={SKY_MAX,FREE_START,FREE_END,direction,offset,panEye,dolly,movePose,bearingDelta};return;
}
const map=window.map, ML=window.maplibregl;
if(!map||!ML)return;
const h=map.handlers;
if(!h||typeof h._updateMapTransform!=="function"||typeof map._getTransformForUpdate!=="function"||
   typeof map._applyUpdatedTransform!=="function"||!map.cameraHelper){
 console.warn("Via Eolica: unsupported camera engine; using standard gestures.");
 return;
}
const nativeUpdate=h._updateMapTransform;
const nativeInertia=h._inertia._onMoveEnd;
const helper=map.cameraHelper, nativeHelperEase=helper.handleEaseTo;
const nativeEase=map.easeTo,nativeFly=map.flyTo,nativeJump=map.jumpTo,nativeBounds=map.getBounds;
const originalSnap=h._bearingSnap;
let free=false, freeEase=false;
const threeD=()=>window.wxMode==="3d";
const limits=()=>({min:map.getMinZoom(),max:map.getMaxZoom()});
function readPose(tr=map.transform){
 const distance=tr.cameraToCenterDistance/tr.worldSize;
 const c=ML.MercatorCoordinate.fromLngLat(tr.center,tr.elevation||0);
 return {eye:offset([c.x,c.y,c.z],-distance,tr.pitch,tr.bearing),
         distance,pitch:tr.pitch,bearing:tr.bearing,zoom:tr.zoom,pixel:1/tr.worldSize};
}
function elevationAt(ll){const el=map.queryTerrainElevation(ll);return Number.isFinite(el)?el:null;}
function clearTerrainMovement(){
 h._terrainMovement=false;map._elevationFreeze=false;
}
function enterFree(){
 if(free)return;
 free=true;
 clearTerrainMovement();
 map.setCenterClampedToGround(false);
 h._bearingSnap=0;
 // Do not continue terrain-bound inertia into a sky-facing view.
 h._inertia.clear();
}
function resetFree(){
 free=false;clearTerrainMovement();h._bearingSnap=originalSnap;
 map.setCenterClampedToGround(true);
}
function clearance(p){
 const eye=new ML.MercatorCoordinate(...p.eye),ll=eye.toLngLat();
 const ground=elevationAt(ll);
 if(ground!==null)p.eye[2]=Math.max(p.eye[2],ML.MercatorCoordinate.fromLngLat(ll,ground+CLEARANCE_M).z);
 return p;
}
function writePose(tr,p){
 clearance(p);
 const c=new ML.MercatorCoordinate(...offset(p.eye,p.distance,p.pitch,p.bearing));
 tr.setZoom(p.zoom);tr.setPitch(p.pitch);tr.setBearing(p.bearing);
 tr.setCenter(c.toLngLat());tr.setElevation(c.toAltitude());
}
// Re-anchor to the ground only once the direction is comfortably downward.
// Changing the local focus distance and zoom together keeps the physical eye
// and projection unchanged; no zoom-to-horizon or jump to a previous center.
function grounded(p){
 if(p.pitch>FREE_END)return null;
 const eye=new ML.MercatorCoordinate(...p.eye),ll=eye.toLngLat();
 let el=elevationAt(ll);
 if(el===null)return null;
 let target,d=p.distance;
 const dz=-direction(p.pitch,p.bearing)[2];
 for(let i=0;i<6;i++){
   const scale=ML.MercatorCoordinate.fromLngLat(target?.toLngLat()||ll,el).z;
   d=(p.eye[2]-scale)/dz;
   if(!Number.isFinite(d)||d<=0)return null;
   target=new ML.MercatorCoordinate(...offset(p.eye,d,p.pitch,p.bearing));
   const next=elevationAt(target.toLngLat());
   if(next===null)return null;
   if(Math.abs(next-el)<.1)break;
   el=next;
 }
 const zoom=p.zoom+Math.log2(p.distance/d);
 if(zoom<map.getMinZoom()||zoom>map.getMaxZoom())return null;
 return {...p,distance:d,zoom,pixel:p.pixel*d/p.distance};
}
function finishGround(){
 if(!free||map.getPitch()>FREE_END)return;
 const pose=grounded(readPose());
 if(!pose)return;
 // Do not emit a second movement cycle just for changing the virtual focus.
 const tr=map._getTransformForUpdate();
 writePose(tr,pose);map._applyUpdatedTransform(tr);
 resetFree();delete map._requestedCameraState;map._update();
}
// Native gesture processing, classification, click tolerance, render
// batching, wheel smoothing and lifecycle remain untouched. Replace only
// the map-ray intersection math, and only at angles where it is unstable.
h._updateMapTransform=function(delta,events,deactivated){
 if(!threeD())return nativeUpdate.apply(this,arguments);
 const pitch=map.getPitch();
 const nextPitch=clamp(pitch+(delta.pitchDelta||0),0,SKY_MAX);
 if(!free&&pitch<FREE_START&&nextPitch<FREE_START)return nativeUpdate.apply(this,arguments);
 const changed=delta.panDelta?.mag()||delta.zoomDelta||delta.bearingDelta||delta.pitchDelta||delta.rollDelta;
 if(!changed){
   this._fireEvents(events,deactivated,true);
   return;
 }
 map._stop(true);
 enterFree();
 const anchor=delta.pinchAround??delta.around,cp=map.transform.centerPoint;
 const zoomAnchor=anchor&&Number.isFinite(anchor.x)&&Number.isFinite(anchor.y)?
   {x:anchor.x-cp.x,y:anchor.y-cp.y}:null;
 const p=movePose(readPose(),{...delta,zoomAnchor},limits());
 const tr=map._getTransformForUpdate();
 writePose(tr,p);
 map._applyUpdatedTransform(tr);
 map._update();
 this._fireEvents(events,deactivated,true);
};
// Native inertia (which projects onto the ground) runs normally at normal
// tilts. At sky angles it would move toward a fictitious ground intersection.
h._inertia._onMoveEnd=function(){
 if(threeD()&&free){this.clear();return undefined;}
 return nativeInertia.apply(this,arguments);
};
// Use the engine's own ease scheduler for navigation buttons, double-tap,
// keyboard, compass and programmatic angle-only changes above the horizon.
helper.handleEaseTo=function(tr,opts){
 if(!freeEase)return nativeHelperEase.apply(this,arguments);
 const start=readPose(tr);
 const endZoom=clamp(opts.zoom??start.zoom,map.getMinZoom(),map.getMaxZoom());
 const endPitch=clamp(opts.pitch??start.pitch,0,SKY_MAX);
 const db=bearingDelta(start.bearing,opts.bearing??start.bearing);
 const pan=opts.offsetAsPoint||{x:0,y:0};
 return {
   isZooming:endZoom!==start.zoom,elevationCenter:tr.center,
   easeFunc(k){
     const p=movePose(start,{
       zoomDelta:(endZoom-start.zoom)*k,pitchDelta:(endPitch-start.pitch)*k,
       bearingDelta:db*k,panDelta:{x:pan.x*k,y:pan.y*k}
     },limits());
     writePose(tr,p);
   }
 };
};
function groundForDestination(options){
 if(!free)return options;
 // A selected search result is a ground location, not the current aerial
 // focus. Its ordinary map fly-to must not inherit a sky-facing angle.
 resetFree();
 return {...options,pitch:Math.min(options.pitch??map.getPitch(),FREE_END)};
}
map.easeTo=function(options,eventData){
 if(!threeD()||!options)return nativeEase.apply(this,arguments);
 if(options.center!==undefined&&options.center!==null){
   return nativeEase.call(this,groundForDestination(options),eventData);
 }
 if(!free&&Math.max(map.getPitch(),options.pitch??0)<FREE_START)return nativeEase.apply(this,arguments);
 enterFree();
 freeEase=true;
 try{
   return nativeEase.call(this,{...options,around:undefined,freezeElevation:true},eventData);
 }finally{freeEase=false;}
};
map.flyTo=function(options,eventData){
 if(threeD()&&free&&options?.center!==undefined)return nativeFly.call(this,groundForDestination(options),eventData);
 if(threeD()&&free)return map.easeTo(options,eventData);
 return nativeFly.apply(this,arguments);
};
map.jumpTo=function(options,eventData){
 if(threeD()&&free&&options?.center!==undefined)return nativeJump.call(this,groundForDestination(options),eventData);
 // A saved aerial pitch alone lacks the corresponding eye elevation.
 // Ground-only startup code should never place the camera below terrain.
 if(threeD()&&!free&&options?.pitch>90&&options.elevation===undefined)
   return nativeJump.call(this,{...options,pitch:FREE_END},eventData);
 return nativeJump.apply(this,arguments);
};
map.on("moveend",()=>{
 if(threeD()&&free&&map.getPitch()<=FREE_END)finishGround();
});
// Approximate a bounded ground neighborhood for legacy viewport-based
// overlay fetchers when the actual central ray is in the sky. MapLibre's
// render transform and projection continue to use the exact camera.
map.getBounds=function(){
 if(!threeD()||!free||map.getPitch()<72)return nativeBounds.apply(this,arguments);
 const p=readPose(),eye=new ML.MercatorCoordinate(...p.eye);
 const ll=eye.toLngLat(),radius=clamp(p.distance*6,500*eye.meterInMercatorCoordinateUnits(),200000*eye.meterInMercatorCoordinateUnits());
 const west=new ML.MercatorCoordinate(eye.x-radius,eye.y+radius,0).toLngLat();
 const east=new ML.MercatorCoordinate(eye.x+radius,eye.y-radius,0).toLngLat();
 return new ML.LngLatBounds(west,east);
};
function finalizeMode(mode){
 if(mode==="3d"){
   map.setMaxBounds(null);window.wxFitRegion?.();
   map.setMaxPitch(SKY_MAX);
   nativeJump.call(map,{pitch:Math.min(map.getPitch(),FREE_START-1)});
 }else{
   resetFree();map.setMaxPitch(0);
   nativeJump.call(map,{pitch:0,elevation:0});
   window.wxFitRegion?.();
 }
}
const oldMode=window.wxSetMode;
if(typeof oldMode==="function")window.wxSetMode=function(mode){
 const previous=window.wxMode;
 if(previous==="3d"&&mode==="2d"&&free){
   map.stop();const eye=new ML.MercatorCoordinate(...readPose().eye).toLngLat();
   resetFree();nativeJump.call(map,{center:eye,pitch:0,elevation:elevationAt(eye)||0});
 }
 const result=oldMode.apply(this,arguments);
 if(previous!==mode&&window.wxMode===mode)finalizeMode(mode);
 return result;
};
if(threeD())finalizeMode("3d");
})();
