/* Idle-aware right-side map chrome; native fullscreen when available,
 * immersive map view on browsers that cannot enter native fullscreen. */
(function(){
"use strict";
const IDLE_MS=4000;
function init(){
 const root=document.documentElement,right=document.getElementById("rightui"),button=document.getElementById("fsbtn");
 if(!right||!button){setTimeout(init,250);return;}
 if(button.dataset.veFullscreenReady)return;
 button.dataset.veFullscreenReady="1";
 const nativeElement=()=>document.fullscreenElement||document.webkitFullscreenElement||null;
 const requestNative=()=>root.requestFullscreen||root.webkitRequestFullscreen;
 const canNative=()=>!!requestNative()&&(document.fullscreenEnabled!==false||document.webkitFullscreenEnabled===true);
 const exitNative=()=>document.exitFullscreen||document.webkitExitFullscreen;
 let immersive=false,mode=null,timer=null,entered=0,previousMouse=null;
 const pointers=new Set();
 const menus=["veToolsMenu","bmpanel","veMeasureMenu"];
 function clear(){if(timer!==null){clearTimeout(timer);timer=null;}}
 function menuOpen(){
   return menus.some(id=>{const el=document.getElementById(id);return el&&!el.hidden&&el.getBoundingClientRect().height>0;})||
     !!document.querySelector("#map .maplibregl-ctrl-attrib.maplibregl-compact-show");
 }
 function interacting(){
   return pointers.size>0||menuOpen()||!!right.querySelector(":focus-visible")||
     !!document.querySelector("#map :is(.maplibregl-ctrl-top-right,.maplibregl-ctrl-bottom-right) :focus-visible");
 }
 function hide(){clear();if(mode)root.dataset.veRightControls="hidden";}
 function schedule(){
   clear();if(!mode)return;
   timer=setTimeout(()=>{timer=null;if(interacting())schedule();else hide();},IDLE_MS);
 }
 function reveal(){if(!mode)return;root.dataset.veRightControls="visible";schedule();}
 function renderButton(){
   const on=!!mode,en=(root.lang||"").toLowerCase().startsWith("en");
   button.hidden=false;button.classList.toggle("on",on);
   const inside=button.querySelector(".fs-in"),outside=button.querySelector(".fs-out");
   if(inside)inside.hidden=on;if(outside)outside.hidden=!on;
   button.setAttribute("aria-pressed",String(on));
   const label=en?(on?"Exit full-screen map":"Full-screen map"):(on?"Изход от цял екран":"Карта на цял екран");
   button.setAttribute("aria-label",label);button.title=label;
 }
 function sync(){
   const next=nativeElement()?"native":immersive?"immersive":null;
   if(next!==mode){
     clear();mode=next;pointers.clear();
     if(mode){root.dataset.veFullscreen=mode;entered=performance.now();hide();}
     else{delete root.dataset.veFullscreen;delete root.dataset.veRightControls;}
     try{if(typeof map!=="undefined"&&map&&map.resize)setTimeout(()=>map.resize(),60);}catch(_){}
   }
   renderButton();
 }
 function fallback(){immersive=true;sync();}
 // The upstream handler hides the button on unsupported browsers. Replace
 // only that click handler; the map's own native fullscreen listeners stay.
 button.onclick=async function(e){
   e.stopPropagation();
   if(nativeElement()){
     try{await Promise.resolve(exitNative()?.call(document));}catch(_){}
     immersive=false;sync();return;
   }
   if(immersive){immersive=false;sync();return;}
   if(canNative()){
     try{await Promise.resolve(requestNative().call(root));sync();}
     catch(_){if(!nativeElement())fallback();}
   }else fallback();
 };
 document.addEventListener("fullscreenchange",()=>{if(nativeElement())immersive=false;sync();});
 document.addEventListener("webkitfullscreenchange",()=>{if(nativeElement())immersive=false;sync();});
 // Observe activity in capture phase, without suppressing a press, scroll,
 // map click, pan, or pinch. Even touches on empty map space reveal chrome.
 const passive={capture:true,passive:true};
 function pointerMove(e){
   if(e.pointerType==="mouse"||e.type==="mousemove"){
     const pos=[e.clientX,e.clientY];
     if(previousMouse&&pos[0]===previousMouse[0]&&pos[1]===previousMouse[1])return;
     previousMouse=pos;
     // Ignore a zero-delta resize event, not the user's real movement.
     if(performance.now()-entered<120&&e.movementX===0&&e.movementY===0)return;
   }
   if(mode)reveal();
 }
 function down(e){if(!mode)return;if(e.pointerId!=null)pointers.add(e.pointerId);reveal();}
 function up(e){if(e.pointerId!=null)pointers.delete(e.pointerId);if(mode)reveal();}
 if("PointerEvent" in window){
   document.addEventListener("pointermove",pointerMove,passive);
   document.addEventListener("pointerdown",down,passive);
   document.addEventListener("pointerup",up,passive);
   document.addEventListener("pointercancel",up,passive);
 }else{
   document.addEventListener("mousemove",pointerMove,passive);
   document.addEventListener("mousedown",down,passive);
   document.addEventListener("mouseup",up,passive);
 }
 document.addEventListener("touchstart",reveal,passive);
 document.addEventListener("click",reveal,passive);
 document.addEventListener("wheel",reveal,passive);
 document.addEventListener("keydown",e=>{
   if(!mode)return;
   if(e.key==="Escape"&&immersive){immersive=false;sync();return;}
   reveal();
 },true);
 window.addEventListener("blur",()=>{pointers.clear();if(mode)schedule();});
 function placeMenus(){
   for(const id of menus){
     const el=document.getElementById(id);
     if(!el||el.hidden||!el.parentElement||!el.getBoundingClientRect().width)continue;
     const a=el.parentElement.getBoundingClientRect(),below=innerHeight-a.bottom-12,above=a.top-12;
     const up=below<Math.min(210,el.scrollHeight+4)&&above>below;
     el.dataset.veOpenUp=String(up);
     el.style.setProperty("--ve-menu-max-height",Math.max(72,up?above:below)+"px");
   }
 }
 new MutationObserver(placeMenus).observe(right,{childList:true,subtree:true,attributes:true,attributeFilter:["hidden"]});
 new MutationObserver(renderButton).observe(root,{attributes:true,attributeFilter:["lang"]});
 window.addEventListener("resize",placeMenus,{passive:true});
 sync();placeMenus();
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})();
