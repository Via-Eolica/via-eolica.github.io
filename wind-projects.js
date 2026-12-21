/* Via Eolica wind project turbine locations and registry links. */
(function(){
"use strict";
const SOURCE="ve-wind-projects";
const LAYER=SOURCE+"-turbines";
const STYLED_LAYER=LAYER+"-styled";
const MODEL_LAYER="ve-wind-turbines-3d";
const MARKER_LAYERS=[LAYER,STYLED_LAYER];
const IMAGE=SOURCE+"-qml-marker";
const DETAIL_ZOOM=12.5;
const ROTOR_RPM=7.5;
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

function readTurbineMesh(three,view,offset){
 const vertices=view.getUint16(offset,true),indicesCount=3*view.getUint16(offset+2,true);
 const firstVertex=offset+4,indexOffset=firstVertex+vertices*12;
 const nextOffset=indexOffset+indicesCount*2;
 if(!vertices||!indicesCount||nextOffset>view.byteLength)
   throw Error("Invalid turbine geometry");
 const positions=new Float32Array(vertices*3),normals=new Float32Array(vertices*3);
 const colors=new Float32Array(vertices*3),indices=new Uint16Array(indicesCount);
 const color=new three.Color();
 for(let vertex=0;vertex<vertices;vertex++){
   const offset=firstVertex+vertex*12;
   for(let axis=0;axis<3;axis++){
     positions[vertex*3+axis]=view.getInt16(offset+axis*2,true)/200;
     normals[vertex*3+axis]=view.getInt8(offset+6+axis)/127;
   }
   color.setRGB(view.getUint8(offset+9)/255,view.getUint8(offset+10)/255,
     view.getUint8(offset+11)/255,three.SRGBColorSpace).toArray(colors,vertex*3);
 }
 for(let i=0;i<indicesCount;i++)indices[i]=view.getUint16(indexOffset+i*2,true);
 const geometry=new three.BufferGeometry();
 geometry.setAttribute("position",new three.BufferAttribute(positions,3));
 geometry.setAttribute("normal",new three.BufferAttribute(normals,3));
 geometry.setAttribute("color",new three.BufferAttribute(colors,3));
 geometry.setIndex(new three.BufferAttribute(indices,1));
 return {geometry,nextOffset};
}

async function loadTurbineGeometry(three){
 const compressed=Uint8Array.from(atob(TURBINE_MODEL),character=>character.charCodeAt(0));
 const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip"));
 const view=new DataView(await new Response(stream).arrayBuffer());
 const hub=new three.Vector3(view.getInt16(0,true)/200,view.getInt16(2,true)/200,view.getInt16(4,true)/200);
 const body=readTurbineMesh(three,view,6);
 const rotor=readTurbineMesh(three,view,body.nextOffset);
 if(rotor.nextOffset!==view.byteLength)throw Error("Invalid turbine model length");
 rotor.geometry.computeBoundingSphere();
 // Keep the sphere valid at every angle around the hub.
 const sphere=rotor.geometry.boundingSphere;
 sphere.radius+=sphere.center.length();
 sphere.center.set(0,0,0);
 return {hub,body:body.geometry,rotor:rotor.geometry};
}

function createTurbineModels(map,features,isVisible,geometry,three){
 const goldenAngle=Math.PI*(3-Math.sqrt(5));
 const locations=features.map((feature,index)=>{
   const coordinates=feature.geometry.coordinates;
   const anchor=maplibregl.MercatorCoordinate.fromLngLat(coordinates);
   return {feature,coordinates,anchor,scale:anchor.meterInMercatorCoordinateUnits(),
     rotorAngle:((index+1)*goldenAngle)%(2*Math.PI)};
 });
 const origin=locations[0].anchor;
 const originMatrix=new three.Matrix4().makeTranslation(origin.x,origin.y,0);
 const camera=new three.Camera();
 const instance=new three.Matrix4(),size=new three.Vector3(),ray=new three.Raycaster();
 const displayed=[];
 const rotorSpeed=2*Math.PI*ROTOR_RPM/60000;
 let renderer,scene,material,meshes=[],dirty=true,rendered=false,repaintTimer=0;

 function refreshInstances(){
   const bounds=map.getBounds();
   // Include turbines just outside the ground bounds whose blades can enter the view.
   const margin=0.005;
   const west=bounds.getWest()-margin,east=bounds.getEast()+margin;
   const south=bounds.getSouth()-margin,north=bounds.getNorth()+margin;
   displayed.length=0;
   for(const location of locations){
     const {feature,coordinates,anchor,scale,rotorAngle}=location;
     const [longitude,latitude]=coordinates;
     if(!isVisible(feature)||longitude<west||longitude>east||latitude<south||latitude>north)continue;
     const elevation=map.queryTerrainElevation(coordinates);
     const x=anchor.x-origin.x,y=anchor.y-origin.y,z=Number.isFinite(elevation)?elevation*scale:0;
     instance.makeScale(scale,scale,scale);
     instance.setPosition(x,y,z);
     meshes[0].setMatrixAt(displayed.length,instance);
     displayed.push({feature,scale,rotorAngle,
       x:x+geometry.hub.x*scale,y:y+geometry.hub.y*scale,z:z+geometry.hub.z*scale});
   }
   meshes[0].count=displayed.length;
   meshes[0].instanceMatrix.needsUpdate=true;
   meshes[0].computeBoundingSphere();
   meshes[1].count=displayed.length;
   dirty=false;
 }
 function turnRotors(now){
   const phase=(now*rotorSpeed)%(2*Math.PI);
   const rotor=meshes[1];
   for(let index=0;index<displayed.length;index++){
     const {scale,rotorAngle,x,y,z}=displayed[index];
     // Looking from the front, the up vector turns towards screen right.
     instance.makeRotationY(-rotorAngle-phase).scale(size.setScalar(scale));
     instance.setPosition(x,y,z);
     rotor.setMatrixAt(index,instance);
   }
   rotor.instanceMatrix.needsUpdate=true;
 }
 function animateVisibleRotors(){
   if(repaintTimer)return;
   repaintTimer=window.setTimeout(()=>{
     repaintTimer=0;
     if(window.wxMode==="3d"&&map.getZoom()>=DETAIL_ZOOM&&displayed.length)
       map.triggerRepaint();
   },1000/30);
 }
 function invalidate(){
   dirty=true;
 }
 function pick(point){
   if(!rendered||!displayed.length||window.wxMode!=="3d"||map.getZoom()<DETAIL_ZOOM)return;
   const canvas=map.getCanvas();
   const x=2*point.x/canvas.clientWidth-1,y=1-2*point.y/canvas.clientHeight;
   const inverse=camera.projectionMatrixInverse;
   const start=ray.ray.origin.set(x,y,-1).applyMatrix4(inverse);
   ray.ray.direction.set(x,y,0).applyMatrix4(inverse).sub(start).normalize();
   const hit=ray.intersectObjects(meshes,false)[0];
   return hit&&displayed[hit.instanceId]?.feature;
 }
 const layer={
   id:MODEL_LAYER,type:"custom",renderingMode:"3d",
   onAdd(map,gl){
     renderer=new three.WebGLRenderer({canvas:map.getCanvas(),context:gl});
     renderer.autoClear=false;
     scene=new three.Scene();
     scene.add(new three.AmbientLight(0xffffff,1.55));
     const daylight=new three.DirectionalLight(0xffffff,1.6);
     daylight.position.set(-1,1,2);
     scene.add(daylight);
     material=new three.MeshLambertMaterial({vertexColors:true,side:three.DoubleSide});
     meshes=[geometry.body,geometry.rotor].map(part=>new three.InstancedMesh(part,material,locations.length));
     for(const mesh of meshes){
       mesh.instanceMatrix.setUsage(three.DynamicDrawUsage);
       mesh.count=0;
       scene.add(mesh);
     }
     invalidate();
   },
   render(gl,matrix){
     rendered=false;
     if(!renderer||window.wxMode!=="3d"||map.getZoom()<DETAIL_ZOOM)return;
     const updateBounds=dirty;
     if(updateBounds)refreshInstances();
     if(!displayed.length)return;
     turnRotors(performance.now());
     if(updateBounds)meshes[1].computeBoundingSphere();
     camera.projectionMatrix.fromArray(matrix).multiply(originMatrix);
     camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
     renderer.resetState();
     renderer.render(scene,camera);
     rendered=true;
     animateVisibleRotors();
   },
   onRemove(){
     window.clearTimeout(repaintTimer);
     repaintTimer=0;
     for(const mesh of meshes)mesh.dispose();
     material?.dispose();
     geometry.body.dispose();
     geometry.rotor.dispose();
     renderer?.dispose();
     meshes=[];
     renderer=scene=material=null;
     rendered=false;
   }
 };
 return {layer,invalidate,pick};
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
 let catalogsReady=false,models=null,loadingModels=false,modelFailed=false;

 function setVisibility(id,shown){
   const visibility=shown?"visible":"none";
   if(m.getLayer(id)&&m.getLayoutProperty(id,"visibility")!==visibility)
     m.setLayoutProperty(id,"visibility",visibility);
 }
 function refreshModels(){
   if(!models)return;
   models.invalidate();
   m.triggerRepaint();
 }

 const projectFilter=()=>["in",["get","project_id"],["literal",[...visible]]];
 function syncProjectVisibility(){
   const filter=projectFilter();
   for(const id of MARKER_LAYERS)if(m.getLayer(id))m.setFilter(id,filter);
   projectToggle.box.checked=projects.size>0&&visible.size===projects.size;
   projectToggle.box.indeterminate=visible.size>0&&visible.size<projects.size;
   refreshModels();
   popup?.remove();
 }
 function syncExistingVisibility(){
   setVisibility(EXISTING_LAYER,existingToggle.box.checked);
   setVisibility(EXISTING_STYLED,existingToggle.box.checked&&!m.getLayer(MODEL_LAYER));
   refreshModels();
   popup?.remove();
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
 function sync3D(){
   if(!catalogsReady||!m.getStyle())return;
   const mode3D=window.wxMode==="3d",three=window.THREE;
   const detailed=mode3D&&m.getZoom()>=DETAIL_ZOOM;
   if(detailed&&three&&!models&&!loadingModels&&!modelFailed){
     const features=[...(data?.features||[]),...(existingData?.features||[])];
     if(!features.length)return;
     const isVisible=feature=>projects.has(feature.properties.project_id)?
       visible.has(feature.properties.project_id):existingToggle.box.checked;
     loadingModels=true;
     loadTurbineGeometry(three).then(geometry=>{
       models=createTurbineModels(m,features,isVisible,geometry,three);
       sync3D();
     }).catch(error=>{
       modelFailed=true;
       console.warn("Via Eolica 3D turbine geometry",error);
     }).finally(()=>{loadingModels=false;});
   }
   if(detailed&&models&&!modelFailed&&!m.getLayer(MODEL_LAYER)){
     try{m.addLayer(models.layer);}
     catch(error){
       if(m.getLayer(MODEL_LAYER))m.removeLayer(MODEL_LAYER);
       modelFailed=true;
       console.warn("Via Eolica 3D turbines",error);
     }
   }
   if(!mode3D&&m.getLayer(MODEL_LAYER))m.removeLayer(MODEL_LAYER);
   const hasModels=Boolean(m.getLayer(MODEL_LAYER));
   setVisibility(STYLED_LAYER,!hasModels);
   setVisibility(EXISTING_STYLED,existingToggle.box.checked&&!hasModels);
   if(!turbineStyle){
     for(const id of [LAYER,EXISTING_LAYER])
       if(m.getLayer(id))m.setLayerZoomRange(id,0,hasModels?DETAIL_ZOOM:24);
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
   sync3D();
 }
 m.on("style.load",restore);
 m.once("load",restore);
 m.on("terrain",()=>{refreshModels();sync3D();});
 m.on("zoomend",sync3D);
 m.on("move",()=>models?.invalidate());
 m.on("sourcedata",event=>{if(event.sourceId==="dem")models?.invalidate();});
 window.vePickWindTurbine3D=point=>models?.pick(point);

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
   const modelHit=window.vePickWindTurbine3D(event.point);
   const layers=[...MARKER_LAYERS,...EXISTING_LAYERS].filter(id=>m.getLayer(id)&&m.getLayoutProperty(id,"visibility")!=="none");
   const hits=modelHit||!layers.length?[]:m.queryRenderedFeatures(event.point,{layers});
   const point=modelHit||hits.find(f=>MARKER_LAYERS.includes(f.layer.id))||hits[0];
   if(!point)return;
   if(modelHit)event.veWindTurbine=true;
   const p=point.properties,box=document.createElement("div"),heading=document.createElement("strong");
   const project=projects.get(p.project_id);
   box.className="ve-wind-turbine-popup";
   if(project){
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
     if(Number(p.height_m)>0)detail(box,(p.height_typical?"Типична височина (ориентировъчна): ~":"Височина по източника: ")+p.height_m+" м");
     detail(box,"Картографиран съществуващ ветрогенератор; статусът не е официално потвърден.");
     if(existingMeta.source_date)detail(box,"Данни от "+dateLabel(existingMeta.source_date));
     reference(box,"OpenStreetMap · източник и лиценз","https://www.openstreetmap.org/copyright");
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
 const existingRequest=loadJson(EXISTING_DATA).then(catalog=>{
   if(catalog.type!=="FeatureCollection"||!catalog.features?.length)throw Error("Невалидни данни за съществуващите ветрогенератори.");
   existingMeta=catalog.metadata||{};
   existingData=prepareFeatures(catalog.features);
   existingToggle.label.textContent="Съществуващи ветрогенератори · "+catalog.features.length;
   if(existingMeta.source_date)note.textContent+=" Данни от "+dateLabel(existingMeta.source_date)+".";
   restore();
 }).catch(error=>{existing.status.textContent="Данните за съществуващите турбини не се заредиха.";console.error("Via Eolica existing turbines",error);});
 const projectRequest=loadJson(DATA).then(catalog=>{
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
 Promise.all([existingRequest,projectRequest]).then(()=>{catalogsReady=true;sync3D();});
}
// Original supplied WebP, embedded so the marker loads with this script.
const TURBINE_WEBP=[
 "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",
].join("");

// Assembled from Base_04(1).dae and Blade_04(1).dae in their authored units.
// Gzip layout: XYZ hub position, then a tower mesh and a hub-centred rotor mesh.
// Each mesh has uint16 vertex and face counts, 12 bytes per colored vertex and uint16 indices.
// Positions use signed 5 mm units. Normals are signed bytes and colors are sRGB bytes.
const TURBINE_MODEL=[
 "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",
 "9DtIXrM/ZOY5Z3BpoduZmeecsbWE7iNmnmf4LA33KTP3O5+94TmHmeOEz+rwnMPMMcZne3jOYeaY5LNAPM8wcwzz2SGeZ5g55t+soriBxWpfHc4/vvWM1Lee",
 "nfrCjK+k0M+Ns7B+lqjPy1l+Nbf74Xg0fM1ic5ZPzZN+OB71uTXHnDMca+VRc7IfjkfFk7KwOXM42fJPsT47zSpzmpVHrSO+7nfFps7vW9el1ik/nK8M32TO",
 "3Vn5Z2dpn4TFpg3VGuqHc7hpE3NWUK3Lvh6DzBOsPGp998M53LSJyT/F8qu9hB/O4aZNclls/O9b9VR7Gz+cw+04SbN+Nxlo/VZic1oWxr3n3r0p/ZtFyAM1",
 "h2dOQk6zuEGWz5p4/s/vJr45G2B4YNb41zwwKyet/EmrnKRVftL63qR1NiB83mXzbdZzQsPT6V6en9XMoGc15lmWYaGZnyGoZ1Z/W5ypeYpV5mS0Vbr1zCpd",
 "P6e6ZvE/midgXKRbz6zSredU6fqZ0t8WmzqPsfLzMz3zbErx6Cz5XcufzeK45lHWtY+y8s+0/DOttpppfXaGVeZMqz7T6XmReU6Ybj0nNO2Zy2JTDj9TUm2b",
 "22JT5iTEQ7r1bDDdeh5o2tZ8drzlH2d9Lz9DU+2Zw+KbLI5b9ZdraIsWeXX9mfl6Oz+cS7dJz9I5wLw363l3Dt1uffNmJz+dY7klu27bfqmbwbxPY+b273uJ",
 "8/Pv0dl1DPc4zGXKvY1i2f69T2Wn+sg4eW0D10fui15bn0vH8zNz8+i4LT8iH12XXAefmZNHx23mgAKUR67F5SgPx+3u0fkoD50HoDwcqwsW5KV2ln7Ow7E6",
 "fnMuakNZPufh+BxyNCeY95PMHIcDLucgP53ZuCKZ9+39nRw6PrPwzTl0PA/Iz5/lsxycR7b/0LI5dfwPvScXsdzPT6yXR/f7xLp5dGwsbnWLjp+vuhegPLLf",
 "F7fKp2PP7Xsr5ZH7vQPdC+hYrfJGfspD5y4oD+/tK5Of9/AcJ7xn5vYZHphnmMMC89xSsnpuKfOoZ5tDA/MMU7J6hjkiMM/qRwRRi2MWm2f1/L2KzbN6roNi",
 "86yev5d5SGCesQ+x/IMD86x+UGCe1WdY+Qda+Qda5Q8IzLP6/oF5Vt8/MM/qk4F5Vp8MUpY/bvkdze8GrnXt5hmyZPUMmevPz3uHBObZL187P9+WrJ51y2tX",
 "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",
 "FkIxl8l/R5vLYebPMnN9mPmzzFx/Zu53Zr5eZo4NZm4fZo4BZm5PZo4BZm5/Zo4BZu4vZo4BZu5rZo5nZo4NZp5DmDm2mXmeYeY5hPlVcU48nzox/RH5/1kR",
 "O8TDqW/mNQIvArdJbZtXR/49IOTpldozvbrmym136Dw1n9+oyynZ9nNdzj3PL5f/Ph88JrVq7v3y3ywhz+zUxmllNNd55YjO06DVQfAQsUCUSh1Y1hy8Cdwo",
 "tf7jxzXXe2qNzlOuyUL570tRzuOpyzMagmuhnDKpi/Obay7Q0uS55eUV8t9Li0D0SZ2cXJv+jVkgxqf2T66suUL7PTpP8fabZH+hnO2pJXNuo39jdg6xv3pq",
 "fu1v1vqC9j/R7hL9G7YFiNOlSytpbtp0n/x73yhzRWrbe6U01+xwXP4tdZGB2Nu37kXwQfBDqdXrGml+ov5ynadS/dngR1FmjtSFT9I139Z4Fv0bsHOibkrM",
 "aEK8QxRLifktDbecb/K8vIzGRSA6pa5MeVxz3lfXaObYwMjRcX44ZfzcPsxLUoa5DZmHpwzz9TK/njKcG/6tIc8Cq/ESIM/mkIvCvyvkcuCDIdcAf59S8U9/",
 "RoC4DvhK6K8PDkKuC84lzHepcVcTXDjkCuCywtS5Ych3gauEfAu4phqn4IdDTk+Z+l8Gbwv5W/DukPeDD4e8DXxGzzmm/hvAV0P/OnDEKl/VeSM4b8jbwcVC",
 "PgC+X5h2VvU/Ba4a8q/gh4Tpr87C9Jdi2b8ZwvSvYhkbE4SJB8UyTqZm5aSVJ2l9NmmVmbS+K2nVIWnVLWldS9Lql6TV/knrupLW9SatNklabZi02i1ptWfS",
 "avOk1S9Jq1+SVt8lrX5PWv2btPo9acVD0ortpDUWklZcJa14S1oxmbTiNmnFbdKK7aQ1FpJW/CetcZG0xk7SGndJa3wlrXGXtMZp0hrLSWuMJ62xn7TmhKQ1",
 "VyStOUTHg+JwniG+ivlKCP7/bewTcqVdOdX4+f9Twv60dpI9Z4HYmJqztKDm1k1/0Ne1blI+zfU7/kxrawb21PM/r6a55SM75d/XEy8JJ7V7j9wTngaXSy3f",
 "/bTmRlU+0nmqVJb7mYaI2mvBj+s7aL6j3nt0LQuEmxKfvGy48Qz57/lTtAbROrUlRWsTrVPsv0xrE/sv0poVtsmUBoZfXaX7d+0k09ePdjSxsW7Sz+F6VEGs",
 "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",
 "o10P/i27GcV5yDPbc96k/p15TjPrc7lkP3KW64FZhcsu9eysk+su9SN5vTjOaRSr+lSs6lOxOqZi9VuKVR4Uq7wpVnlWrMqiWJVRsSq7YlUnilW9KVb15kzT",
 "gdOoOnceM4qPqdrImQfZds68yTZ15lm2tbMsUg/OMko9OMsu+5SzTmRfc9aV1JIzzVxOozSpWGn1q7fzWcPKrrS9qZfJmld21RdWtnLjPqLsqu8kh3lyn1J2",
 "1deSfNy4Dyq76ptJORbus87jyL6c/NST+7jzd2XfX3nBjccEZz7lWLHlsOAxxFkuOf44yyvHGdf2/efwu8wtouTzZodsHqKp2abTdua/T8gF6JFF2809pZ7x",
 "JcyFSfK6rB/ONa/aM+i8rzgwycpatdB6iGIrrYe0QdkxFhl5zEk2H3pH0kN8bxt54Sjzl63kc4Nb7Fnmn7ZeX51nPvJua3CK/ab5wNZ8zQPmSzNqcl8Ionsc",
 "U+x/mZ72GkteMD9cUIXTPKf7HUrPf92czNyh/kbW80kh3wn9yVZHtDFPlkxne0exlu0dK65lbZ9u8AHVW2fU29mWE5nbXdzCaV69sYk1f+GNd+i8OVyEmVeH",
 "vcnc+NsfOE2rQ99wX7j5fg86j88QpfYH0a8y11x/mtPU/+wY95Gns5oxh626zH0hPzaU5hJJ4rI9J6Ya272T09jul/KY+4tO6z8+9qXic7tay1V2O60FKbta",
 "11X9zp/Os03sseJDe3DMM7Zn0TlX2Z+lBLM+X5l9h/QTLV61B8Wks/2/lXXY/jwlhNpxrPC0hy18yvx0cRhpo5/409Z+0mXmM5ubkZbaQ0tDuh9n3vtrN3qn",
 "u4742vZe3UPMn99+Q64vleSa160XDw1nbvmGvNj4rCwf+mnT/lPmv8/IRbSt+ffMAyW5yUHMvrHP5fPe+dfM+SV5tKah2IfWOl4WPjRHl9Ub/xvzrW3ynfGV",
 "mGutsL6Mc2euvEjOeUaWxpmvl7nR/TjFpXQPblXRFmxb6B6cYivdp0uxDxcPbEExL5ifp0jNL8zPMJ+WvFham7nKfPlezNP8K2b7EjUPV6zm4WPzNeFT+nht",
 "K+Zq0+X3fIJs+ea+sh969mB+86jUm267YF4oOzWhOXPkVjnnPGZdZ3a2PlhQmbnmEjlH3VRWXVSxd8z/mPmk9zSq215o0xa/7GL+p/cImstNFS9stbf8znxv",
 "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",
 "8zv5G9jFk9/azVPc2sNT1trLU8Xax+NlBfBUsvbzlLQC+Us5QMxrBZEPErNbh8gZiSmtwzwprSM8tnWUR1jHeBJYx3l+m9vQ8Nt0VCTin1fbGSYqdhBzsruj",
 "o7iroKyroIqrwMtVUMlVUB4F5dGwHw2B5LwoKMz+QaCMaHCUZHT3T+nub7v7C3f/BOx8wgq2QqwT1klyKDkEFObiECscHEF1iiocdNrF4VYkOIrqFOgM6Cz4",
 "HJWDz1OdA10AXQRforoAinbxBesy+ArVVarLoGsuvmxdB9+gukl1HXTLxdet2+A7VHepboPuufi2dR/8gOoh1X3QI/BjKgc/oXoMegp65uKnVgz4OVUM+AU4",
 "lioG9BL0CvwS/Np6A44FO+g1+I1liUVmMrGc37wOmgdWVJZIJuaZWcQaftsqkDc4CZUSWYS3WUVs4hdsElEFXF+koEoCmgjewS/VFKK+mGgOFbv5dZoCNArs",
 "RZVCDBWjTF8RyK9QL9BQcH8qL+Erhpo7xV5+g/YHDQT7UPUXO8VAc7fYxu9UH9Bw8HYqH7FbDDf3ig383t0OGgM+RrVdjOE/aewV/vxuPib2ivFmgDhBdUwE",
 "gKeaR8AnwFPNQLGY3+JHRCB4lnmIysGzTOe/qzmfX/tB4PnwQVRvrXfWe+ut9YH8kfze+mR9tuJ4voDirHhyvPXVjd/I36zvbvxB/mH9dOMv8i/rtxv/kP9Y",
 "f934j/zPSmA7MaGdwE5oJ3JjYnJi2+NGjazZwo06Wbcl8YNl2O8sZX9Ej7Lf8x/uLdu0bTsJI6mdjJHcTsFIaadipCamttPYaRnp7PSMDHZGRiY7MyOLnZWR",
 "zc7OyGHnZOSyczPy2HkZ+ez8jAJ2QUYhYiG7sF2EUdQuxihul2AY6ClBVLajw3J1JGMkRUMyV4mjI5WrIK2rIL2rIKOrILOrICu7l+RxdORk5EBDTleJoyOv",
 "q6MgowC7F2T/YuSi7F6M/UvZpe0ydlmig8qBy9sV7IqMSsSKxMqMKsTKxKqMasSqxOoML2J1Yg1GTWINYi1GbWItYh1GXWIdYj1GfWI9YgNGQ2IDYiNGY2Ij",
 "YhO7KaOx3QxFpVDTHD1liC14WtqteFrbbXja2u142tsdeDranXg62p15uthdebrZ3Xl62D15etm9efrYfXn62f15BtgDeQbZg3mG2EN5htnDeUbYI3lG2P/x",
 "jLJH84yxx/KMQ8049DRDQ3NXRUtUtEaDo6M9OjoQnf07uvt3cffv5u7fw92/l7t/H3s8cTwq+qHB0TEIHYOJjoohqBjG7o6OUa6CMa6CcSiYwI4T7Un2ZHsK",
 "uSUqJoGmwremmgY/Cb657Q03xZ4OP4OZmfDT4Jrj41TYWbBt4Wcz4/DlOO9Z8HPsufAz4Ocx4w3rAzfdng/fnpkF8LPhSuPBHNiF8L7MLIJfAF/W9oObby+G",
 "7Qi/hJkFcGXRvhB2KfwyZpbDL4EfZ6+AW2z7w66EX8XMErhxdLsUdjVsF/g1zDj8GHstnL+9Dn49Mxvg18CNwaPVsBthu8FvYsbhR9mb4dbZW+C3MrMNfhPc",
 "KJzdCLsdtgf8DmYcfoS9E26LvQt+NzN74HfAjbD3wu+y98H2gg9gZgfcCM5pO+x++EBmDsAHwA+zg+D22Qdh+8AfYiYAbhhnux/2MPwRZo7CH7KPMTME9jj8",
 "EW5FH/sEMw4/hBtxGD4Yvh8zIfAn4AfZJ+GO26HwYcyEw4fADeImBcNGwA6Aj2AmBHySKhQcYZ+yT9uRxEg7CnSGfJbKweeozoLOgy6AL1I5+BJVNNV50GUX",
 "n7evgK9SXaO6Arru4iv2DfBNqmugW+DbVLfAd0B3wfeoHHyf6h7oAeihix/Yj8CPqR6Bn4CeuviJ/cyOAT8mP7Gfg19QPQPF2i/BMeBY+xX4NdUr8Bv7Lfgl",
 "+I39zn4Pfkt+Y38Af6R6B/pkfwa/J3+w48BxVJ9cFCpDpB83M0T6cN9CpYNOgMNlqFzBDT8hvblX4eAT8gz4lAyXa+0zMgC8mWotfzUBcqIdKU/JzSBf8E6q",
 "zfxV+soJ3I1IuZO/Sl85WB6TkXIveLCcwQ04Bh4sm4KPMBPEX2FTOZezPgKeC24oD0lmwA2lLyd6COwLLidP2kHM+drl5DLOOoh6GXgleKXz/50NLiOPgKnt",
 "MnI9d2aJXEkuIyvAj5RLwBXkVu7kSOqt4Eoy0G4sR8JVkru5242pd4Mby/8B0xaEMHq/AQA=",
].join("");

if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);
else init();
})();
