/* Via Eolica: thematic views over the existing left-hand layer controls.
 * Keep every original section as a direct child; never recreate a control or
 * change any MapLibre source, layer, filter, opacity, or enabled state. */
(function(){
"use strict";
const GROUPS=[
 ["energy","Енергетика","Energy"],
 ["network","Инфраструктура","Infrastructure"],
 ["cadastre","Кадастър","Cadastre"],
 ["land","Земеползване","Land use"],
 ["nature","Природа","Nature"],
 ["water","Води","Water"],
 ["geology","Почви и геология","Soils & geology"],
 ["all","Всички","All layers"],
 ["other","Други","Other"]
];
const SECTIONS=Object.freeze({
 veWindExistingPanel:"energy",veWindInactivePanel:"energy",veWindProjectsPanel:"energy",
 gwaPanel:"energy",veFlhPanel:"energy",mosvPanel:"energy",
 veGridPanel:"network",veEsoPanel:"network",
 cadPanel:"cadastre",veRegionalCadastrePanel:"cadastre",
 vePhysicalPanel:"land",
 veNaturaPanel:"nature",veProtectedPanel:"nature",veChmPanel:"nature",
 veJicaPanel:"water",
 soilPanel:"geology",veGeologicalPanel:"geology"
});
const KEY="ve.thematicMenuTab.v1";
function groupFor(section){
 if(Object.prototype.hasOwnProperty.call(SECTIONS,section.id))return SECTIONS[section.id];
 if(section.matches(".phead,.pfoot,.ve-native-source,#veThemeTabs,#flsec,#veThemePanel,#veToolsMenu"))return null;
 if(section.querySelector('[data-i18n="secZones"],[data-i18n="secObs"],[data-i18n="secAir"],[data-i18n="secNotam"],[data-i18n="secNat"],[data-i18n="secFL"],[data-i18n="secTheme"],[data-i18n="secTools"],[data-i18n="hint"]'))return null;
 return section.matches(".psec,section")?"other":null;
}
function start(){
 const panel=document.getElementById("panel"),head=panel?.querySelector(":scope > .phead");
 if(!panel||!head){setTimeout(start,250);return;}
 if(document.getElementById("veThemeTabs"))return;
 const nav=document.createElement("nav");
 nav.id="veThemeTabs";nav.setAttribute("role","group");
 const buttons=new Map();
 let active="energy";
 try{const saved=localStorage.getItem(KEY);if(GROUPS.some(([id])=>id===saved))active=saved;}catch(_){}
 for(const [id,bg,en] of GROUPS){
   const b=document.createElement("button");b.type="button";b.dataset.veThemeTab=id;
   b.setAttribute("aria-pressed","false");
   b.addEventListener("click",()=>select(id));
   nav.append(b);buttons.set(id,b);
 }
 head.after(nav);
 function localize(){
   const english=(document.documentElement.lang||"").toLowerCase().startsWith("en");
   nav.setAttribute("aria-label",english?"Layer themes":"Тематични слоеве");
   for(const [id,bg,en] of GROUPS)buttons.get(id).textContent=english?en:bg;
 }
 function select(id,remember=true){
   if(!buttons.has(id)||buttons.get(id).hidden)return;
   active=id;panel.dataset.veThemeTab=active;
   for(const [key,b] of buttons)b.setAttribute("aria-pressed",String(key===active));
   sync();
   if(remember){
     try{localStorage.setItem(KEY,active);}catch(_){}
     panel.scrollTop=0;
   }
 }
 // Thematic groups are visibility masks on the controls only. CSS is used
 // rather than the hidden attribute so pre-existing visibility logic survives.
 function sync(){
   if(head.nextElementSibling!==nav)head.after(nav);
   let other=false;
   for(const section of panel.children){
     const key=groupFor(section);
     if(!key){
       if(section.hasAttribute("data-ve-tab-group"))section.removeAttribute("data-ve-tab-group");
       if(section.hasAttribute("data-ve-tab-hidden"))section.removeAttribute("data-ve-tab-hidden");
       continue;
     }
     if(section.dataset.veTabGroup!==key)section.dataset.veTabGroup=key;
     if(key==="other")other=true;
     const hide=active!=="all"&&key!==active;
     if(hide){if(section.dataset.veTabHidden!=="true")section.dataset.veTabHidden="true";}
     else if(section.hasAttribute("data-ve-tab-hidden"))section.removeAttribute("data-ve-tab-hidden");
   }
   buttons.get("other").hidden=!other;
   if(active==="other"&&!other){
     active="energy";panel.dataset.veThemeTab=active;
     for(const [key,b] of buttons)b.setAttribute("aria-pressed",String(key===active));
     sync();
   }
 }
 // Standard native button navigation remains available. Arrow keys move
 // between the visible buttons and activate the next theme.
 nav.addEventListener("keydown",event=>{
   if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(event.key))return;
   const visible=[...buttons.values()].filter(b=>!b.hidden);
   const i=visible.indexOf(document.activeElement);if(i<0)return;
   const delta=event.key==="ArrowLeft"?-1:event.key==="ArrowRight"?1:event.key==="ArrowUp"?-2:2;
   const j=event.key==="Home"?0:event.key==="End"?visible.length-1:(i+delta+visible.length)%visible.length;
   event.preventDefault();visible[j].focus();select(visible[j].dataset.veThemeTab);
 });
 localize();select(active,false);
 // Overlay panels can be created long after page load. Use only a direct
 // child observer so changes inside legends, sliders or map popups cannot
 // repeatedly rebuild the menu.
 let pending=false;
 new MutationObserver(()=>{
   if(pending)return;pending=true;
   queueMicrotask(()=>{pending=false;sync();});
 }).observe(panel,{childList:true});
 new MutationObserver(localize).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start);
else start();
})();
