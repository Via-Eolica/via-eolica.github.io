/* Via Eolica — instanced COLLADA-derived turbine models in the common 3D map.
 * Original Base_04.dae and Blade_04.dae converted offline to indexed triangles.
 * All dimensions are metres above local terrain; no turbine orientation data.
 */
(function(){
"use strict";
const ID="ve-wind-3d-models", DETAIL_ZOOM=12.5;
const ASSET="data/models/wind-turbine-04.json.gz?v=1";
// Reference configuration from settings.qto3settings: Blade_04 is placed
// 180 m above DEM-FOREST, with tower yaw -270°. It is an illustrative scene,
// not a technical specification for all projects.
const SCENE_REFERENCE_HUB=180,SCENE_REFERENCE_RD=185;
const positive=v=>Number.isFinite(Number(v))&&Number(v)>0?Number(v):null;
function dimensions(feature,existing,asset){
 const p=feature.properties||{};
 const suppliedRD=positive(p.rotor_diameter_m)||positive(p.rd_m);
 const rd=suppliedRD||(existing?90:185);
 const suppliedHub=positive(p.hub_height_m);
 const suppliedTip=positive(p.tip_height_m)||positive(p.height_m);
 // Upstream obstacle height is maximum blade-tip height, not hub height.
 // Absent heights use the supplied 3D model's proportions, not a purported
 // engineering specification. Keep each provenance flag separately.
 const validTip=suppliedTip!==null&&suppliedTip>rd/2;
 const hub=suppliedHub||(validTip?suppliedTip-rd/2:SCENE_REFERENCE_HUB*rd/SCENE_REFERENCE_RD);
 return {rd,hub,tip:hub+rd/2,rdEstimated:!suppliedRD,
   heightEstimated:!suppliedHub&&(!validTip||!!p.height_typical),
   modelHeight:!suppliedHub&&!validTip};
}
async function loadAsset(){
 const response=await fetch(ASSET);
 if(!response.ok)throw Error("HTTP "+response.status);
 const bytes=await response.arrayBuffer();
 const header=new Uint8Array(bytes,0,Math.min(2,bytes.byteLength));
 const asset=header[0]===0x1f&&header[1]===0x8b?
   await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).json():
   JSON.parse(new TextDecoder().decode(bytes));
 if(!positive(asset.reference_rd_m)||!positive(asset.reference_hub_m)||
    !["tower","nacelle","rotor"].every(k=>Array.isArray(asset[k])&&asset[k].length))throw Error("Invalid turbine mesh");
 return asset;
}
function create(map,{entries,onState}){
 const T=window.THREE;
 if(!T||!window.DecompressionStream)return null;
 let asset=null,loading=false,failed=false,ready=false,active=false,scheduled=false,dirty=true;
 let scene,renderer,camera,geometryParts=[],instances=[],records=[],origin=null,projection=null;
 let lastMode=false;
 const wanted=()=>window.wxMode==="3d"&&map.getZoom()>=DETAIL_ZOOM;
 const setActive=value=>{if(active!==value){active=value;onState(value);}};
 const dummy=new T.Object3D();
 const rotation=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,0,1),Math.PI/2);
 function clearInstances(){
   for(const mesh of instances){scene?.remove(mesh);mesh.dispose();}
   instances=[];records=[];origin=null;projection=null;
 }
 function makeGeometry(){
   for(const kind of ["tower","nacelle","rotor"]){
     for(const part of asset[kind]){
       const geom=new T.BufferGeometry();
       geom.setAttribute("position",new T.Float32BufferAttribute(part.positions,3));
       geom.setIndex(part.indices);geom.computeVertexNormals();
       const color=new T.Color().setRGB(...part.color.map(v=>v/255),T.SRGBColorSpace);
       const material=new T.MeshLambertMaterial({color,side:T.DoubleSide});
       geometryParts.push({kind,geom,material});
     }
   }
 }
 function rebuild(){
   if(!ready||!wanted()){clearInstances();return;}
   clearInstances();
   const center=map.getCenter(),centerMerc=maplibregl.MercatorCoordinate.fromLngLat(center,0);
   const centerScale=centerMerc.meterInMercatorCoordinateUnits();
   origin=centerMerc;
   const bounds=map.getBounds(),pad=.025;
   const terrain=map.getTerrain?.();
   for(const entry of entries()){
     const co=entry.feature.geometry.coordinates;
     if(co[0]<bounds.getWest()-pad||co[0]>bounds.getEast()+pad||co[1]<bounds.getSouth()-pad||co[1]>bounds.getNorth()+pad)continue;
     const mc=maplibregl.MercatorCoordinate.fromLngLat(co,0);
     const metres=mc.meterInMercatorCoordinateUnits();
     // MapLibre 4.7.1 queryTerrainElevation returns the exaggerated terrain
     // elevation relative to the camera's terrain centre, matching customLayerMatrix.
     const el=terrain?map.queryTerrainElevation(co):0;
     if(!Number.isFinite(el))continue;
     const d=dimensions(entry.feature,entry.existing,asset);
     records.push({...entry,d,x:mc.x-origin.x,y:mc.y-origin.y,z:el*centerScale,metres});
   }
   for(const part of geometryParts){
     if(!records.length)break;
     const mesh=new T.InstancedMesh(part.geom,part.material,records.length);
     mesh.frustumCulled=false;
     for(let i=0;i<records.length;i++){
       const r=records[i],s=r.metres,k=r.d.rd/asset.reference_rd_m;
       dummy.position.set(r.x,r.y,r.z+(part.kind==="tower"?0:r.d.hub*s));
       dummy.quaternion.copy(rotation);
       dummy.scale.set(k*s,k*s,(part.kind==="tower"?r.d.hub/asset.reference_hub_m:k)*s);
       dummy.updateMatrix();
       mesh.setMatrixAt(i,dummy.matrix);
     }
     mesh.instanceMatrix.needsUpdate=true;scene.add(mesh);instances.push(mesh);
   }
   dirty=false;map.triggerRepaint();
 }
 const layer={
   id:ID,type:"custom",renderingMode:"3d",
   onAdd(m,gl){
     scene=new T.Scene();camera=new T.Camera();
     scene.add(new T.AmbientLight(0xffffff,1.2));
     const light=new T.DirectionalLight(0xffffff,1.5);light.position.set(-1,-1,2);scene.add(light);
     renderer=new T.WebGLRenderer({canvas:m.getCanvas(),context:gl,antialias:true});
     renderer.autoClear=false;
     makeGeometry();ready=true;rebuild();setActive(wanted());
   },
   render(gl,matrix){
     if(!wanted()||!ready||!origin||!records.length)return;
     camera.projectionMatrix.fromArray(matrix).multiply(new T.Matrix4().makeTranslation(origin.x,origin.y,0));
     projection=camera.projectionMatrix.clone();
     renderer.resetState();renderer.render(scene,camera);
   },
   onRemove(){
     setActive(false);ready=false;clearInstances();
     for(const part of geometryParts){part.geom.dispose();part.material.dispose();}
     geometryParts=[];renderer?.dispose();renderer=null;scene=null;dirty=true;
   }
 };
 function refresh(){
   scheduled=false;
   if(!wanted()){
     setActive(false);
     if(map.getLayer(ID))map.removeLayer(ID);
     return;
   }
   if(!asset){
     if(loading||failed)return;
     loading=true;
     loadAsset().then(a=>{asset=a;loading=false;schedule();}).catch(error=>{
       loading=false;failed=true;console.warn("Via Eolica: 3D turbine models unavailable; keeping 2D symbols",error);
     });
     return;
   }
   if(!map.getStyle())return;
   if(!map.getLayer(ID)){
     try{map.addLayer(layer);}
     catch(error){setActive(false);console.warn("Via Eolica: 3D turbine layer unavailable",error);return;}
   }else if(ready&&dirty)rebuild();
   setActive(ready&&wanted());
 }
 function schedule(){
   dirty=true;
   if(scheduled)return;
   scheduled=true;setTimeout(refresh,70);
 }
 // Render event catches the specific 2D/3D switch even before terrain has loaded.
 map.on("render",()=>{const mode=wanted();if(mode!==lastMode){lastMode=mode;schedule();}});
 map.on("move",schedule);map.on("moveend",schedule);
 map.on("terrain",schedule);map.on("style.load",schedule);
 map.on("sourcedata",e=>{if(e.sourceId===map.getTerrain?.()?.source)schedule();});
 function project(x,y,z){
   const v=new T.Vector4(x,y,z,1).applyMatrix4(projection);
   if(v.w<=0)return null;
   const canvas=map.getCanvas();
   return {x:(1+v.x/v.w)*canvas.clientWidth/2,y:(1-v.y/v.w)*canvas.clientHeight/2,depth:v.z/v.w};
 }
 function distance(p,a,b){
   if(!a||!b)return Infinity;
   const dx=b.x-a.x,dy=b.y-a.y,len=dx*dx+dy*dy;
   const u=len?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/len)):0;
   return Math.hypot(p.x-a.x-u*dx,p.y-a.y-u*dy);
 }
 function hit(point){
   if(!active||!wanted()||!projection||!point)return null;
   let best=null,score=Infinity;
   for(const r of records){
     const s=r.metres,rd=r.d.rd,hubZ=r.z+r.d.hub*s;
     const base=project(r.x,r.y,r.z),hub=project(r.x,r.y,hubZ);
     if(!base||!hub||hub.depth>1)continue;
     let d=distance(point,base,hub);
     for(const angle of [0,2*Math.PI/3,4*Math.PI/3]){
       const tip=project(r.x,r.y+Math.sin(angle)*rd*s/2,hubZ+Math.cos(angle)*rd*s/2);
       d=Math.min(d,distance(point,hub,tip));
     }
     if(d<=6&&d<score){score=d;best=r;}
   }
   return best;
 }
 return {update:schedule,hit,dimensions:(feature,existing)=>asset?dimensions(feature,existing,asset):null,
   // Diagnostics for integration tests without coupling to the renderer internals.
   status:()=>({ready,active,count:records.length,models:records.map(r=>({id:r.feature.id,...r.d}))})};
}
window.ViaWind3D={create,dimensions};
})();
