/* Via Eolica: full-width thematic accordion over the existing layer controls.
 * All controls stay direct children of #panel and retain their original
 * nodes, listeners, enabled layers, filters, and opacity. */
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
 ["other","Други","Other"]
];
const SECTIONS=Object.freeze({
 veWindExistingPanel:"energy",veWindInactivePanel:"energy",veWindProjectsPanel:"energy",veRegistryDatabasePanel:"energy",
 gwaPanel:"energy",veFlhPanel:"energy",mosvPanel:"energy",
 veGridPanel:"network",veEsoPanel:"network",
 cadPanel:"cadastre",veRegionalCadastrePanel:"cadastre",veWindParcelsPanel:"cadastre",
 vePhysicalPanel:"land",
 veNaturaPanel:"nature",veProtectedPanel:"nature",veChmPanel:"nature",
 veJicaPanel:"water",soilPanel:"geology",veGeologicalPanel:"geology"
});
const KEY="ve.thematicMenuAccordion.v2";
const sectionRank=new Map(Object.keys(SECTIONS).map((id,i)=>[id,i]));
function groupFor(section){
 if(Object.prototype.hasOwnProperty.call(SECTIONS,section.id))return SECTIONS[section.id];
 if(section.matches(".phead,.pfoot,.ve-native-source,.ve-theme-heading,.ve-theme-toggle,#flsec,#veThemePanel,#veToolsMenu"))return null;
 if(section.querySelector('[data-i18n="secZones"],[data-i18n="secObs"],[data-i18n="secAir"],[data-i18n="secNotam"],[data-i18n="secNat"],[data-i18n="secFL"],[data-i18n="secTheme"],[data-i18n="secTools"],[data-i18n="hint"]'))return null;
 return section.matches(".psec,section")?"other":null;
}
function start(){
 const panel=document.getElementById("panel"),head=panel?.querySelector(":scope > .phead");
 if(!panel||!head){setTimeout(start,250);return;}
 if(panel.dataset.veMenuAccordion==="1")return;
 // Tell the older layer-ordering module to continue map ordering but no
 // longer reorder the menu itself. Keep every layer control as a sibling.
 panel.dataset.veMenuAccordion="1";
 const buttons=new Map(),expanded=new Set();
 const heading=document.createElement("h2");heading.id="veThematicLayersHeading";heading.className="ve-theme-heading";
 let currentGroups=[];
 try{const saved=JSON.parse(localStorage.getItem(KEY)||"[]");if(Array.isArray(saved))for(const id of saved)if(GROUPS.some(g=>g[0]===id))expanded.add(id);}catch(_){}
 const all=["all","Всички","All layers"];
 for(const [id,bg,en] of [all,...GROUPS]){
   const b=document.createElement("button"),label=document.createElement("span");
   b.type="button";b.id="veThemeAccordion-"+id;b.className="ve-theme-toggle";b.dataset.veThemeTab=id;
   b.setAttribute("aria-expanded","false");b.append(label);
   b.addEventListener("click",()=>{
     if(id==="all"){
       const collapse=currentGroups.length>0&&currentGroups.every(g=>expanded.has(g));
       if(collapse)expanded.clear();else for(const g of currentGroups)expanded.add(g);
     }else if(expanded.has(id))expanded.delete(id);else expanded.add(id);
     sync();
     try{localStorage.setItem(KEY,JSON.stringify([...expanded]));}catch(_){}
   });
   buttons.set(id,b);
 }
 function localize(){
   const english=(document.documentElement.lang||"").toLowerCase().startsWith("en");
   const title=english?"Thematic layers":"Тематични слоеве";if(heading.textContent!==title)heading.textContent=title;
   for(const [id,bg,en] of [all,...GROUPS]){
     const label=buttons.get(id).firstElementChild,caption=english?en:bg;
     if(label.textContent!==caption)label.textContent=caption;
   }
 }
 function updateButton(b,open,ids){
   const state=String(open);if(b.getAttribute("aria-expanded")!==state)b.setAttribute("aria-expanded",state);
   const controls=ids.filter(Boolean).join(" ");
   if(controls){if(b.getAttribute("aria-controls")!==controls)b.setAttribute("aria-controls",controls);}
   else b.removeAttribute("aria-controls");
 }
 function sync(){
   const groups=new Map(GROUPS.map(([id])=>[id,[]]));
   for(const section of [...panel.children]){
     const key=groupFor(section);
     if(!key){
       section.removeAttribute("data-ve-tab-group");section.removeAttribute("data-ve-tab-hidden");continue;
     }
     if(section.dataset.veTabGroup!==key)section.dataset.veTabGroup=key;
     groups.get(key).push(section);
   }
   for(const members of groups.values())members.sort((a,b)=>(sectionRank.get(a.id)??1000)-(sectionRank.get(b.id)??1000));
   // Render headers and their actual sections in the same DOM order as the
   // visual menu. No clones, hidden duplicates, or CSS-only visual reordering.
   // Late-loaded overlays are attached to their own theme on the next microtask.
   currentGroups=GROUPS.map(g=>g[0]).filter(id=>id!=="other"||groups.get(id).length>0);
   const allButton=buttons.get("all"),allOpen=currentGroups.length>0&&currentGroups.every(g=>expanded.has(g));
   updateButton(allButton,allOpen,currentGroups.flatMap(id=>groups.get(id).map(s=>s.id)));
   let cursor=head;
   function place(el){if(cursor.nextElementSibling!==el)panel.insertBefore(el,cursor.nextElementSibling);cursor=el;}
   place(heading);place(allButton);
   for(const [id] of GROUPS){
     const b=buttons.get(id),members=groups.get(id);
     if(id==="other"&&!members.length){if(b.parentNode===panel)b.remove();continue;}
     const open=expanded.has(id);updateButton(b,open,members.map(s=>s.id));
     place(b);
     for(const section of members){
       if(open)section.removeAttribute("data-ve-tab-hidden");
       else if(section.dataset.veTabHidden!=="true")section.dataset.veTabHidden="true";
       place(section);
     }
   }
 }
 // Buttons retain native Tab and Space/Enter behavior. Arrows focus adjacent
 // thematic headers without opening or closing another theme.
 panel.addEventListener("keydown",event=>{
   if(!["ArrowUp","ArrowDown","Home","End"].includes(event.key))return;
   const focused=document.activeElement;if(!focused?.matches(".ve-theme-toggle"))return;
   const visible=[...buttons.values()].filter(b=>b.parentNode===panel),i=visible.indexOf(focused);
   if(i<0)return;
   const j=event.key==="Home"?0:event.key==="End"?visible.length-1:(i+(event.key==="ArrowUp"?-1:1)+visible.length)%visible.length;
   event.preventDefault();visible[j].focus();
 });
 localize();sync();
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


