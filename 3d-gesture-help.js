/* Non-modal, lightweight 3D gesture guidance. Never changes the map camera,
 * gesture handlers, active layers, or the user's existing sidebar controls. */
(function(){
"use strict";
const DESKTOP_DELAY=12000,TOUCH_DELAY=15000;
function init(){
 const mode3d=document.getElementById("to3d"),mode2d=document.getElementById("to2d");
 if(!mode3d||!mode2d||!mode3d.parentElement){setTimeout(init,250);return;}
 if(document.getElementById("ve3dHelpButton"))return;
 // Also remove the legacy hint at runtime for old cached HTML.
 document.querySelectorAll('#panel .pln-hint[data-i18n="hint"]').forEach(el=>{
   const section=el.closest(".psec");
   if(section&&section.childElementCount===1)section.remove();else el.remove();
 });
 const node=(tag,id,cls)=>{const el=document.createElement(tag);if(id)el.id=id;if(cls)el.className=cls;return el;};
 const helpButton=node("button","ve3dHelpButton");
 helpButton.type="button";helpButton.textContent="?";helpButton.hidden=true;
 helpButton.setAttribute("aria-controls","ve3dGestureHelp");helpButton.setAttribute("aria-expanded","false");
 mode3d.insertAdjacentElement("afterend",helpButton);
 const box=node("aside","ve3dGestureHelp");box.hidden=true;
 box.setAttribute("role","region");box.setAttribute("aria-labelledby","ve3dHelpTitle");
 const header=node("header"),title=node("strong","ve3dHelpTitle"),close=node("button","ve3dHelpClose");
 close.type="button";close.textContent="×";header.append(title,close);box.append(header);
 const desktop=node("p","ve3dHelpDesktop");
 box.append(desktop);
 const touch=node("div","ve3dHelpTouch");
 const touchText=node("p","ve3dHelpTouchText");touch.append(touchText);
 const demos=node("div",null,"ve-3d-demos"),demoLabels={};
 function makeDemo(kind,arrow){
   const item=node("div",null,"ve-3d-demo-item");
   const figure=node("div",null,"ve-3d-demo ve-3d-"+kind);figure.setAttribute("aria-hidden","true");
   const symbol=node("span",null,"ve-3d-motion-arrow");symbol.textContent=arrow;
   const pair=node("span",null,"ve-3d-touch-pair");
   pair.append(node("i",null,"ve-3d-finger"),node("i",null,"ve-3d-finger"));
   figure.append(symbol,pair);
   const name=node("strong",null,"ve-3d-demo-label"),caption=node("span",null,"ve-3d-demo-caption");
   item.append(figure,name,caption);demos.append(item);demoLabels[kind]={name,caption};
 }
 makeDemo("rotate","↻");makeDemo("tilt","↕");
 touch.append(demos);box.append(touch);document.body.append(box);
 const coarse=window.matchMedia("(pointer: coarse)");
 const noHover=window.matchMedia("(hover: none)");
 const isTouch=()=>coarse.matches||(navigator.maxTouchPoints>0&&noHover.matches);
 let previousMode=null,timer=null,auto=false;
 function localize(){
   const en=(document.documentElement.lang||"").toLowerCase().startsWith("en");
   const heading=en?"3D navigation":"Управление в 3D";
   title.textContent=heading;
   helpButton.title=heading;helpButton.setAttribute("aria-label",heading);
   close.setAttribute("aria-label",en?"Close 3D help":"Затвори помощта за 3D");
   desktop.textContent=en?"Hold the right mouse button and drag sideways to rotate, or up/down to tilt the map.":"Задръж десния бутон на мишката и плъзгай наляво/надясно за въртене или нагоре/надолу за наклон.";
   touchText.textContent=en?"Touch the map with two fingers.":"Докосни картата с два пръста.";
   demoLabels.rotate.name.textContent=en?"Rotate":"Въртене";
   demoLabels.rotate.caption.textContent=en?"Twist both fingers":"Завърти двата пръста";
   demoLabels.tilt.name.textContent=en?"Tilt":"Наклон";
   demoLabels.tilt.caption.textContent=en?"Slide together up/down":"Плъзни ги заедно нагоре/надолу";
 }
 function device(){
   box.dataset.input=isTouch()?"touch":"mouse";
 }
 function stopTimer(){if(timer!==null){clearTimeout(timer);timer=null;}}
 function dismiss(restore=false){
   stopTimer();auto=false;
   const wasFocused=box.contains(document.activeElement);
   box.hidden=true;helpButton.setAttribute("aria-expanded","false");
   if(restore&&wasFocused&&!helpButton.hidden)helpButton.focus();
 }
 function schedule(){
   stopTimer();
   if(auto&&!box.hidden&&!box.matches(":hover")&&!box.contains(document.activeElement))
     timer=setTimeout(()=>dismiss(),isTouch()?TOUCH_DELAY:DESKTOP_DELAY);
 }
 function show(automatic=false){
   if(window.wxMode!=="3d")return;
   device();stopTimer();auto=automatic;
   box.hidden=false;helpButton.setAttribute("aria-expanded","true");
   schedule();
 }
 function sync(){
   const mode=window.wxMode;
   if(mode!=="2d"&&mode!=="3d")return; // ignore initial, not-yet-loaded style
   const changed=mode!==previousMode;previousMode=mode;
   helpButton.hidden=mode!=="3d";
   if(mode==="2d"){dismiss();return;}
   if(changed)show(true);
 }
 helpButton.addEventListener("click",()=>box.hidden?show(false):dismiss(true));
 close.addEventListener("click",()=>dismiss(true));
 box.addEventListener("pointerenter",stopTimer);box.addEventListener("pointerleave",schedule);
 box.addEventListener("focusin",stopTimer);box.addEventListener("focusout",()=>queueMicrotask(schedule));
 document.addEventListener("keydown",ev=>{if(ev.key==="Escape"&&!box.hidden)dismiss(true);});
 for(const query of [coarse,noHover])query.addEventListener?.("change",()=>{device();if(auto)schedule();});
 new MutationObserver(localize).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
 // wxSetMode updates the original 2D/3D class and wxMode synchronously.
 const observer=new MutationObserver(sync);
 for(const button of [mode2d,mode3d])observer.observe(button,{attributes:true,attributeFilter:["class"]});
 try{const mapRef=window.map||(typeof map!=="undefined"?map:null);mapRef?.on?.("load",()=>queueMicrotask(sync));}catch(_){}
 localize();device();sync();
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
