/* Via Eolica — physical blocks 2025, PMTiles from MZH (historic campaign). */
(function(){
"use strict";
const ARCHIVE_URL = new window.URL("data/physical_blocks_2025.pmtiles", document.baseURI).href;
const SID="ve-physical-2025", FILL=SID+"-fill", LINE=SID+"-line";
const EXPECTED_SIZE=637656916;
// Literal USAGEBUL categories verified from the 2025 MZH PMTiles metadata and sampled tiles.
const USAGE_PALETTE=[["Земеделски земи",[["Обработваеми земи","#E5C65B"],["Оранжерийни площи","#B3CB69"],["Оризища","#78C2C5"],["Лозови насаждения","#9A80BC"],["Овощни насаждения","#E5A964"],["Други трайни насаждения","#D4B77F"],["Пасища, мери и ливади","#B6D87D"],["Cмесено земеползване","#CDBF87"],["Дворни места","#D9AC8D"]]],["Гори и природни територии",[["Горски територии","#32784D"],["Храсти и затревени територии","#8BB56D"],["Дерета, оврази и промойни","#A38E7C"],["Области с бедна растителност","#D5C6A0"],["Голи и ерозирали терени","#BC9A7E"]]],["Води и водни съоръжения",[["Водни площи и влажни зони","#429DCB"],["Реки и речни корита","#1F78B4"],["Воднотехнически съоръжения","#4EB7C9"]]],["Селища и инфраструктура",[["Застроени площи","#CA7772"],["Транспортна инфраструктура","#7D8695"],["Полски пътища, прокари и просеки","#C2AE93"],["Енергийна и комуникационна инфраструктура","#9F7FA9"],["Зони за спорт и отдих","#7EBB83"],["Гробищни паркове","#8F899E"],["Археологически обекти, паметници, могили","#95735A"]]],["Други и нарушени терени",[["Нарушени терени","#BF6958"],["Площ с друго /неземеделско/ предназначение","#B7B0A5"]]]];
const USAGE_COLORS=new Map(USAGE_PALETTE.flatMap(group=>group[1]));
const COLOR_EXPR=["match",["get","USAGEBUL"],...USAGE_PALETTE.flatMap(group=>group[1].flat()),"#8F9397"];

function getMap(){try{if(typeof map!=="undefined"&&map&&map.addSource)return map;}catch(_){}
 return window.map&&window.map.addSource?window.map:null;}
function start(){
 const m=getMap(), panel=document.getElementById("panel")||document.getElementById("physicalPanelHost");
 if(!m||!panel){setTimeout(start,400);return;}
 if(document.getElementById("vePhysicalPanel"))return;
 const section=document.createElement("section");section.id="vePhysicalPanel";
 section.style.cssText="position:fixed;top:86px;right:12px;z-index:9999;max-width:min(310px,calc(100vw - 24px));font:13px system-ui,sans-serif;line-height:1.45;margin:0;padding:10px;border:2px solid #4f9c67;border-radius:9px;box-shadow:0 3px 14px #0004;background:rgba(255,255,255,.98);color:#163d28";
 const detail=document.createElement("details");detail.open=true;
 const summary=document.createElement("summary");summary.textContent="Физически блокове · МЗХ, 2025";summary.style.cssText="font-weight:700;cursor:pointer";
 const label=document.createElement("label");label.style.cssText="display:flex;align-items:center;gap:8px;padding:8px 0;cursor:pointer";
 const checkbox=document.createElement("input");checkbox.type="checkbox";
 const name=document.createElement("span");name.textContent="Покажи физическите блокове";
 label.append(checkbox,name);
 const small=document.createElement("div");small.textContent="Оцветяване по USAGEBUL · 26 категории земеползване. Векторни плочки от мащаб 1:5.";
 small.style.cssText="font-size:11px;color:#526960";
 const status=document.createElement("div");status.setAttribute("role","status");status.style.cssText="font-size:11px;color:#375a48;margin:5px 0";
 const zoomBtn=document.createElement("button");zoomBtn.type="button";zoomBtn.textContent="Приближи до физическите блокове";
 zoomBtn.style.cssText="font-size:12px;padding:4px 8px;cursor:pointer";
 zoomBtn.addEventListener("click",()=>m.easeTo({center:[25.2,42.6],zoom:8}));
 const opacityBox=document.createElement("label");
 opacityBox.style.cssText="display:flex;align-items:center;gap:7px;margin:6px 0;font-size:12px";
 const opacityText=document.createElement("span");opacityText.textContent="Плътност";
 const opacity=document.createElement("input");opacity.type="range";opacity.min="0";opacity.max="100";opacity.value="65";opacity.style.width="115px";
 const opacityValue=document.createElement("span");opacityValue.textContent="65%";
 opacityBox.append(opacityText,opacity,opacityValue);
 opacity.addEventListener("input",()=>{
   const value=Number(opacity.value)/100;
   opacityValue.textContent=opacity.value+"%";
   if(m.getLayer(FILL))m.setPaintProperty(FILL,"fill-opacity",value);
 });
 const legend=document.createElement("details");legend.open=false;
 const legendHeading=document.createElement("summary");legendHeading.textContent="Легенда · USAGEBUL (26 категории)";
 legendHeading.style.cssText="font-weight:600;cursor:pointer;margin:8px 0";
 legend.append(legendHeading);
 const legendScroll=document.createElement("div");legendScroll.style.cssText="max-height:42vh;overflow-y:auto;font-size:11px";
 for(const [sectionName,items] of USAGE_PALETTE){
   const group=document.createElement("div");group.style.cssText="margin:5px 0 3px;font-weight:700;color:#3a4955";group.textContent=sectionName;legendScroll.append(group);
   for(const [title,color] of items){
     const item=document.createElement("div");item.style.cssText="display:flex;align-items:flex-start;gap:7px;margin:3px 0";
     const swatch=document.createElement("span");swatch.style.cssText="flex:none;width:15px;height:13px;border:1px solid #6f7a7944;border-radius:2px;background:"+color;
     const caption=document.createElement("span");caption.textContent=title;item.append(swatch,caption);legendScroll.append(item);
   }
 }
 legend.append(legendScroll);
 detail.append(summary,label,small,opacityBox,legend,status,zoomBtn);section.append(detail);document.body.append(section);
 let protocol, loading=false, clickBound=false, errorBound=false;
 function onClick(e){
   const f=e.features&&e.features[0];if(!f)return;
   const box=document.createElement("div");
   const title=document.createElement("strong");title.textContent="Физически блок (МЗХ, 2025)";box.append(title);
   const usage=document.createElement("div");usage.textContent="Предназначение: "+String(f.properties?.USAGEBUL||"Няма данни");usage.style.cssText="font-weight:600;margin:5px 0";box.append(usage);
   Object.entries(f.properties||{}).slice(0,24).forEach(([k,v])=>{const row=document.createElement("div");row.textContent=k+": "+String(v);box.append(row);});
   new maplibregl.Popup({maxWidth:"360px"}).setLngLat(e.lngLat).setDOMContent(box).addTo(m);
 }
 function ensure(archive){
   if(!window.pmtiles)throw Error("Библиотеката PMTiles не е заредена");
   if(!protocol){protocol=new window.pmtiles.Protocol();maplibregl.addProtocol("pmtiles",protocol.tile);protocol.add(archive||new window.pmtiles.PMTiles(ARCHIVE_URL));}
   if(!m.getSource(SID))m.addSource(SID,{type:"vector",url:"pmtiles://"+ARCHIVE_URL,
        attribution:'Физически блокове, кампания 2025 · МЗХ'});
   const anchor=(m.getStyle().layers||[]).find(l=>l.type==="symbol");
   if(!m.getLayer(FILL))m.addLayer({id:FILL,type:"fill",source:SID,"source-layer":"physical_blocks",
     minzoom:5,paint:{"fill-color":COLOR_EXPR,"fill-opacity":Number(opacity.value)/100}},anchor&&anchor.id);
   if(!m.getLayer(LINE))m.addLayer({id:LINE,type:"line",source:SID,"source-layer":"physical_blocks",
     minzoom:5,paint:{"line-color":"#5D665F","line-width":["interpolate",["linear"],["zoom"],5,0.1,10,0.45,14,0.85],"line-opacity":0.6}},anchor&&anchor.id);
   if(!clickBound){m.on("click",FILL,onClick);clickBound=true;}
   if(!errorBound){m.on("error",event=>{if(checkbox.checked&&(event.sourceId===SID||String(event.error?.message||"").includes(ARCHIVE_URL)))status.textContent="Грешка при четене на PMTiles: "+String(event.error?.message||"");});errorBound=true;}
 }
 async function toggle(){
   if(!checkbox.checked){for(const id of [FILL,LINE])if(m.getLayer(id))m.setLayoutProperty(id,"visibility","none");status.textContent="Слоят е скрит.";return;}
   if(loading)return;
   loading=true;checkbox.disabled=true;status.textContent="Проверявам PMTiles архива…";
   try{
     if(!window.pmtiles)throw Error("PMTiles библиотеката липсва.");
     const archive=new window.pmtiles.PMTiles(ARCHIVE_URL);
     const header=await archive.getHeader();
     if(!header || header.tileType!==1)throw Error("Невалиден архив с векторни плочки.");
     if(!checkbox.checked)return;
     ensure(archive);
     for(const id of [FILL,LINE])if(m.getLayer(id))m.setLayoutProperty(id,"visibility","visible");
     status.textContent="Активен. Приближи картата, за да видиш границите на блоковете.";
   }catch(e){checkbox.checked=false;status.textContent="Неуспешно зареждане: "+e.message;console.error(e);}
   finally{loading=false;checkbox.disabled=false;}
 }
 checkbox.addEventListener("change",toggle);
 m.on("style.load",()=>{if(checkbox.checked&&protocol)try{ensure();}catch(e){status.textContent=e.message;}});
 checkbox.checked=true;
 if(m.loaded())toggle();else m.once("load",toggle);
}
function loadLib(){
 if(window.pmtiles){start();return;}
 const s=document.createElement("script");s.src="https://unpkg.com/pmtiles@4.3.0/dist/pmtiles.js";
 s.onload=start;s.onerror=()=>{const p=document.getElementById("panel");if(p)p.insertAdjacentText("beforeend","PMTiles библиотеката не се зарежда.");};
 document.head.append(s);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",loadLib);else loadLib();
})();
