/* Via Eolica wind project turbine locations and registry links. */
(function(){
"use strict";
const SOURCE="ve-wind-projects";
const LAYER=SOURCE+"-turbines";
const STYLED_LAYER=LAYER+"-styled";
const MARKER_LAYERS=[LAYER,STYLED_LAYER];
const IMAGE=SOURCE+"-qml-marker";
const DETAIL_ZOOM=12.5;
// Cartographic rotor diameters, not factual turbine dimensions.
const PROJECT_RD=185;
const EXISTING_RD=90;
const EXISTING_SOURCE="ve-wind-existing";
const EXISTING_LAYER=EXISTING_SOURCE+"-turbines";
const EXISTING_STYLED=EXISTING_LAYER+"-styled";
const EXISTING_LAYERS=[EXISTING_LAYER,EXISTING_STYLED];
const EXISTING_DATA="data/wind-existing.geojson?v=1";
const EXISTING_ATTR='<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>';
function overviewPaint(color){
 return {"circle-color":color,"circle-radius":["interpolate",["linear"],["zoom"],6,2.4,10,4.2,14,6],
   "circle-opacity":0.95,"circle-stroke-width":1,"circle-stroke-color":"#fff"};
}
function turbineLayout({pixels,metres},rd=PROJECT_RD){
 // The raster circle was drawn at PROJECT_RD. Scale it and the same image
 // together so its ground diameter is exactly rd, in either map view.
 const iconSize=zoom=>["*",512*2**zoom*metres/pixels.width*(rd/PROJECT_RD),["get","mercator_units_per_metre"]];
 return {"icon-image":IMAGE,
   "icon-size":["interpolate",["exponential",2],["zoom"],DETAIL_ZOOM,iconSize(DETAIL_ZOOM),22,iconSize(22)],
   "icon-allow-overlap":true,"icon-ignore-placement":true,
   "icon-rotation-alignment":"map","icon-pitch-alignment":"map"};
}
const DATA="data/wind-projects.geojson?v=1";

async function loadTurbineStyle(){
 const image=new Image();
 image.src="data:image/webp;base64,"+TURBINE_WEBP;
 await image.decode();

 // The centered raster marker and dotted circle from the supplied QGIS style.
 const diameter=PROJECT_RD,angle=-89*Math.PI/180,height=diameter*image.height/image.width;
 const offsetX=5,offsetY=-35,outlineWidth=2;
 const cos=Math.cos(angle),sin=Math.sin(angle);
 const xExtent=Math.abs(offsetX*cos-offsetY*sin)+(Math.abs(cos)*diameter+Math.abs(sin)*height)/2;
 const yExtent=Math.abs(offsetX*sin+offsetY*cos)+(Math.abs(sin)*diameter+Math.abs(cos)*height)/2;
 const metres=2*Math.ceil(Math.max((diameter+outlineWidth)/2,xExtent,yExtent)+2);
 const canvas=document.createElement("canvas");
 canvas.width=canvas.height=768;
 const ctx=canvas.getContext("2d");
 ctx.translate(canvas.width/2,canvas.height/2);
 ctx.scale(canvas.width/metres,canvas.height/metres);
 ctx.save();
 ctx.rotate(angle);
 ctx.translate(offsetX,offsetY);
 ctx.drawImage(image,-diameter/2,-height/2,diameter,height);
 ctx.restore();

 ctx.strokeStyle="#e31a1c";
 ctx.lineWidth=outlineWidth;
 ctx.lineCap="square";
 ctx.setLineDash([outlineWidth,outlineWidth*2]);
 ctx.beginPath();
 ctx.arc(0,0,diameter/2,0,2*Math.PI);
 ctx.stroke();
 return {pixels:ctx.getImageData(0,0,canvas.width,canvas.height),metres};
}

function init(){
 const m=window.map,panel=document.getElementById("panel");
 if(!m||!panel||document.getElementById("veWindProjectsPanel"))return;
 const makeSection=(id,title)=>{
   const section=document.createElement("section");section.id=id;section.className="psec ve-native-layer";
   const details=document.createElement("details");details.open=true;
   const header=document.createElement("summary");header.textContent=title;
   const list=document.createElement("div");
   const status=document.createElement("div");status.className="flnote";status.setAttribute("role","status");
   details.append(header,list,status);section.append(details);panel.append(section);
   return {section,list,status};
 };
 const existing=makeSection("veWindExistingPanel","Вятърни паркове в експлоатация");
 const projectsPanel=makeSection("veWindProjectsPanel","Проектни вятърни паркове");
 const createToggle=(parent,labelText,id)=>{
   const label=document.createElement("label");label.className="ve-native-label";
   const box=document.createElement("input");box.type="checkbox";box.id=id;box.checked=true;
   const labelNode=document.createElement("span");labelNode.textContent=labelText;
   label.append(box,labelNode);parent.append(label);
   return {box,label:labelNode};
 };
 const existingToggle=createToggle(existing.list,"Съществуващи ветрогенератори","veWindExistingToggle");
 const projectToggle=createToggle(projectsPanel.list,"Всички проектни паркове","veWindProjectsToggle");
 projectToggle.box.disabled=true;
 existing.status.textContent="Зареждане на съществуващите турбини…";
 projectsPanel.status.textContent="Зареждане на проектите…";
 const note=document.createElement("div");note.className="flnote";
 note.textContent="Картографирани в OpenStreetMap; експлоатационният статус не е потвърден от официален регистър.";
 existing.list.append(note);
 const projects=new Map(),visible=new Set(),projectBoxes=new Map();
 let data=null,existingData=null,existingMeta={},popup=null,turbineStyle=null,styleFailed=false;
 let modelsActive=false;
 function syncModelPaint(){
   for(const id of [STYLED_LAYER,EXISTING_STYLED])if(m.getLayer(id))
     m.setPaintProperty(id,"icon-opacity",modelsActive?0:1);
 }
 const wind3d=window.ViaWind3D?.create(m,{
   entries:()=>[
     ...(existingToggle.box.checked?(existingData?.features||[]).map(feature=>({feature,existing:true})):[]),
     ...(data?.features||[]).filter(f=>visible.has(f.properties.project_id)).map(feature=>({feature,existing:false}))
   ],
   onState:active=>{modelsActive=active;syncModelPaint();}
 });
 if(wind3d){window.veWind3DHitAt=point=>wind3d.hit(point);window.veWind3DStatus=wind3d.status;}

 const projectFilter=()=>["in",["get","project_id"],["literal",[...visible]]];
 function syncProjectVisibility(){
   const filter=projectFilter();
   for(const id of MARKER_LAYERS)if(m.getLayer(id))m.setFilter(id,filter);
   projectToggle.box.checked=projects.size>0&&visible.size===projects.size;
   projectToggle.box.indeterminate=visible.size>0&&visible.size<projects.size;
   wind3d?.update();popup?.remove();
 }
 function syncExistingVisibility(){
   for(const id of EXISTING_LAYERS)if(m.getLayer(id))m.setLayoutProperty(id,"visibility",existingToggle.box.checked?"visible":"none");
   wind3d?.update();popup?.remove();
 }
 existingToggle.box.addEventListener("change",syncExistingVisibility);
 projectToggle.box.addEventListener("change",()=>{
   for(const [id,box] of projectBoxes){
     box.checked=projectToggle.box.checked;
     if(box.checked)visible.add(id);else visible.delete(id);
   }
   syncProjectVisibility();
 });
 function registerImage(){
   if(!m.hasImage(IMAGE))m.addImage(IMAGE,turbineStyle.pixels);
 }
 function addPair(source,overview,styled,geojson,paint,filter,shown,attribution,rd=PROJECT_RD){
   if(!geojson||!m.getStyle())return;
   if(!m.getSource(source))m.addSource(source,{type:"geojson",data:geojson,...(attribution?{attribution}:{})});
   const layout={visibility:shown?"visible":"none"};
   if(!m.getLayer(overview))m.addLayer({id:overview,type:"circle",source,layout,paint,...(filter?{filter}:{})});
   if(turbineStyle&&!m.getLayer(styled)){
     registerImage();
     m.addLayer({id:styled,type:"symbol",source,minzoom:DETAIL_ZOOM,
       ...(filter?{filter}:{}),layout:{...turbineLayout(turbineStyle,rd),...layout}});
     m.setLayerZoomRange(overview,0,DETAIL_ZOOM);
   }
 }
 function restore(){
   if(existingData)try{
     addPair(EXISTING_SOURCE,EXISTING_LAYER,EXISTING_STYLED,existingData,overviewPaint("#536273"),null,existingToggle.box.checked,EXISTING_ATTR,EXISTING_RD);
     existing.status.textContent=styleFailed?"Изображението на турбината не се зареди.":"";
   }catch(error){existing.status.textContent="Съществуващите турбини не се заредиха.";console.error("Via Eolica existing turbines",error);}
   if(data)try{
     const colors=[...projects.values()].flatMap(project=>[project.id,project.color]);
     addPair(SOURCE,LAYER,STYLED_LAYER,data,overviewPaint(["match",["get","project_id"],...colors,"#536273"]),projectFilter(),true);
     projectsPanel.status.textContent=styleFailed?"Изображението на турбината не се зареди.":"";
   }catch(error){projectsPanel.status.textContent="Проектните турбини не се заредиха.";console.error("Via Eolica wind projects",error);}
   syncModelPaint();wind3d?.update();
 }
 m.on("style.load",restore);
 m.once("load",restore);

 function showProject(project){
   const row=document.createElement("div");row.className="ve-native-label";
   row.style.alignItems="center";
   const box=document.createElement("input");box.type="checkbox";box.checked=visible.has(project.id);
   box.dataset.project=project.id;
   projectBoxes.set(project.id,box);
   box.setAttribute("aria-label","Покажи "+project.name);
   const dot=document.createElement("span");dot.setAttribute("aria-hidden","true");
   dot.style.cssText="width:10px;height:10px;flex:none;border-radius:50%;background:"+project.color;
   const focus=document.createElement("button");focus.type="button";focus.className="pbtn";
   focus.textContent=project.name+" · "+project.count;
   focus.title="Приближи до "+project.name;
   box.addEventListener("change",()=>{
     if(box.checked)visible.add(project.id);else visible.delete(project.id);
     syncProjectVisibility();
   });
   focus.addEventListener("click",()=>{
     box.checked=true;visible.add(project.id);syncProjectVisibility();
     window.closePanel?.();
     m.fitBounds(project.bounds,{padding:48,maxZoom:14});
   });
   row.append(box,dot,focus);projectsPanel.list.append(row);
 }
 function detail(box,text){
   const line=document.createElement("div");line.textContent=text;box.append(line);
 }
 function reference(box,label,url){
   const line=document.createElement("div"),link=document.createElement("a");
   link.href=url;link.target="_blank";link.rel="noopener noreferrer";link.textContent=label;
   line.append(link);box.append(line);
 }
 function showTurbine(event){
   if(window.wxRulerOn)return;
   // One click handler, priority to project features when they overlap.
   const layers=[...MARKER_LAYERS,...EXISTING_LAYERS].filter(id=>m.getLayer(id)&&m.getLayoutProperty(id,"visibility")!=="none");
   const modelHit=wind3d?.hit(event.point);
   const hits=layers.length?m.queryRenderedFeatures(event.point,{layers}):[];
   const point=modelHit?{...modelHit.feature,layer:{id:modelHit.existing?EXISTING_STYLED:STYLED_LAYER}}:
     hits.find(f=>MARKER_LAYERS.includes(f.layer.id))||hits[0];
   if(!point)return;
   const p=point.properties,box=document.createElement("div"),heading=document.createElement("strong");
   box.className="ve-wind-turbine-popup";
   if(MARKER_LAYERS.includes(point.layer.id)){
     const project=projects.get(p.project_id);if(!project)return;
     heading.textContent=project.name;box.append(heading);
     detail(box,"Проектна турбина"+(p.turbine_id?" "+p.turbine_id:"")+(p.local_id?" · "+p.local_id:""));
     if(p.settlement)detail(box,p.settlement);
     if(p.parcel_id)detail(box,"ПИ "+p.parcel_id);
     detail(box,project.procedure);
     reference(box,"Преписка в регистъра на МОСВ",project.registry);
     if(project.decision)reference(box,"Решение на компетентния орган",project.decision);
     if(project.notice)reference(box,"Координатна таблица в уведомлението",project.notice);
   }else{
     heading.textContent=p.farm_name||p.name||"Съществуващ ветрогенератор";box.append(heading);
     if(p.name&&p.name!==heading.textContent)detail(box,p.name);
     if(p.farm_model)detail(box,"Тип за парка (по източника): "+p.farm_model);
     if(Number(p.height_m)>0)detail(box,(p.height_typical?"Типична височина до връх (ориентировъчна): ~":"Височина до връх по източника: ")+p.height_m+" м");
     detail(box,"Картографиран съществуващ ветрогенератор; статусът не е официално потвърден.");
     if(existingMeta.source_date)detail(box,"Данни от "+dateLabel(existingMeta.source_date));
     reference(box,"OpenStreetMap · източник и лиценз","https://www.openstreetmap.org/copyright");
   }
   const d=wind3d?.dimensions(point,!MARKER_LAYERS.includes(point.layer.id));
   if(d){
     const fmt=v=>Math.round(v*10)/10;
     detail(box,"RD: "+fmt(d.rd)+" м"+(d.rdEstimated?" (приет за визуализацията)":""));
     detail(box,"Височина на главината: "+(d.heightEstimated||d.rdEstimated?"~":"")+fmt(d.hub)+" м");
     detail(box,"Височина до връх: "+(d.heightEstimated?"~":"")+fmt(d.tip)+" м");
     if(d.modelHeight)detail(box,"Височината е ориентировъчна по референтната 3D сцена (180 м при RD 185 м), не от проектна документация.");
   }
   popup?.remove();
   popup=new maplibregl.Popup({maxWidth:"300px"}).setLngLat(point.geometry.coordinates).setDOMContent(box).addTo(m);
 }
 m.on("click",showTurbine);
 for(const id of [...MARKER_LAYERS,...EXISTING_LAYERS]){
   m.on("mouseenter",id,()=>{if(!window.wxRulerOn)m.getCanvas().style.cursor="pointer";});
   m.on("mouseleave",id,()=>{if(!window.wxRulerOn)m.getCanvas().style.cursor="";});
 }
 function dateLabel(date){
   return /^\d{4}-\d{2}-\d{2}$/.test(date)?date.split("-").reverse().join(".")+" г.":date;
 }
 function prepareFeatures(features){
   for(const feature of features){
     const location=maplibregl.MercatorCoordinate.fromLngLat(feature.geometry.coordinates);
     feature.properties.mercator_units_per_metre=location.meterInMercatorCoordinateUnits();
   }
   return {type:"FeatureCollection",features};
 }
 function loadJson(url){
   return fetch(url).then(response=>{if(!response.ok)throw Error("HTTP "+response.status);return response.json();});
 }
 loadTurbineStyle().then(style=>{turbineStyle=style;restore();}).catch(error=>{
   styleFailed=true;restore();console.error("Via Eolica turbine marker",error);
 });
 loadJson(EXISTING_DATA).then(catalog=>{
   if(catalog.type!=="FeatureCollection"||!catalog.features?.length)throw Error("Невалидни данни за съществуващите ветрогенератори.");
   existingMeta=catalog.metadata||{};
   existingData=prepareFeatures(catalog.features);
   existingToggle.label.textContent="Съществуващи ветрогенератори · "+catalog.features.length;
   if(existingMeta.source_date)note.textContent+=" Данни от "+dateLabel(existingMeta.source_date)+".";
   restore();
 }).catch(error=>{existing.status.textContent="Данните за съществуващите турбини не се заредиха.";console.error("Via Eolica existing turbines",error);});
 loadJson(DATA).then(catalog=>{
   if(catalog.type!=="FeatureCollection"||!catalog.projects?.length||!catalog.features?.length)
     throw Error("Невалидни данни за вятърните паркове.");
   for(const project of catalog.projects){
     projects.set(project.id,{...project,bounds:new maplibregl.LngLatBounds(),count:0});
     if(projectToggle.box.checked)visible.add(project.id);
   }
   for(const feature of catalog.features){
     const project=projects.get(feature.properties.project_id);
     project.bounds.extend(feature.geometry.coordinates);
     project.count++;
   }
   for(const project of projects.values())showProject(project);
   data=prepareFeatures(catalog.features);
   projectToggle.box.disabled=false;
   syncProjectVisibility();restore();
 }).catch(error=>{projectsPanel.status.textContent="Данните за вятърните паркове не се заредиха.";console.error("Via Eolica wind projects",error);});
}
// Original supplied WebP, embedded so the marker loads with this script.
const TURBINE_WEBP=[
 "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",
].join("");

if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);
else init();
})();

