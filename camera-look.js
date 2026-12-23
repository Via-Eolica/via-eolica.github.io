/* 3D camera: MapLibre 5 supports above-horizon pitch when the look target
   is not clamped to the terrain. Ordinary map navigation remains unchanged. */
(function(){
"use strict";
const NORMAL_MAX=85,SKY_MAX=120,RESET_PITCH=60;
const radians=value=>value*Math.PI/180;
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
if(typeof module==="object"&&module.exports){
 module.exports={NORMAL_MAX,SKY_MAX,RESET_PITCH,direction,eyeFromTarget,targetFromEye};return;
}
const map=window.map,ML=window.maplibregl;
if(!map||!ML)return;
let groundView=null,eye=null,updating=false,control=null,input=null,readout=null,reset=null;
function threeD(){return window.wxMode==="3d";}
function sync(){
 if(!control)return;
 control.hidden=!threeD();
 const pitch=Math.round(map.getPitch());
 input.value=String(pitch);
 readout.value=pitch+"°";
 readout.textContent=pitch+"°";
 input.setAttribute("aria-valuetext",pitch>90?(pitch-90)+"° над хоризонта":pitch===90?"Хоризонт":pitch+"° наклон");
}
function setPitchNormal(pitch){
 map.setPitch(Math.max(0,Math.min(NORMAL_MAX,pitch)));
}
function beginSky(){
 // Move to the ordinary maximum first, then capture that real eye position.
 // A fixed eye and fixed Mercator distance avoid zooming into a distant
 // virtual target when moving through a horizontal view.
 if(map.getPitch()<NORMAL_MAX)setPitchNormal(NORMAL_MAX);
 const tr=map.transform;
 const distance=tr?.cameraToCenterDistance/tr?.worldSize;
 if(!Number.isFinite(distance)||distance<=0||typeof map.setCenterClampedToGround!=="function")return false;
 const center=map.getCenter(),bearing=map.getBearing(),pitch=map.getPitch(),zoom=map.getZoom();
 const elevation=Number.isFinite(tr.elevation)?tr.elevation:(map.queryTerrainElevation(center)||0);
 const target=ML.MercatorCoordinate.fromLngLat(center,elevation);
 const cam=eyeFromTarget([target.x,target.y,target.z],distance,pitch,bearing);
 // A small clearance prevents the native collision correction from
 // pushing the camera back toward the ground when looking upward.
 const camera=new ML.MercatorCoordinate(...cam),ll=camera.toLngLat();
 const terrain=map.queryTerrainElevation(ll);
 if(Number.isFinite(terrain)){
   const minimum=ML.MercatorCoordinate.fromLngLat(ll,terrain+5).z;
   cam[2]=Math.max(cam[2],minimum);
 }
 groundView={center,zoom,bearing,pitch};
 eye={position:cam,distance,zoom};
 try{map.setCenterClampedToGround(false);map.setMaxPitch(SKY_MAX);}
 catch(error){
   map.setCenterClampedToGround(true);groundView=eye=null;
   console.warn("Via Eolica: upward camera unavailable",error);
   return false;
 }
 return true;
}
function leaveSky(pitch=RESET_PITCH){
 if(!groundView)return;
 const view=groundView,bearing=map.getBearing();
 groundView=eye=null;
 // Restore the same ground anchor instead of leaving an invisible point
 // in the sky as the center when the user returns to the map.
 map.setCenterClampedToGround(true);
 map.setMaxPitch(NORMAL_MAX);
 const elevation=map.queryTerrainElevation(view.center);
 const opts={center:view.center,zoom:view.zoom,bearing,pitch:Math.max(0,Math.min(NORMAL_MAX,pitch))};
 if(Number.isFinite(elevation))opts.elevation=elevation;
 map.jumpTo(opts);
}
function setLook(value){
 const pitch=Math.max(0,Math.min(SKY_MAX,Number(value)));
 if(!threeD()||!Number.isFinite(pitch))return;
 updating=true;
 try{
   if(pitch<=NORMAL_MAX){
     if(groundView)leaveSky(pitch);else setPitchNormal(pitch);
   }else{
     if(!groundView&&!beginSky()){setPitchNormal(NORMAL_MAX);return;}
     const bearing=map.getBearing();
     const [x,y,z]=targetFromEye(eye.position,eye.distance,pitch,bearing);
     const target=new ML.MercatorCoordinate(x,y,z);
     map.jumpTo({center:target.toLngLat(),elevation:target.toAltitude(),zoom:eye.zoom,bearing,pitch});
   }
 }finally{updating=false;sync();}
}
function install(){
 if(control)return;
 control=document.createElement("div");
 control.id="veCameraLook";
 control.className="maplibregl-ctrl maplibregl-ctrl-group";
 control.hidden=true;
 Object.assign(control.style,{padding:"7px 9px",width:"166px",boxSizing:"border-box",color:"#26343b",background:"#fff"});
 control.innerHTML='<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:12px;font-weight:600"><label for="veCameraPitch">Поглед</label><output id="veCameraPitchValue" for="veCameraPitch">0°</output></div><input id="veCameraPitch" aria-label="Наклон на камерата; 90 градуса е хоризонтът" type="range" min="0" max="120" step="1" value="0" style="display:block;width:100%;margin:5px 0;accent-color:#347456"><div style="display:flex;gap:6px;justify-content:space-between"><button type="button" id="veCameraHorizon" style="height:25px;width:auto;padding:0 6px;font-size:11px">Хоризонт</button><button type="button" id="veCameraReset" style="height:25px;width:auto;padding:0 6px;font-size:11px">Към терена</button></div>';
 input=control.querySelector("#veCameraPitch");readout=control.querySelector("#veCameraPitchValue");reset=control.querySelector("#veCameraReset");
 input.addEventListener("input",()=>setLook(input.value));
 control.querySelector("#veCameraHorizon").addEventListener("click",()=>setLook(90));
 reset.addEventListener("click",()=>setLook(RESET_PITCH));
 // Prevent a range drag from panning the map behind the control.
 for(const type of ["pointerdown","mousedown","touchstart","dblclick","wheel"])control.addEventListener(type,event=>event.stopPropagation(),{passive:true});
 map.addControl({onAdd:()=>control,onRemove:()=>control.remove()},"bottom-right");
 map.on("pitch",sync);
 map.on("terrain",sync);
 map.on("style.load",sync);
 map.on("pitchend",()=>{
   if(!updating&&groundView&&map.getPitch()<=NORMAL_MAX){
     updating=true;try{leaveSky(map.getPitch());}finally{updating=false;sync();}
   }
 });
 // Return to ground before 2D removes terrain and sets the native cap to 0.
 const oldMode=window.wxSetMode;
 if(typeof oldMode==="function")window.wxSetMode=function(mode){
   if(mode==="2d"&&groundView){
     updating=true;try{leaveSky(0);}finally{updating=false;}
   }
   const result=oldMode.apply(this,arguments);sync();return result;
 };
 // Keyboard controls also support skyward pitch if the control is focused.
 sync();
}
// Direct right-button drag, without a separate camera widget.
const canvas=map.getCanvas();
let drag=null;
canvas.addEventListener("pointerdown",e=>{
 if(!threeD()||e.button!==2)return;
 e.preventDefault();e.stopImmediatePropagation();
 drag={y:e.clientY,x:e.clientX,pitch:map.getPitch(),bearing:map.getBearing()};
 map.stop();map.dragRotate.disable();canvas.setPointerCapture(e.pointerId);
},true);
canvas.addEventListener("pointermove",e=>{
 if(!drag)return;
 e.preventDefault();e.stopImmediatePropagation();
 map.setBearing(drag.bearing+(e.clientX-drag.x)*.35);
 setLook(drag.pitch+(drag.y-e.clientY)*.35);
},true);
function endDrag(e){if(!drag)return;drag=null;map.dragRotate.enable();if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);}
canvas.addEventListener("pointerup",endDrag,true);
canvas.addEventListener("pointercancel",endDrag,true);
canvas.addEventListener("contextmenu",e=>{if(threeD())e.preventDefault();});
canvas.addEventListener("wheel",e=>{
 if(!eye||!threeD())return;
 e.preventDefault();e.stopImmediatePropagation();
 const delta=Math.max(-1,Math.min(1,-e.deltaY*.002));
 const d=direction(map.getPitch(),map.getBearing());
 const step=eye.distance*(1-Math.pow(2,-delta));
 const next=eye.position.map((v,i)=>v+d[i]*step);
 const coord=new ML.MercatorCoordinate(...next);
 const ground=map.queryTerrainElevation(coord.toLngLat());
 if(Number.isFinite(ground)&&coord.toAltitude()<ground+5)return;
 eye.position=next;setLook(map.getPitch());
},{capture:true,passive:false});
const oldMode=window.wxSetMode;
if(typeof oldMode==="function")window.wxSetMode=function(mode){
 if(mode==="2d"&&groundView)leaveSky(0);
 return oldMode.apply(this,arguments);
};
})();
