/* Via Eolica — МЗХ 2025 physical blocks.
   Layer controls live in the LEFT panel beside JICA; every USAGEBUL category
   has an independent filter. Original PMTiles stay unchanged. */
(function(){
"use strict";
const ARCHIVE_URL=new window.URL("data/physical_blocks_2025.pmtiles",document.baseURI).href;
const SID="ve-physical-2025",FILL=SID+"-fill",LINE=SID+"-line";
const EXPECTED_SIZE=637656916;
const USAGE_PALETTE=[["Земеделски земи",[["Обработваеми земи","#E5C65B"],["Оранжерийни площи","#B3CB69"],["Оризища","#78C2C5"],["Лозови насаждения","#9A80BC"],["Овощни насаждения","#E5A964"],["Други трайни насаждения","#D4B77F"],["Пасища, мери и ливади","#B6D87D"],["Cмесено земеползване","#CDBF87"],["Дворни места","#D9AC8D"]]],["Гори и природни територии",[["Горски територии","#32784D"],["Храсти и затревени територии","#8BB56D"],["Дерета, оврази и промойни","#A38E7C"],["Области с бедна растителност","#D5C6A0"],["Голи и ерозирали терени","#BC9A7E"]]],["Води и водни съоръжения",[["Водни площи и влажни зони","#429DCB"],["Реки и речни корита","#1F78B4"],["Воднотехнически съоръжения","#4EB7C9"]]],["Селища и инфраструктура",[["Застроени площи","#CA7772"],["Транспортна инфраструктура","#7D8695"],["Полски пътища, прокари и просеки","#C2AE93"],["Енергийна и комуникационна инфраструктура","#9F7FA9"],["Зони за спорт и отдих","#7EBB83"],["Гробищни паркове","#8F899E"],["Археологически обекти, паметници, могили","#95735A"]]],["Други и нарушени терени",[["Нарушени терени","#BF6958"],["Площ с друго /неземеделско/ предназначение","#B7B0A5"]]]];
const CATEGORIES=USAGE_PALETTE.flatMap(group=>group[1]);
const COLOR_EXPR=["match",["get","USAGEBUL"],...CATEGORIES.flat(),"#8F9397"];
const ALL_VALUES=new Set(CATEGORIES.map(item=>item[0]));
function getMap(){
 try{if(typeof map!=="undefined"&&map&&map.addSource)return map;}catch(_){}
 return window.map&&window.map.addSource?window.map:null;
}
function start(){
 const m=getMap(), panel=document.getElementById("panel")||document.getElementById("jicaPanelHost");
 if(!m||!panel){setTimeout(start,400);return;}
 if(document.getElementById("vePhysicalPanel"))return;
 const section=document.createElement("section");section.id="vePhysicalPanel";
 section.style.cssText="font:13px system-ui,sans-serif;line-height:1.45;max-height:48vh;overflow-y:auto;margin:8px 0;padding:9px;border:1px solid #8fc0a0;border-radius:8px;background:rgba(255,255,255,.94);color:#163d28";
 const detail=document.createElement("details");detail.open=false;
 const summary=document.createElement("summary");summary.textContent="МЗХ · Физически блокове (2025)";
 summary.style.cssText="font-weight:700;cursor:pointer";
 const label=document.createElement("label");label.style.cssText="display:flex;align-items:center;gap:8px;padding:8px 0;cursor:pointer";
 const checkbox=document.createElement("input");checkbox.type="checkbox";checkbox.id="vePhysicalEnabled";
 const name=document.createElement("span");name.textContent="Покажи физическите блокове";
 label.append(checkbox,name);
 const small=document.createElement("div");small.textContent="Оцветяване и филтриране по USAGEBUL · 26 класа. Изборът на класове се запазва при скриване на слоя.";
 small.style.cssText="font-size:11px;color:#526960;margin-bottom:6px";
 const status=document.createElement("div");status.setAttribute("role","status");status.style.cssText="font-size:11px;color:#375a48;margin:6px 0";
 const zoomBtn=document.createElement("button");zoomBtn.type="button";zoomBtn.textContent="Приближи до блоковете";
 zoomBtn.style.cssText="font-size:12px;padding:4px 8px;cursor:pointer;max-width:100%";
 zoomBtn.addEventListener("click",()=>m.easeTo({center:[25.2,42.6],zoom:8}));
 const opacityBox=document.createElement("label");
 opacityBox.style.cssText="display:flex;align-items:center;gap:7px;margin:6px 0;font-size:12px";
 const opacityText=document.createElement("span");opacityText.textContent="Плътност";
 const opacity=document.createElement("input");opacity.type="range";opacity.min="0";opacity.max="100";opacity.value="65";opacity.style.width="115px";
 const opacityValue=document.createElement("span");opacityValue.textContent="65%";
 opacityBox.append(opacityText,opacity,opacityValue);
 opacity.addEventListener("input",()=>{
   opacityValue.textContent=opacity.value+"%";
   if(m.getLayer(FILL))m.setPaintProperty(FILL,"fill-opacity",Number(opacity.value)/100);
 });

 const filterHeading=document.createElement("div");
 filterHeading.style.cssText="display:flex;justify-content:space-between;align-items:center;gap:5px;margin:8px 0 3px";
 const heading=document.createElement("strong");heading.textContent="Класове USAGEBUL";
 const count=document.createElement("span");count.id="veUsageCount";count.style.cssText="font-size:11px;color:#536558";
 filterHeading.append(heading,count);
 const actions=document.createElement("div");actions.style.cssText="display:flex;gap:7px;margin-bottom:6px";
 const allBtn=document.createElement("button");allBtn.type="button";allBtn.textContent="Всички";
 const noneBtn=document.createElement("button");noneBtn.type="button";noneBtn.textContent="Нито един";
 for(const b of [allBtn,noneBtn])b.style.cssText="font:12px system-ui,sans-serif;cursor:pointer;padding:3px 8px";
 actions.append(allBtn,noneBtn);

 const groupArea=document.createElement("div");groupArea.id="veUsageGroups";
 groupArea.style.cssText="font-size:12px";
 const classInputs=new Map();
 for(const [sectionName,items] of USAGE_PALETTE){
   const group=document.createElement("details");group.style.cssText="margin:5px 0";
   const head=document.createElement("summary");head.textContent=sectionName;head.style.cssText="font-weight:600;cursor:pointer;margin:4px 0";
   group.append(head);
   for(const [title,color] of items){
     const row=document.createElement("label");row.style.cssText="display:flex;align-items:flex-start;gap:6px;padding:3px 0;cursor:pointer";
     const input=document.createElement("input");input.type="checkbox";input.checked=true;
     input.dataset.usagebul=title;input.style.cssText="margin:1px 2px 0 0;flex:none";
     const swatch=document.createElement("span");swatch.style.cssText="flex:none;width:13px;height:13px;border:1px solid #6f7a7944;border-radius:2px;background:"+color;
     const caption=document.createElement("span");caption.textContent=title;
     row.append(input,swatch,caption);group.append(row);classInputs.set(title,input);
   }
   groupArea.append(group);
 }
 const sectionText=document.createElement("div");sectionText.style.cssText="font-size:11px;color:#526960;margin:5px 0";
 sectionText.textContent="Отметни само класовете, които искаш да виждаш. Цветовете съответстват на оригиналните категории USAGEBUL.";
 detail.append(summary,label,small,opacityBox,filterHeading,actions,groupArea,sectionText,status,zoomBtn);
 section.append(detail);
 // Left-side layers control, aligned with the existing JICA section.
 const jica=panel.querySelector("#veJicaPanel");
 if(jica)jica.insertAdjacentElement("afterend",section);
 else panel.append(section);

 let protocol=null,loading=false,errorBound=false,clickBound=false,archive=null,failed=false, generation=0;
 const notice=document.createElement("div");
 notice.setAttribute("role","status");notice.setAttribute("aria-live","polite");
 notice.style.cssText="position:fixed;top:76px;left:50%;transform:translateX(-50%);z-index:9999;max-width:85vw;padding:9px 13px;border-radius:8px;background:#fff;color:#163d28;box-shadow:0 2px 12px #0004;font:13px system-ui;display:none";
 const message=document.createElement("span"), retry=document.createElement("button");
 retry.type="button";retry.textContent="Опитай отново";retry.style.cssText="margin-left:8px;display:none";
 notice.append(message,retry);document.body.append(notice);
 function showStatus(text,visible=false,error=false){
   status.textContent=text;message.textContent=text;notice.style.display=visible?"block":"none";retry.style.display=error?"inline-block":"none";
 }
 function refreshStatus(){
   if(!checkbox.checked){showStatus("");return;}
   if(failed)return;
   if(!chosenValues().length){showStatus("Няма избрани класове.");return;}
   if(loading||!m.getSource(SID)){showStatus("◌ Зареждане на физическите блокове…",true);return;}
   if(m.getZoom()<5){showStatus("Приближете картата за физическите блокове.",true);return;}
   if(!m.isSourceLoaded(SID)){showStatus("◌ Зареждане на физическите блокове…",true);return;}
   showStatus("Активен · "+chosenValues().length+" класа.");
 }
 function fail(e){failed=true;showStatus("Неуспешно зареждане на физическите блокове.",true,true);console.error(e);}
 retry.addEventListener("click",()=>{if(loading)return;failed=false;archive=null;for(const id of [LINE,FILL])if(m.getLayer(id))m.removeLayer(id);if(m.getSource(SID))m.removeSource(SID);toggle();});
 m.on("sourcedata",e=>{if(e.sourceId===SID)refreshStatus();});
 m.on("idle",refreshStatus);m.on("zoomend",refreshStatus);
 function chosenValues(){return [...classInputs].filter(([,input])=>input.checked).map(([v])=>v);}
 function updateCount(){
   const selected=chosenValues().length;
   count.textContent=selected+" / "+CATEGORIES.length;
   if(!checkbox.checked)return;
   refreshStatus();
 }
 function applyFilter(){
   updateCount();
   const selected=chosenValues();
   const expr=selected.length?
     ["in",["get","USAGEBUL"],["literal",selected]]:
     ["==",["get","USAGEBUL"],"__VE_NO_USAGES_SELECTED__"];
   for(const id of [FILL,LINE])if(m.getLayer(id))m.setFilter(id,expr);
 }
 classInputs.forEach(input=>input.addEventListener("change",applyFilter));
 allBtn.addEventListener("click",()=>{
   classInputs.forEach(input=>{input.checked=true;});applyFilter();
 });
 noneBtn.addEventListener("click",()=>{
   classInputs.forEach(input=>{input.checked=false;});applyFilter();
 });
 function onClick(e){
   const f=e.features?.[0];if(!f)return;
   const box=document.createElement("div");
   const title=document.createElement("strong");title.textContent="Физически блок (МЗХ, 2025)";box.append(title);
   const usage=document.createElement("div");usage.textContent="USAGEBUL: "+String(f.properties?.USAGEBUL??"Няма данни");
   usage.style.cssText="font-weight:600;margin:5px 0";box.append(usage);
   Object.entries(f.properties||{}).slice(0,24).forEach(([k,v])=>{
     const row=document.createElement("div");row.textContent=k+": "+String(v);box.append(row);
   });
   new maplibregl.Popup({maxWidth:"360px"}).setLngLat(e.lngLat).setDOMContent(box).addTo(m);
 }
 function ensure(){
   if(!window.pmtiles)throw Error("Библиотеката PMTiles не е заредена");
   if(!protocol){
     protocol=window.veSharedPMTilesProtocol||(window.veSharedPMTilesProtocol=new window.pmtiles.Protocol());
     maplibregl.addProtocol("pmtiles",protocol.tile);
     protocol.add(archive||new window.pmtiles.PMTiles(ARCHIVE_URL));
   }
   if(!m.getSource(SID))m.addSource(SID,{type:"vector",url:"pmtiles://"+ARCHIVE_URL,
       attribution:"Физически блокове, кампания 2025 · МЗХ"});
   const anchor=(m.getStyle().layers||[]).find(l=>l.type==="symbol");
   if(!m.getLayer(FILL))m.addLayer({id:FILL,type:"fill",source:SID,"source-layer":"physical_blocks",
     minzoom:5,paint:{"fill-color":COLOR_EXPR,"fill-opacity":Number(opacity.value)/100}},anchor?.id);
   if(!m.getLayer(LINE))m.addLayer({id:LINE,type:"line",source:SID,"source-layer":"physical_blocks",
     minzoom:5,paint:{"line-color":"#5D665F","line-width":["interpolate",["linear"],["zoom"],5,0.1,10,0.45,14,0.85],"line-opacity":0.6}},anchor?.id);
   if(!clickBound){m.on("click",FILL,onClick);clickBound=true;}
   if(!errorBound){m.on("error",event=>{
     if(checkbox.checked&&(event.sourceId===SID||String(event.error?.message||"").includes(ARCHIVE_URL)))
       fail(event.error);
   });errorBound=true;}
   applyFilter();
   for(const id of [FILL,LINE])if(m.getLayer(id))m.setLayoutProperty(id,"visibility",checkbox.checked?"visible":"none");
 }
 async function toggle(){
   if(!checkbox.checked){
     for(const id of [FILL,LINE])if(m.getLayer(id))m.setLayoutProperty(id,"visibility","none");
     generation++;failed=false;showStatus("Слоят е скрит.");return;
   }
   if(loading)return;
   loading=true;failed=false;const token=++generation;showStatus("◌ Зареждане на физическите блокове…",true);
   try{
     if(!archive){
       archive=new window.pmtiles.PMTiles(ARCHIVE_URL);
       const header=await archive.getHeader();
       if(!header||header.tileType!==1)throw Error("Невалиден архив с векторни плочки.");
     }
     if(!checkbox.checked||token!==generation)return;
     ensure();
   }catch(e){archive=null;if(checkbox.checked&&token===generation)fail(e);}
   finally{loading=false;if(checkbox.checked&&token!==generation)toggle();else refreshStatus();}
 }
 checkbox.addEventListener("change",toggle);
 m.on("style.load",()=>{if(checkbox.checked&&archive)try{ensure();}catch(e){fail(e);}});
 updateCount();
 // Always start hidden, including when a previously styled map reuses the layers.
 checkbox.checked=false;
 for(const id of [FILL,LINE])
   if(m.getLayer(id))m.setLayoutProperty(id,"visibility","none");
 window.veResetPhysicalBlocks=function(){
   checkbox.checked=false;
   for(const id of [FILL,LINE])
     if(m.getLayer(id))m.setLayoutProperty(id,"visibility","none");
   generation++;failed=false;showStatus("");
 };


}
function loadLib(){
 if(window.pmtiles){start();return;}
 const s=document.createElement("script");s.src="vendor/pmtiles.js";
 s.onload=start;s.onerror=()=>{const p=document.getElementById("panel");if(p)p.insertAdjacentText("beforeend","PMTiles библиотеката не се зарежда.");};
 document.head.append(s);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",loadLib);else loadLib();
})();
