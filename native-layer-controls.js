/* Native Via Eolica layer controls. Preserve original MapLibre engine handlers
   and stored states; re-present the existing native chips as independent layers. */
(function(){
"use strict";
const DEFINITIONS=[
 {id:"veGridPanel",chip:"cbObs",title:"ЕП И ЕР МРЕЖА",label:"Електропреносна и електроразпределителна мрежа",
  note:"Електропроводи, стълбове, мачти и други съоръжения. В 3D се показват и сградите."},
 {id:"veNaturaPanel",chip:"cbNat",title:"НАТУРА 2000",label:"Зони от Натура 2000",
  note:"Зони за птиците (SPA, A/C) и зони за местообитанията (SCI, B)."},
 {id:"veProtectedPanel",chip:"cbZzt",title:"ЗАЩИТЕНИ ТЕРИТОРИИ",label:"Защитени територии",
  note:"Самостоятелен слой със защитените територии от ИАОС / МОСВ."}
];
function section(def){
 const original=document.getElementById(def.chip);
 if(!original)return null;
 const root=document.createElement("section");root.className="psec ve-native-layer";root.id=def.id;
 const details=document.createElement("details");
 const summary=document.createElement("summary");summary.textContent=def.title;
 const label=document.createElement("label");label.className="ve-native-label";
 const box=document.createElement("input");box.type="checkbox";box.id=def.id+"Toggle";
 box.checked=original.classList.contains("on");
 const caption=document.createElement("span");caption.textContent=def.label;
 label.append(box,caption);
 const text=document.createElement("div");text.className="flnote";text.textContent=def.note;
 const message=document.getElementById(
   def.chip==="cbNat"?"wxnatmsg":def.chip==="cbZzt"?"wxzztmsg":"wxobsmsg"
 );
 details.append(summary,label,text);
 if(message)details.append(message);
 // Keep the real original chip, event handler and saved ST preference intact.
 box.addEventListener("change",()=>{
   const state=original.classList.contains("on");
   if(box.checked!==state)original.click();
   box.checked=original.classList.contains("on");
 });
 const observer=new MutationObserver(()=>{
   box.checked=original.classList.contains("on");
   root.classList.toggle("ve-layer-loading",original.classList.contains("loading"));
 });
 observer.observe(original,{attributes:true,attributeFilter:["class"]});
 if(def.chip==="cbNat"){
   // Upstream remains the data loader; SPA and habitats use independent filters.
   label.remove();text.remove();
   const selected={birds:box.checked,habitats:box.checked};
   const controls=document.createElement("div"), inputs={};
   [["birds","Зони за птиците (SPA, A/C)","#1565c0"],["habitats","Зони за местообитанията (SCI/SAC, B/C)","#2e7d32"]].forEach(([key,name,color])=>{
     const row=document.createElement("label");row.className="ve-native-label";
     const cb=document.createElement("input");cb.type="checkbox";cb.checked=selected[key];
     cb.id=key==="birds"?"veNatBirdsToggle":"veNatHabitatsToggle";
     const sw=document.createElement("span");sw.style.cssText="width:16px;height:12px;flex:none;border:1px solid "+color+";background:"+color+"55";
     const caption=document.createElement("span");caption.textContent=name;row.append(cb,sw,caption);controls.append(row);inputs[key]=cb;
   });
   details.replaceChildren(summary,controls);if(message)details.append(message);
   const getMap=()=>{try{return typeof map!=="undefined"&&map&&map.getLayer?map:window.map;}catch(_){return window.map;}};
   const filt=types=>["in",["get","t"],["literal",types]];
   const sync=()=>{
     const needed=selected.birds||selected.habitats, enabled=original.classList.contains("on");
     if(needed!==enabled)original.click();
     const m=getMap();if(!m||!m.getLayer)return;
     const allowed=selected.birds&&selected.habitats?["A","B","C"]:selected.birds?["A","C"]:selected.habitats?["B","C"]:[];
     const apply=(id,types)=>{if(m.getLayer(id))try{m.setFilter(id,filt(types));}catch(e){console.warn("Natura filter",id,e);}};
     apply("wxnat-fill",allowed);apply("wxnat-line",allowed);
     apply("wxnat-birdhatch",selected.birds?["A","C"]:[]);
     apply("wxnat-hatch",selected.habitats?(selected.birds?["B"]:["B","C"]):[]);
     const blue=selected.birds?["A","C"]:[];
     try{
       if(m.getLayer("wxnat-fill"))m.setPaintProperty("wxnat-fill","fill-color",["case",filt(blue),"#1976d2","#2e7d32"]);
       if(m.getLayer("wxnat-line"))m.setPaintProperty("wxnat-line","line-color",["case",filt(blue),"#0d47a1","#1b5e20"]);
     }catch(e){console.warn("Natura paint",e);}
   };
   for(const key of Object.keys(inputs))inputs[key].addEventListener("change",()=>{selected[key]=inputs[key].checked;sync();});
   new MutationObserver(()=>{root.classList.toggle("ve-layer-loading",original.classList.contains("loading"));}).observe(original,{attributes:true,attributeFilter:["class"]});
   const connect=()=>{
     const m=getMap();if(!m||!m.on){setTimeout(connect,300);return;}
     m.on("style.load",()=>setTimeout(sync,0));
     m.on("sourcedata",e=>{if(e.sourceId==="wxnat"&&e.isSourceLoaded)sync();});
     sync();
   };connect();
 }
 root.append(details);return root;
}
function init(){
 const panel=document.getElementById("panel");
 if(!panel||document.getElementById("veGridPanel"))return;
 const nativeGrid=panel.querySelector(':scope > .psec:has([data-i18n="secObs"])');
 const nativeNature=panel.querySelector(':scope > .psec:has([data-i18n="secNat"])');
 const theme=panel.querySelector(':scope > .psec:has([data-i18n="secTheme"])');
 if(!nativeGrid||!nativeNature||!theme){setTimeout(init,250);return;}
 const created=DEFINITIONS.map(section);
 if(created.some(x=>!x))return;
 theme.id="veThemePanel";
 // Move the existing Theme control, not a copy: original theme event handlers
 // remain attached, and the theme is always first under the panel header.
 const head=panel.querySelector(":scope > .phead");
 let cursor=head;
 for(const el of [theme,...created]){
   cursor.insertAdjacentElement("afterend",el);
   cursor=el;
 }
 nativeGrid.classList.add("ve-native-source");
 nativeNature.classList.add("ve-native-source");
 nativeGrid.setAttribute("aria-hidden","true");
 nativeNature.setAttribute("aria-hidden","true");
 // The disabled aviation sections are already hidden by the main site.
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);
else init();
})();