/* Permanent thematic layer panels. Preserve original event handlers,
   slider, legend and subclass filters; only remove outer collapsing UI. */
(function(){
"use strict";
const ids=["veGridPanel","veNaturaPanel","veProtectedPanel","gwaPanel",
 "cadPanel","mosvPanel","veJicaPanel","vePhysicalPanel","soilPanel"];
const multi=new Set(["veJicaPanel"]);
function addBulkControls(scope){
 const targets=[...scope.querySelectorAll('input[type="checkbox"][data-jica],input[type="checkbox"][data-usagebul]')];
 if(targets.length<2||scope.querySelector(":scope > .ve-bulk-actions"))return;
 const actions=document.createElement("div");actions.className="ve-bulk-actions";
 const all=document.createElement("button"),none=document.createElement("button");
 all.type=none.type="button";all.textContent="Всички";none.textContent="Нито един";
 for(const [button,enabled] of [[all,true],[none,false]]){
   button.addEventListener("click",e=>{
     e.preventDefault();e.stopPropagation();
     targets.forEach(input=>{if(input.checked!==enabled)input.click();});
   });
 }
 actions.append(all,none);scope.insertBefore(actions,scope.firstChild);
}
function flattenNested(root){
 root.querySelectorAll("details").forEach(d=>{
   if(d.dataset.veFlat==="1")return;
   d.open=true;d.dataset.veFlat="1";d.classList.add("ve-flat-details");
   const summary=d.querySelector(":scope > summary");
   if(summary){
     const title=document.createElement("div");
     title.className="ve-flat-subheading";
     title.textContent=summary.textContent;
     summary.replaceWith(title);
   }
   if(d.querySelectorAll('input[type="checkbox"][data-jica],input[type="checkbox"][data-usagebul]').length>1){
     const children=[...d.children].filter(x=>x.matches('label'));
     const group=document.createElement("div");group.className="ve-flat-options";
     children.forEach(x=>group.append(x));
     d.append(group);
     addBulkControls(group);
   }
   // A <details> without <summary> generates a browser-native "Подробности"
   // disclosure. Replace the wrapper with a regular div, retaining children.
   const plain=document.createElement("div");
   plain.className="ve-flat-details";
   while(d.firstChild)plain.append(d.firstChild);
   d.replaceWith(plain);
 });
}

function construct(root){
 if(root.dataset.veFlatPanel==="1")return;
 const details=root.querySelector(":scope > details");
 if(!details)return;
 root.dataset.veFlatPanel="1";
 const summary=details.querySelector(":scope > summary");
 const title=summary?.textContent?.trim()||root.id;
 const header=document.createElement("label");
 header.className="ve-flat-layer-head";
 const cb=document.createElement("input");cb.type="checkbox";
 cb.className="ve-flat-main-check";cb.setAttribute("aria-label",title);
 const name=document.createElement("span");name.className="ve-flat-title";name.textContent=title;
 header.append(cb,name);
 const master=multi.has(root.id);
 const nature=root.id==="veNaturaPanel";
 const getItems=()=>{
   if(nature)return [...root.querySelectorAll("#veNatBirdsToggle,#veNatHabitatsToggle")];
   if(master)return [...root.querySelectorAll('input[type="checkbox"][data-jica]')];
   return [];
 };
 const primary=!master&&!nature?details.querySelector('input[type="checkbox"]'):null;
 const choice=root.id==="gwaPanel"?details.querySelector("#gwaChoice"):null;
 let savedChoice="wind-speed";
 if(primary){
   // Hide only the duplicate label of the primary checkbox. Other elements
   // (sliders, legends, filtering options) remain visible.
   const primaryLabel=primary.closest("label");
   if(primaryLabel&&details.contains(primaryLabel))primaryLabel.classList.add("ve-flat-duplicate");
 }
 function refresh(){
   if(primary){cb.checked=primary.checked;cb.disabled=primary.disabled;}
   else if(choice)cb.checked=Boolean(choice.value);
   else {
     const items=getItems();cb.checked=items.length>0&&items.every(x=>x.checked);
     cb.indeterminate=items.some(x=>x.checked)&&!cb.checked;
   }
 }
 cb.addEventListener("change",()=>{
   if(primary){
     if(primary.checked!==cb.checked)primary.click();
   }else if(choice){
     if(!cb.checked){if(choice.value)savedChoice=choice.value;choice.value="";}
     else choice.value=savedChoice||"wind-speed";
     choice.dispatchEvent(new Event("change",{bubbles:true}));
   }else{
     getItems().forEach(x=>{if(x.checked!==cb.checked)x.click();});
   }
   refresh();
 });
 root.addEventListener("change",e=>{if(e.target!==cb)queueMicrotask(refresh);});
 if(summary)summary.remove();
 details.before(header);
 details.open=true;
 details.classList.add("ve-flat-root");
 // The root <details> would render an automatic disclosure after removing its
 // summary. Swap only the wrapper; all original controls keep their listeners.
 const body=document.createElement("div");
 body.className="ve-flat-root";
 while(details.firstChild)body.append(details.firstChild);
 details.replaceWith(body);
 // Keep all original inputs in place to preserve upstream event listeners.
 flattenNested(body);
 if(root.id==="veNaturaPanel"){
   const controls=body.querySelector(".ve-natura-controls")||body;
   const inputs=[...controls.querySelectorAll("#veNatBirdsToggle,#veNatHabitatsToggle")];
   if(inputs.length>1&&!body.querySelector(".ve-bulk-natura")){
     const bulk=document.createElement("div");bulk.className="ve-bulk-actions ve-bulk-natura";
     for(const [caption,checked] of [["Всички",true],["Нито един",false]]){
       const b=document.createElement("button");b.type="button";b.textContent=caption;
       b.onclick=()=>inputs.forEach(x=>{if(x.checked!==checked)x.click();});bulk.append(b);
     }
     body.append(bulk);
   }
 }
 refresh();
}
function process(){
 const panel=document.getElementById("panel");if(!panel)return;
 for(const id of ids){const root=panel.querySelector("#"+id);if(root)construct(root);}
}
function init(){
 const panel=document.getElementById("panel");if(!panel){setTimeout(init,250);return;}
 process();
 const observer=new MutationObserver(()=>{
   process();
   panel.querySelectorAll(".ve-flat-root").forEach(flattenNested);
 });
 observer.observe(panel,{childList:true,subtree:true});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);
else init();
})();
