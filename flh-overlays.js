/* Via Eolica FLH overlays. The PMTiles archives contain class overviews and original values. */
(function(){
"use strict";
const SCHEME="veflh";
const STOPS=[2000,2250,2500,2750,3000,3250,3500,3750];
const COLORS=["#d0e7f8","#afcff1","#88b9e6","#5a9ed8","#3285c5","#2069ac","#154c90","#0b2f6d"];
const LAYERS=[
 {id:"flh-pgn",name:"FLH (базов слой)"},
 {id:"flh-constrained",name:"FLH (constrained)"},
 {id:"flh-outside-restrictions",name:"FLH извън зони с ограничения"}
];
const format=value=>value.toLocaleString("bg-BG");
const binLabel=index=>index+1<STOPS.length?
 format(STOPS[index])+"–"+format(STOPS[index+1]-1):format(STOPS[index])+"+";
let protocolReady,cellReader;

function getProtocol(){
 if(!protocolReady){
   protocolReady=new Promise((resolve,reject)=>{
     if(window.pmtiles){resolve();return;}
     const script=document.createElement("script");script.src="vendor/pmtiles.js";
     script.onload=resolve;
     script.onerror=()=>{script.remove();reject(Error("Библиотеката за картни плочки е недостъпна."));};
     document.head.append(script);
   }).then(()=>{
     if(!window.pmtiles)throw Error("Библиотеката за картни плочки е недостъпна.");
     const protocol=new pmtiles.Protocol();
     maplibregl.addProtocol(SCHEME,(request,controller)=>
       protocol.tile({...request,url:"pmtiles://"+request.url.slice(SCHEME.length+3)},controller));
     return protocol;
   }).catch(error=>{protocolReady=null;throw error;});
 }
 return protocolReady;
}

function getCellReader(){
 if(!cellReader)cellReader=import("./flh-cell-values.mjs?v=1").catch(error=>{
   cellReader=null;
   throw error;
 });
 return cellReader;
}

function init(){
 const m=window.map,panel=document.getElementById("panel");
 if(!m||!panel||document.getElementById("veFlhPanel"))return;
 const section=document.createElement("section");section.id="veFlhPanel";section.className="psec ve-native-layer";
 const details=document.createElement("details"),heading=document.createElement("summary");
 heading.textContent="FLH";
 const controls=document.createElement("div");
 const legend=document.createElement("div");legend.className="flnote";legend.hidden=true;
 const scale=document.createElement("div");
 scale.style.cssText="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 8px";
 COLORS.forEach((colorValue,i)=>{
   const row=document.createElement("span");row.style.cssText="display:flex;align-items:center;gap:5px";
   const swatch=document.createElement("span");swatch.setAttribute("aria-hidden","true");
   swatch.style.cssText="display:inline-block;width:12px;height:9px;flex:none;background:"+colorValue;
   row.append(swatch,document.createTextNode(binLabel(i)));scale.append(row);
 });
 legend.append(scale);
 const states=LAYERS.map(def=>{
   const box=document.createElement("input");box.type="checkbox";box.value=def.id;
   const label=document.createElement("label");label.className="ve-native-label";
   label.append(box,document.createTextNode(def.name));
   const opacityControl=document.createElement("label");opacityControl.className="flnote";opacityControl.hidden=true;
   const slider=document.createElement("input");slider.type="range";slider.min="0";slider.max="100";slider.value="32";
   slider.setAttribute("aria-label","Прозрачност на "+def.name);
   slider.style.cssText="width:100%;margin:1px 0 4px;accent-color:var(--accent)";
   const percent=document.createElement("output");percent.value=slider.value+"%";
   opacityControl.append("Прозрачност ",percent,slider);
   const status=document.createElement("div");status.className="flnote";status.setAttribute("role","status");
   controls.append(label,opacityControl,status);
   return {...def,box,status,slider,percent,opacityControl,levels:[def.id+"-overview",def.id+"-detail"],
     url:new URL("data/"+def.id+".pmtiles",document.baseURI).href,ready:null,header:null,archive:null,failed:false};
 });
 details.append(heading,controls,legend);section.append(details);panel.append(section);

 // Exact cell values are shown at the mouse position, not at the central crosshair.
 let popup,hoverPopup,tapVersion=0,hoverVersion=0,hoverTimer=0,hoverPending=false,hoverEvent=null;
 const opacity=state=>(100-state.slider.valueAsNumber)/100;
 function color(field){
   return ["step",["get",field],COLORS[0],...STOPS.slice(1).flatMap((value,i)=>[value,COLORS[i+1]])];
 }
 function addLayers(state){
   if(!state.box.checked||!state.header||!m.getStyle())return;
   if(!m.getSource(state.id)){
     const h=state.header;
     m.addSource(state.id,{
       type:"vector",tiles:[SCHEME+"://"+state.url+"/{z}/{x}/{y}"],
       minzoom:h.minZoom,maxzoom:h.maxZoom,bounds:[h.minLon,h.minLat,h.maxLon,h.maxLat]
     });
   }
   const upper=states.slice(states.indexOf(state)+1).find(other=>m.getLayer(other.levels[0]));
   const anchor=upper?.levels[0]??m.getStyle().layers.find(layer=>
     /^(ve-wind-(?:projects|existing)-|wxnat-|mosv-priority-|soil-bg-|ve-jica-|ve-physical-)/.test(layer.id))?.id;
   const [overview,detail]=state.levels;
   if(!m.getLayer(overview)){
     const paint={"fill-opacity":opacity(state),"fill-antialias":false};
     m.addLayer({id:overview,type:"fill",source:state.id,"source-layer":"overview",maxzoom:9,
       paint:{...paint,"fill-color":color("flh_bin")}},anchor);
     m.addLayer({id:detail,type:"fill",source:state.id,"source-layer":"flh",minzoom:9,
       paint:{...paint,"fill-color":color("flh")}},anchor);
   }
   for(const id of state.levels)m.setLayoutProperty(id,"visibility","visible");
 }
 function ensure(state){
   if(!state.ready){
     state.ready=getProtocol().then(async protocol=>{
       const archive=new pmtiles.PMTiles(state.url);
       state.header=await archive.getHeader();
       state.archive=archive;
       protocol.add(archive);
     }).catch(error=>{state.ready=null;throw error;});
   }
   return state.ready;
 }
 function restore(){
   for(const state of states)addLayers(state);
 }
 async function valuesAt(lngLat){
   const selected=states.filter(state=>{
     const h=state.header;
     return state.box.checked&&state.archive&&h&&lngLat.lng>=h.minLon&&lngLat.lng<=h.maxLon&&
       lngLat.lat>=h.minLat&&lngLat.lat<=h.maxLat;
   });
   if(!selected.length)return {readings:[],failed:false};
   const {readFlhCell}=await getCellReader();
   const position=maplibregl.MercatorCoordinate.fromLngLat(lngLat);
   const results=await Promise.allSettled(selected.map(async state=>({
     state,value:await readFlhCell(state.archive,state.header.maxZoom,position)
   })));
   const readings=results.flatMap(result=>result.status==="fulfilled"&&Number.isFinite(result.value.value)?
     [result.value]:[]);
   return {readings,failed:results.some(result=>result.status==="rejected")};
 }
 function clearHover(){
   hoverVersion++;
   hoverEvent=null;
   clearTimeout(hoverTimer);hoverTimer=0;
   hoverPopup?.remove();hoverPopup=null;
 }
 function blockedAt(point){
   if(window.wxRulerOn)return true;
   if(window.vePickWindTurbine3D?.(point))return true;
   const turbines=["ve-wind-projects-turbines","ve-wind-projects-turbines-styled","ve-wind-existing-turbines","ve-wind-existing-turbines-styled"].filter(id=>m.getLayer(id));
   if(turbines.length&&m.queryRenderedFeatures(point,{layers:turbines}).length)return true;
   return Boolean(window.veGridFeatureAt?.(point));
 }
 function valueContent(readings){
   const box=document.createElement("div");box.className="ve-flh-values";
   for(const {state,value} of readings){
     const name=document.createElement("strong"),line=document.createElement("div");
     name.textContent=state.name;line.textContent="FLH "+format(value);box.append(name,line);
   }
   return box;
 }
 function queueHover(){
   if(!hoverTimer&&!hoverPending&&hoverEvent)hoverTimer=setTimeout(refreshHover,75);
 }
 async function refreshHover(){
   hoverTimer=0;
   if(!hoverEvent)return;
   const event=hoverEvent,version=hoverVersion;
   hoverEvent=null;hoverPending=true;
   try{
     const {readings}=await valuesAt(event.lngLat);
     if(version!==hoverVersion||blockedAt(event.point)||!readings.length)return;
     hoverPopup?.remove();
     hoverPopup=new maplibregl.Popup({closeButton:false,closeOnClick:false,offset:12,maxWidth:"280px",className:"ve-map-hover-popup"})
       .setLngLat(event.lngLat).setDOMContent(valueContent(readings)).addTo(m);
   }catch(error){
     if(version===hoverVersion)console.warn("Via Eolica FLH value",error);
   }finally{
     hoverPending=false;queueHover();
   }
 }
 function scheduleHover(event){
   if(!states.some(state=>state.box.checked&&state.archive)||m.isMoving?.()||blockedAt(event.point)){clearHover();return;}
   hoverVersion++;
   hoverPopup?.remove();hoverPopup=null;
   hoverEvent=event;
   queueHover();
 }
 m.on("style.load",()=>{clearHover();restore();});
 m.once("load",restore);
 m.on("movestart",clearHover);
 m.on("mouseout",clearHover);
 m.on("mousemove",scheduleHover);
 m.on("sourcedata",event=>{
   if(!event.isSourceLoaded)return;
   const state=states.find(layer=>layer.id===event.sourceId);
   if(state?.box.checked)state.status.textContent="";
 });
 m.on("error",event=>{
   const state=states.find(layer=>layer.id===event.sourceId);
   if(state?.box.checked)state.status.textContent="Част от плочките не се заредиха.";
 });
 for(const state of states){
   state.slider.addEventListener("input",()=>{
     state.percent.value=state.slider.value+"%";
     for(const id of state.levels)if(m.getLayer(id))m.setPaintProperty(id,"fill-opacity",opacity(state));
   });
   state.box.addEventListener("change",async()=>{
     tapVersion++;
     popup?.remove();
     state.opacityControl.hidden=!state.box.checked;
     legend.hidden=!states.some(layer=>layer.box.checked);
     state.failed=false;
     clearHover();
     if(!state.box.checked){
       state.status.textContent="";
       for(const id of state.levels)if(m.getLayer(id))m.setLayoutProperty(id,"visibility","none");
       return;
     }
     state.status.textContent="Зареждане…";
     try{
       await ensure(state);
       addLayers(state);
       if(state.box.checked&&m.getSource(state.id)&&m.isSourceLoaded(state.id))state.status.textContent="";
     }catch(error){
       if(state.box.checked){
         state.failed=true;
         state.status.textContent="Слоят не се зареди. "+error.message;
       }
     }
   });
 }
 m.on("click",async event=>{
   clearHover();
   if(window.veCadastreOwnsClick?.(event)){tapVersion++;popup?.remove();return;}
   if(!states.some(state=>state.box.checked&&state.archive))return;
   if(event.veWindTurbine||blockedAt(event.point))return;
   const version=++tapVersion;
   popup?.remove();
   try{
     const {readings}=await valuesAt(event.lngLat);
     if(version!==tapVersion||window.wxRulerOn||!readings.length)return;
     if(blockedAt(event.point))return;
     popup=new maplibregl.Popup({maxWidth:"280px"}).setLngLat(event.lngLat).setDOMContent(valueContent(readings)).addTo(m);
   }catch(error){
     console.warn("Via Eolica FLH value",error);
   }
 });
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);
else init();
})();

