/* Via Eolica wind project turbine locations and registry links. */
(function(){
"use strict";
const SOURCE="ve-wind-projects";
const LAYER=SOURCE+"-turbines";
const DATA="data/wind-projects.geojson?v=1";

function init(){
 const m=window.map,panel=document.getElementById("panel");
 if(!m||!panel||document.getElementById("veWindProjectsPanel"))return;

 const section=document.createElement("section");
 section.id="veWindProjectsPanel";section.className="psec ve-native-layer";
 const details=document.createElement("details");details.open=true;
 const header=document.createElement("summary");header.textContent="Вятърни паркове";
 const list=document.createElement("div");
 const status=document.createElement("div");status.className="flnote";status.setAttribute("role","status");
 status.textContent="Зареждане на проектите…";
 details.append(header,list,status);section.append(details);panel.append(section);

 const projects=new Map();
 const visible=new Set();
 let data=null,popup=null;

 function syncVisibility(){
   if(m.getLayer(LAYER))
     m.setFilter(LAYER,["in",["get","project_id"],["literal",[...visible]]]);
   popup?.remove();
 }
 function addToMap(){
   if(!data||!m.getStyle())return;
   try{
     if(!m.getSource(SOURCE))m.addSource(SOURCE,{type:"geojson",data});
     if(!m.getLayer(LAYER)){
       const colors=[...projects.values()].flatMap(project=>[project.id,project.color]);
       m.addLayer({
         id:LAYER,type:"circle",source:SOURCE,
         paint:{
           "circle-color":["match",["get","project_id"],...colors,"#536273"],
           "circle-radius":["interpolate",["linear"],["zoom"],6,2.4,10,4.2,14,6],
           "circle-opacity":0.95,"circle-stroke-width":1,"circle-stroke-color":"#fff"
         }
       });
       syncVisibility();
     }
     status.textContent="";
   }catch(error){
     status.textContent="Точките на вятърните паркове не се заредиха.";
     console.error("Via Eolica wind projects",error);
   }
 }
 m.on("style.load",addToMap);
 m.once("load",addToMap);

 function showProject(project){
   const row=document.createElement("div");row.className="ve-native-label";
   row.style.alignItems="center";
   const box=document.createElement("input");box.type="checkbox";box.checked=true;
   box.dataset.project=project.id;
   box.setAttribute("aria-label","Покажи "+project.name);
   const dot=document.createElement("span");dot.setAttribute("aria-hidden","true");
   dot.style.cssText="width:10px;height:10px;flex:none;border-radius:50%;background:"+project.color;
   const focus=document.createElement("button");focus.type="button";focus.className="pbtn";
   focus.textContent=project.name+" · "+project.count;
   focus.title="Приближи до "+project.name;
   box.addEventListener("change",()=>{
     if(box.checked)visible.add(project.id);else visible.delete(project.id);
     syncVisibility();
   });
   focus.addEventListener("click",()=>{
     box.checked=true;visible.add(project.id);syncVisibility();
     window.closePanel?.();
     m.fitBounds(project.bounds,{padding:48,maxZoom:14});
   });
   row.append(box,dot,focus);list.append(row);
 }
 function detail(box,text){
   const line=document.createElement("div");line.textContent=text;box.append(line);
 }
 function reference(box,label,url){
   const line=document.createElement("div"),link=document.createElement("a");
   link.href=url;link.target="_blank";link.rel="noopener noreferrer";link.textContent=label;
   line.append(link);box.append(line);
 }
 m.on("click",LAYER,event=>{
   const point=event.features?.[0];
   if(window.wxRulerOn||!point)return;
   const p=point.properties,project=projects.get(p.project_id);
   if(!project)return;
   const box=document.createElement("div"),heading=document.createElement("strong");
   heading.textContent=project.name;box.append(heading);
   detail(box,"Проектна турбина"+(p.turbine_id?" "+p.turbine_id:"")+(p.local_id?" · "+p.local_id:""));
   if(p.settlement)detail(box,p.settlement);
   if(p.parcel_id)detail(box,"ПИ "+p.parcel_id);
   detail(box,project.procedure);
   reference(box,"Преписка в регистъра на МОСВ",project.registry);
   if(project.decision)reference(box,"Решение на компетентния орган",project.decision);
   if(project.notice)reference(box,"Координатна таблица в уведомлението",project.notice);
   popup?.remove();
   popup=new maplibregl.Popup({maxWidth:"285px"}).setLngLat(point.geometry.coordinates).setDOMContent(box).addTo(m);
 });
 m.on("mouseenter",LAYER,()=>{if(!window.wxRulerOn)m.getCanvas().style.cursor="pointer";});
 m.on("mouseleave",LAYER,()=>{if(!window.wxRulerOn)m.getCanvas().style.cursor="";});

 fetch(DATA).then(response=>{
   if(!response.ok)throw Error("HTTP "+response.status);
   return response.json();
 }).then(catalog=>{
   if(catalog.type!=="FeatureCollection"||!catalog.projects?.length||!catalog.features?.length)
     throw Error("Невалидни данни за вятърните паркове.");
   for(const project of catalog.projects){
     projects.set(project.id,{...project,bounds:new maplibregl.LngLatBounds(),count:0});
     visible.add(project.id);
   }
   for(const feature of catalog.features){
     const project=projects.get(feature.properties.project_id);
     project.bounds.extend(feature.geometry.coordinates);
     project.count++;
   }
   for(const project of projects.values())showProject(project);
   data={type:"FeatureCollection",features:catalog.features};
   addToMap();
 }).catch(error=>{
   status.textContent="Данните за вятърните паркове не се заредиха.";
   console.error("Via Eolica wind projects",error);
 });
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);
else init();
})();
