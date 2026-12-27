/* Temporary map legend: only a single enabled legend-bearing logical layer.
 * Reuses the actual menu swatches/labels. No duplicate data sources or filters. */
(function(root){
"use strict";
const HIDE_MS=4000;
const byId=id=>document.getElementById(id);
const $$=(parent,selector)=>parent?[...parent.querySelectorAll(selector)]:[];
const checked=id=>!!byId(id)?.checked;
const caption=el=>((root.veI18n?.sourceText(el)??el?.textContent??"").trim());
const tr=text=>root.veI18n?.translate(text)??text;
function titleFor(section,fallback){
 return caption(section?.querySelector(":scope > details > summary,:scope > .ve-flat-layer-head .ve-flat-title,:scope > .ve-eso-title"))||fallback;
}
function symbol(el){
 const cs=getComputedStyle(el),bg=el.style.background||el.style.backgroundColor||cs.background;
 const border=el.style.border||((cs.borderTopStyle!=="none"&&parseFloat(cs.borderTopWidth)>0)?cs.borderTop:"");
 return {background:bg,border,borderRadius:el.style.borderRadius||cs.borderRadius,width:Math.min(36,Math.max(12,parseFloat(cs.width)||17)),height:Math.min(18,Math.max(4,parseFloat(cs.height)||12))};
}
function simpleEntry(row,selector="span[style*='background'],i[style*='background']"){
 const sw=row?.querySelector(selector),label=caption(row);
 return sw&&label?{label,...symbol(sw)}:null;
}
function entries(container,selector="span[style*='background'],i[style*='background']"){
 if(!container)return [];
 const result=[];
 for(const sw of $$(container,selector)){
   const row=sw.parentElement,cb=row?.querySelector('input[type="checkbox"]');
   if(cb&&!cb.checked)continue;
   const label=caption(row);if(label)result.push({label,...symbol(sw)});
 }
 return result;
}
function collect(m){
 const list=[],add=(id,title,items)=>list.push({id,title,entries:items.filter(Boolean)});
 const region=root.veCadastreMapLegend?.();if(region)list.push(region);
 const phys=byId("vePhysicalPanel");
 if(checked("vePhysicalEnabled"))add("physical",titleFor(phys,"Физически блокове"),$$(phys,"input[data-usagebul]:checked").map(cb=>simpleEntry(cb.closest("label"))));
 for(const [id,title] of [["veNatBirdsToggle","Зони за птиците (SPA, A/C)"],["veNatHabitatsToggle","Зони за местообитанията (SCI/SAC, B/C)"]]){
   const cb=byId(id);if(cb?.checked)add(id,title,[simpleEntry(cb.closest("label"))]);
 }
 const soil=byId("soilPanel"),soilCheck=soil?.querySelector('input[type="checkbox"]:not(.ve-flat-main-check)');
 if(soilCheck?.checked)add("soil",titleFor(soil,"Почвена карта"),entries(soil.querySelector(".soilLegend")));
 const mosv=byId("mosvPanel"),mosvCheck=mosv?.querySelector('input[type="checkbox"]:not(.ve-flat-main-check)');
 if(mosvCheck?.checked)add("mosv",titleFor(mosv,"Приоритетни зони за вятърна енергия"),entries(mosv));
 const gwa=byId("gwaChoice");
 if(gwa?.value){
   const label=caption(gwa.selectedOptions[0]),bar=byId("gwaPanel")?.querySelector('[style*="linear-gradient"]'),ticks=caption(byId("gwaLegend"));
   add("gwa",label,bar&&ticks?[{label:ticks,...symbol(bar),gradient:true}]:[]);
 }
 const flh=byId("veFlhPanel");
 for(const cb of $$(flh,'input[type="checkbox"]:checked'))add("flh-"+cb.value,caption(cb.closest("label"))||"FLH",entries(flh));
 if(checked("veChmToggle"))add("chm",titleFor(byId("veChmPanel"),"Височина на растителността"),entries(byId("veChmLegend")));
 const projects=byId("veWindProjectsPanel"),projectChecks=$$(projects,"input[data-project]:checked");
 if(projectChecks.length)add("wind-projects",titleFor(projects,"Проектни вятърни паркове"),projectChecks.map(cb=>simpleEntry(cb.parentElement)));
 const jica=byId("veJicaPanel");
 for(const cb of $$(jica,"input[data-jica]:checked")){
   const e=simpleEntry(cb.closest("label"));add("jica-"+cb.dataset.jica,"JICA · "+caption(cb.closest("label")),[e]);
 }
 const geology=byId("veGeologicalPanel");
 for(const cb of $$(geology,'input[type="checkbox"]:checked')){
   const row=cb.closest("label")?.parentElement;
   add("geology-"+caption(cb.closest("label")),caption(cb.closest("label")),entries(row));
 }
 const eso=byId("veEsoPanel");
 for(const cb of $$(eso,"input[data-eso-source]:checked")){
   const section=cb.closest(".ve-eso-source"),items=[];
   for(const row of $$(section,".ve-eso-row")){
     const toggle=row.querySelector('input[type="checkbox"]');if(toggle&&!toggle.checked)continue;
     if(row.closest(".ve-eso-line-colors")&&!section.querySelector('[data-eso-option="capacity-lines"]')?.checked)continue;
     const label=caption(row.querySelector(".ve-eso-label")),icons=$$(row,"img.ve-eso-marker").map(img=>img.src).filter(src=>src.startsWith("data:image/"));
     const marker=row.querySelector(".ve-eso-swatch,.ve-eso-rehab-symbol,.ve-eso-build-symbol");
     if(label&&(icons.length||marker))items.push({label,...(icons.length?{icons}:symbol(marker))});
   }
   add("eso-"+cb.dataset.esoSource,caption(cb.closest("label")),items);
 }
 const viewshed=byId("veViewshedPanel");
 if(m?.getLayer("ve-viewshed-raster")&&m.getLayoutProperty("ve-viewshed-raster","visibility")!=="none"){
   const items=$$(viewshed,".ve-vs-legend-row").map(row=>{const sw=row.querySelector("span");return {label:caption(row),...(sw?symbol(sw):{})};});
   add("viewshed","Видимост",items);
 }
 // Keep one logical layer per id, regardless of vector tiles or number
 // of enabled classes. Multiple independent datasets suppress the popup.
 return [...new Map(list.map(x=>[x.id,x])).values()];
}
function init(){
 const m=(()=>{try{return typeof map!=="undefined"&&map?.on?map:root.map;}catch{return root.map;}})(),panel=byId("panel");
 if(!m||!panel){setTimeout(init,250);return;}
 if(byId("veMapLegend"))return;
 const box=document.createElement("aside");box.id="veMapLegend";box.hidden=true;box.setAttribute("aria-label","Легенда");
 const title=document.createElement("strong"),body=document.createElement("div");body.className="ve-map-legend-body";box.append(title,body);document.body.append(box);
 let timer=null,frame=null,signature="",moving=false,showRequested=false;
 function hide(){clearTimeout(timer);timer=null;box.hidden=true;}
 function render(item){
   title.textContent=tr(item.title);body.replaceChildren();
   for(const e of item.entries){
     const row=document.createElement("div");row.className="ve-map-legend-row"+(e.gradient?" ve-map-legend-gradient":"");
     const sw=document.createElement("span");sw.className="ve-map-legend-symbol";sw.setAttribute("aria-hidden","true");
     if(e.icons?.length){sw.classList.add("ve-map-legend-icons");for(const src of e.icons){const img=document.createElement("img");img.src=src;img.alt="";sw.append(img);}}
     else{if(e.background)sw.style.background=e.background;if(e.border)sw.style.border=e.border;if(e.borderRadius)sw.style.borderRadius=e.borderRadius;if(!e.gradient&&e.width){sw.style.width=e.width+"px";sw.style.flexBasis=e.width+"px";}if(!e.gradient&&e.height)sw.style.height=e.height+"px";}
     const label=document.createElement("span");label.textContent=tr(e.label);row.append(sw,label);body.append(row);
   }
   box.setAttribute("aria-label",tr("Легенда"));
 }
 function update(force=false){
   const items=collect(m),item=items.length===1?items[0]:null;
   const next=JSON.stringify(item);
   const changed=next!==signature;signature=next;
   if(!item||!item.entries.length){hide();return;}
   if(changed)render(item);
   if(!force&&!changed)return;
   // Do not cover the open layer drawer, particularly on narrow screens.
   if(byId("leftui")?.classList.contains("panelopen")){hide();return;}
   box.hidden=false;clearTimeout(timer);if(!moving)timer=setTimeout(hide,HIDE_MS);
 }
 function schedule(force){
   showRequested=showRequested||force;
   if(frame!==null)return;
   frame=setTimeout(()=>{frame=null;const show=showRequested;showRequested=false;update(show);},100);
 }
 root.veRefreshMapLegend=()=>schedule(true);
 m.on("movestart",()=>{moving=true;schedule(true);});
 m.on("moveend",()=>{moving=false;schedule(true);});
 m.on("style.load",()=>schedule(false));
 m.on("idle",()=>schedule(false));
 document.addEventListener("change",e=>{if(panel.contains(e.target)||e.target?.closest("#veViewshedPanel"))schedule(true);});
 document.addEventListener("input",e=>{if(panel.contains(e.target)||e.target?.closest("#veViewshedPanel"))schedule(false);});
 panel.addEventListener("click",()=>schedule(false));
 new MutationObserver(()=>schedule(false)).observe(panel,{childList:true,subtree:true,attributes:true,attributeFilter:["hidden"]});
 new MutationObserver(()=>{signature="";schedule(false);}).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
 const left=byId("leftui");if(left)new MutationObserver(()=>{if(left.classList.contains("panelopen"))hide();else schedule(true);}).observe(left,{attributes:true,attributeFilter:["class"]});
 root.addEventListener("ve-viewshed-result",()=>schedule(true));
 schedule(true);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
})(window);
