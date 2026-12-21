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
 "5bxltRLBOnSwsE9TTrJdspzPyH6X+nSwsEvNSLtkqVWpDTnncWapN7mPZKlhqQ05L3JmqSW5j2SpbakNOVd0ZqkluU85+/+6E34htSHnmc4stST3kSz9S2pD",
 "zlGdWWpJ7iNZ+qnUhpzrOrPUktxHspwnS21I33ewsEstSbtkOd+W2pBjiIOFXWpJ2iXLubrUhhyLHCzsUkvSLlnO+aU25JjmYGGXWpJ2yfLaQWpDjo0OFnap",
 "JWmXvF0LNT+3xOf50/+gCjI7aavKi2dLkrQA2PeNdmP79MwzvP9Cz3Tep98WUc7rWjszxXXuDXfmpQ0LxP8aVF3xt9u6NmIeefQ6cSvw2putmD9tIJ7hPKWF",
 "4W8jVrswn5xWQtwL/OFQd+bvfiig32HppqJ0SVnPfDxIPLfzmeaCsj2YrzHXXmSCJymVsU83cx3zEW0S1SUS+2w+4Ms8tpf4/dpMlGGT++8TCpnf2yDa5HOt",
 "Mfjbn7KZPxrsQ8cMxDE7Zn/FfMJHrOcMVzINRYm4spn5ZFOxhjZOzTI6aZdmVmBuvvINeKIi/tdgJ6+vmP/O/Yz26Yu2+vmn+swDBt/iMvwxsZC5+3pRzj5a",
 "EPjanBLmxstE224Gp7gGJ2jMLxaYVMd22Ofn7RnMAz72o31mYZ8+Y9yZf/tatn8j0f5Bov0/ofaU/w9ypNKAebjSCRzRdDM92xDB9p5KP3Bzeraqm9KT7a2U",
 "EeBag36gsXoI20OUcczBtI/jf2ROcOKRzM9tZfu/sJXtf8lWdszzTvYjtrIyHLT1Y/7JVlbmnbZOzNtsZXXcZGvE/I3NuR1cmAcruUZZ3R+Bmx/eSXV/bpTV",
 "/Rpzc+WuUVb3c0ZZ3a85/S/VM0582Sirb9k+z21lf3vJVnbM8077HLGVleGg7ZFRVveyMu+0ZRpldXdxqrvOvM6p7g62Ou1jdWorq1NbWZ2OaXX6LqtTGaxO",
 "ZbM6ldnqVBerUx2tTnW3OrWJ1andrE7tZnVqW6tTm1ud+sLq1EdWp76zcp9e6jHcqa+tThqwOvmI1Uk/ViddWZ30ZnXSodVJn1Yn3Vqd9Gx10rzVSfNWJ7+w",
 "OvmL1cmPrE7+ZXXyOyv743+7hzr5qZX99xI9D+nwayv7+8krY53GASuPFcdTxPjcRCswPrc8iXZjrp5YSGP1dIy9R9Z5MneblCf+Z54abPb2mnban3l1O3EO",
 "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",
 "JfS7lXJhaJPKkzsypyadEBr29TFHFZ7y+5K5fcZUGgPzjPDiFn+OZL7YWfw+pW+l7ubWnOK4XGbXGHE9O7JSZ/NITjb1qWQf6uv2lSJNa45Bc13JOs2Bwyv1",
 "NIfnqLSuJdlG61qGf7DZI7+9/1TmU+lfUh2jUUevFc2Yc2eJ/y/ws0c/c1lh3pxrzJ7L6D2WOBe0LnAnDUsuIG2Pgk/1ySuKyWIuF+fLGggZ3435+cYjtNax",
 "12ha8nrefeaKS4TOp1SKMK/kyHUkyXIdqTzq2C7HJdaducQq5jlzKrUy/8u5sftn5oaDhFbXenQwPyl8Re+YlRxI75Vd5BFuRhYmf/ATc5Xvxe+1P/cINjsX",
 "3j2bxFynzWSakzw0vItr0ztmJT+g99Au8jxvvCgKWFyTOS3qIc3Njhn7izyo7pLzqU3e8TxszCsqofUuyS5yvcvzlNG2qID8WrI7+XW2xzWjqLAg/iWz+8JK",
 "NIY8MY4X5iY+YfaKrk511FHH9GW3mP3n1Kc6+qOOKUn/MAdN7kA+7g0fb7J3IPPV/ntoTCsxPiyU1wWS5fVCVKXG5pOcU/5fMrdPF1qKwBzAu8B3cW3mrKgH",
 "4p1FGIsa5uUueMHslSB8szSwuxmc4x7vx1ywMIM0lmssK8xa/IDZN0ocsy7OuW/yA79owfxqhpgfVvGpYd7Nr7ElkvnRaLE2WMmnsnktv/nT6cyXqq2ifXyw",
 "T/XRPZmfbDlI5/RXRvfC5OkXmausakFznsuGWZC94BWzT0IgzW3+NS4V0Ct/7GwhX0vyuWZsKnCjvpNcSH06y+eRMc5ulyztg31eGq0L5HglWY5XET75hneB",
 "9/wazDmLHlHdddQ9YFZT5rQVV0jz4dD8vU+OMId/043GfBVjfsjKxszPZwpffh3Y2TSzPcl/JeeR/6b53DPqFKZFPWIOWCzK0B7nDv+8lzOvMFdaKcrwMDDC",
 "fJntTz4rOZ18uRnOHWreg5EHmWtvE23eyL+aWZJ77eQm5sYR42ifytjnxVenmIM/a0/nsnyjUn55mhNKzqS54ln/dCMvzzPOhzkvJpvO3S+Ni3ka3VeSbNJ9",
 "pbX+KQbO4zQvlWyjeel8/wxjTl5+YjKzR3QVGrsMo09eLs1vJXvR/La9f3nUPXvxf8w+UbVojKqOMer13LvMFZfWIc27C/3TuUayF52DbgW2Mh9kV02KYH42",
 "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",
 "GPM5OBZ8lX/Xx4LD1UvwCzPWDFevzJfmFX4PvAL78xvhpfnafGX6qzfmBarX5hvwEvWWysFL1DvzEr8q3prvwMPVeyoHD1cfzHP88nhvfgDX5bfPORfXVR/N",
 "T2Yg+CPYi9+GgeoT2EtZ6rO5ysWWijPHsfLZjAM/M75QOfiZEW8259f5FzMK9Mz4SvXF/GbGU2fiP019NR8a38DfzUwu/sHaC1a+g59Q/aT6bv4wnxi/zF/g",
 "n6AX4Hfo+m3+Mf+a/8C/zQTWP3BC64OZyPptJrb+wL9hJYH11/RYDv+RFQ0+sfUGVsB5LN36aEorkWWwkth6xRsCVrm8aUnLgjfghWXDKSsJfBwrSeEtKxaP",
 "bdhk8KYVZyaHt6wU8LaVEi6ZlQo2Hj41Kyms59xVStg08MmteDMtfAorneXcbUrY9PBp4b+ZqWEzwKe0MsKltzJZmVn5ZqazssC/4OvICJvV5b/hTgb4bFZ2",
 "VjLC5oDPycoPM4uVC/4lX012+Nys/DJzwuey8sDnZSU7bD6Xz887BeBzwb/meyoIn9v6Cf/LLGAVYiWvVZiVIvAFre/wP+GLsvLaLGy9hS9oFYMvbuW3SsAX",
 "4OmS8KWsIvBf4b+bJazSrLw1S1rv4YtZZeDLWsWtcvAl4Epa5a1SsBWsL/BfzXJWRVbem+WtSnBlrMrwVayyVlX4cvCVrE9mZfhq1mf4L2ZVqzorn+C9eLaa",
 "VQPey6pCrs47n8CfzRrw1a2aVi2rtlWHWNOqy6xt1bPqWw0YDUENrEbkRlZjNzYhN7GaurEZuZnV3I0tyC2slm5sRW5ltXZjG3Ibq60b25HbWe3d2IHcwero",
 "xk7kTlZnN3Yhd7G6EutY3VBUFzXdrR5WT6uX1ZvZh1EXpi+rdax+5P7E/tYAayBzkDWYOcQayhxmDWeOsEYy/7NGMUdbY6yxxHHWeNA4a4I1kTnJmmxNIU4l",
 "TrWmWd7M6dYM5kxrFnO2NYfZk9gTHT3QMJfhqOmDjt6c3g0VA8kDOH0g5w8lD+H0oZw/kjzCmkd2NMxzVYwFjUHDWDRMJE9AwUTmJBRMcRV4uwpmuApmuQoy",
 "Wz589Zmt+WQfawF4oeVrLWL6ERcRFzOXEBcTlzKXEZcSlzNXEJcTVzJXEVcSVzPXEFcT1zLXEdcS1zM3ENcTNzI3ETcSNzO3EDcTt1rbmFv4K5nv/jUu4G94",
 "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",
].join("");

if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);
else init();
})();
