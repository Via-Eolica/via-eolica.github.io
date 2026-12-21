/* Via Eolica FLH overlays. The PMTiles archives contain class overviews and original values. */
(function(){
"use strict";
const SCHEME="veflh";
const STOPS=[2000,2250,2500,2750,3000,3250,3500,3750];
const COLORS=["#440154","#46327e","#365c8d","#277f8e","#1fa187","#4ac16d","#a0da39","#fde725"];
const LAYERS=[
 {id:"flh-pgn",name:"FLH (базов слой)"},
 {id:"flh-constrained",name:"FLH (constrained)"},
 {id:"flh-outside-restrictions",name:"FLH извън зони с ограничения"}
];
const format=value=>value.toLocaleString("bg-BG");
const binLabel=index=>index+1<STOPS.length?
 format(STOPS[index])+"–"+format(STOPS[index+1]-1):format(STOPS[index])+"+";
let protocolReady;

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
   const status=document.createElement("div");status.className="flnote";status.setAttribute("role","status");
   controls.append(label,status);
   return {...def,box,status,levels:[def.id+"-overview",def.id+"-detail"],
     url:new URL("data/"+def.id+".pmtiles",document.baseURI).href,ready:null,header:null};
 });
 details.append(heading,controls,legend);section.append(details);panel.append(section);

 let popup;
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
     /^(ve-wind-projects-|wxnat-|mosv-priority-|soil-bg-|ve-jica-|ve-physical-)/.test(layer.id))?.id;
   const [overview,detail]=state.levels;
   if(!m.getLayer(overview)){
     const paint={"fill-opacity":0.68,"fill-antialias":false};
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
       protocol.add(archive);
     }).catch(error=>{state.ready=null;throw error;});
   }
   return state.ready;
 }
 function restore(){
   for(const state of states)addLayers(state);
 }
 m.on("style.load",restore);
 m.once("load",restore);
 m.on("sourcedata",event=>{
   if(!event.isSourceLoaded)return;
   const state=states.find(layer=>layer.id===event.sourceId);
   if(state?.box.checked)state.status.textContent="";
 });
 m.on("error",event=>{
   const state=states.find(layer=>layer.id===event.sourceId);
   if(state?.box.checked)state.status.textContent="Част от плочките не се заредиха.";
 });
 for(const state of states)state.box.addEventListener("change",async()=>{
   popup?.remove();
   legend.hidden=!states.some(layer=>layer.box.checked);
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
     if(state.box.checked)state.status.textContent="Слоят не се зареди. "+error.message;
   }
 });
 m.on("click",event=>{
   if(window.wxRulerOn)return;
   const layers=states.filter(state=>state.box.checked).flatMap(state=>state.levels).filter(id=>m.getLayer(id));
   if(!layers.length)return;
   const turbines="ve-wind-projects-turbines";
   if(m.getLayer(turbines)&&m.queryRenderedFeatures(event.point,{layers:[turbines]}).length)return;
   const hit=m.queryRenderedFeatures(event.point,{layers})[0];
   if(!hit)return;
   const state=states.find(layer=>layer.levels.includes(hit.layer.id));
   const {flh,flh_bin}=hit.properties;
   const bin=STOPS.indexOf(flh_bin);
   if(flh==null&&bin<0)return;
   const box=document.createElement("div"),name=document.createElement("strong"),value=document.createElement("div");
   name.textContent=state.name;
   value.textContent=flh!=null?"FLH "+format(flh):"FLH "+binLabel(bin)+" · обзор";
   box.append(name,value);
   popup?.remove();
   popup=new maplibregl.Popup({maxWidth:"265px"}).setLngLat(event.lngLat).setDOMContent(box).addTo(m);
 });
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);
else init();
})();
