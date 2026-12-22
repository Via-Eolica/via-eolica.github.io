/* Meta/WRI CHMv2 canopy height, streamed from Taylor Geospatial's CORS COG mirror.
   3D symbols are centered on source raster pixels at native detail, not detected plants. */
(function(){
"use strict";
const ROOT="https://data.source.coop/tge-labs/meta-chm-v2/";
const R=20037508.342789244, WORLD=2*R, LIMIT=[22.2,41.0,28.8,44.4];
const ATTR='<a href="https://registry.opendata.aws/dataforgood-fb-forestsv2/" target="_blank" rel="noopener">Meta/WRI CHMv2</a> · <a href="https://source.coop/tge-labs/meta-chm-v2" target="_blank" rel="noopener">Taylor Geospatial / Source Cooperative</a> · CC BY 4.0';
const ID="ve-chm", FLAT=ID+"-raster", VOLUME=ID+"-3d", SIZE=32, MAX_TILES=32, NATIVE_ZOOM=20, MIN_3D_ZOOM=12.5;
const STOPS=[[1,"#b8d78a"],[3,"#94bb5f"],[5,"#5da14b"],[10,"#378348"],[20,"#17603e"],[30,"#103d32"]];
function quad(x,y,z){let s="";for(let i=z-1;i>=0;i--)s+=String(((x>>i)&1)+2*((y>>i)&1));return s;}
function tileBounds(z,x,y){const span=WORLD/2**z;return [-R+x*span,R-(y+1)*span,-R+(x+1)*span,R-y*span];}
function lon(x){return x/R*180;}
function lat(y){return 180/Math.PI*Math.atan(Math.sinh(y/R*Math.PI));}
function xy(lng,phi,z){const n=2**z;return [(lng+180)/360*n,(1-Math.asinh(Math.tan(phi*Math.PI/180))/Math.PI)/2*n];}
function urlFor(z,x,y){if(z<10)return ROOT+"overview/chm_overview_z8.tif";const shift=z-10;return ROOT+"chm/"+quad(x>>shift,y>>shift,10)+".tif";}
function color(h){let c=STOPS[0][1];for(const [v,col] of STOPS){if(h<v)break;c=col;}return c;}
function valid(h){return Number.isFinite(h)&&h>=1&&h<=254;}
function within(lng,phi){return lng>=LIMIT[0]&&lng<=LIMIT[2]&&phi>=LIMIT[1]&&phi<=LIMIT[3];}
function tilesFor(bounds,zoom){
 const w=Math.max(bounds[0],LIMIT[0]),s=Math.max(bounds[1],LIMIT[1]),e=Math.min(bounds[2],LIMIT[2]),n=Math.min(bounds[3],LIMIT[3]);
 if(w>=e||s>=n)return [];
 for(let z=Math.min(NATIVE_ZOOM,Math.max(10,Math.floor(zoom)+2));z>=10;z--){
   const a=xy(w,n,z),b=xy(e,s,z),x0=Math.floor(a[0]),x1=Math.floor(b[0]),y0=Math.floor(a[1]),y1=Math.floor(b[1]);
   if((x1-x0+1)*(y1-y0+1)>MAX_TILES)continue;
   const out=[];for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)out.push([z,x,y]);return out;
 }
 return [];
}
// Use a single plant symbol per positive sample. Width is illustrative, height is measured.
function sample(h,x,y,spacing,native){
 const lng=lon(x),phi=lat(y);
 if(!valid(h)||!within(lng,phi))return null;
 return {coordinates:[lng,phi],height:h,spacing:spacing*Math.cos(phi*Math.PI/180),native};
}
function samplePoints(data,z,x,y,size){
 const [w,,e,n]=tileBounds(z,x,y),d=(e-w)/size,points=[];
 for(let j=0;j<size;j++)for(let i=0;i<size;i++){
   const p=sample(Number(data[j*size+i]),w+(i+.5)*d,n-(j+.5)*d,d,false);
   if(p)points.push(p);
 }
 return points;
}
// An LOD cell represents all positive sub-samples, not one nearest-neighbour pixel.
// The share of positive CHM values controls the horizontal canopy footprint.
function aggregatePoints(data,z,x,y,size,factor){
 if(factor===1)return samplePoints(data,z,x,y,size);
 const fine=size*factor;
 if(data.length!==fine*fine)throw Error("Invalid CHM aggregation grid");
 const [w,,e,n]=tileBounds(z,x,y),d=(e-w)/size,sub=d/factor,points=[];
 for(let j=0;j<size;j++)for(let i=0;i<size;i++){
   const heights=[];let sx=0,sy=0;
   for(let b=0;b<factor;b++)for(let a=0;a<factor;a++){
     const h=Number(data[(j*factor+b)*fine+i*factor+a]);
     if(!valid(h))continue;
     heights.push(h);sx+=a+.5;sy+=b+.5;
   }
   if(!heights.length)continue;
   heights.sort((a,b)=>a-b);
   // Choose the observed middle positive height; never multiply the vertical dimension.
   const h=heights[Math.floor((heights.length-1)/2)];
   const count=heights.length;
   const p=sample(h,w+i*d+sx/count*sub,n-j*d-sy/count*sub,d,false);
   if(p){p.coverage=count/(factor*factor);points.push(p);}
 }
 return points;
}
// Derive native pixel centroids from the TIFF georeferencing, not a resampled map tile.
function nativeWindow(bbox,origin,resolution,width,height,offset=.5){
 const [ox,oy]=origin,[dx,dy]=resolution,[w,s,e,n]=bbox;
 if(!(dx>0&&dy<0)||![ox,oy,dx,dy].every(Number.isFinite))throw Error("Неподдържана CHM геореференция.");
 const clamp=(v,max)=>Math.max(0,Math.min(max,Math.ceil(v-1e-8)));
 return [clamp((w-ox)/dx-offset,width),clamp((n-oy)/dy-offset,height),
         clamp((e-ox)/dx-offset,width),clamp((s-oy)/dy-offset,height)];
}
function nativePoints(values,window,origin,resolution,offset=.5){
 const [x0,y0,x1,y1]=window,[ox,oy]=origin,[dx,dy]=resolution,points=[],w=x1-x0;
 for(let j=y0;j<y1;j++)for(let i=x0;i<x1;i++){
   const h=Number(values[(j-y0)*w+i-x0]);
   const p=sample(h,ox+(i+offset)*dx,oy+(j+offset)*dy,Math.abs(dx),true);
   if(p)points.push(p);
 }
 return points;
}
function vegetationDimensions(h,spacing,coverage){
 const shrub=h<5;
 // Crown diameter is illustrative and limited to avoid excessive overdraw on the dense grid.
 const nativeWidth=Math.min(Math.max(shrub ? .65 : 1.0,h*(shrub ? .85 : .30)),Math.max(1.8,spacing*2.15));
 // At coarse LOD, the area of each representative crown scales with the
 // area of its occupied cell. A fully covered square needs overlapping
 // circular crowns (diameter sqrt(2) times cell pitch) to avoid grid gaps.
 const f=Number.isFinite(coverage)?Math.max(0,Math.min(1,coverage)):null;
 const circleFactor=2/Math.sqrt(Math.PI);
 const crownWidth=f===null?nativeWidth:spacing*Math.sqrt(f)*(circleFactor+(Math.SQRT2-circleFactor)*f);
 const crownHeight=h*(shrub?1:.69);
 return {shrub,crownWidth,crownHeight,crownCenter:h-crownHeight/2,
         trunkHeight:shrub?0:h*.43,trunkWidth:shrub?0:Math.min(crownWidth*.22,Math.max(.09,h*.028))};
}
if(typeof module==="object"&&module.exports){
 module.exports={quad,tileBounds,urlFor,color,valid,samplePoints,aggregatePoints,nativeWindow,nativePoints,tilesFor,xy,vegetationDimensions,MIN_3D_ZOOM};return;
}
if(!window.maplibregl)return;
const ml=window.maplibregl, cache=new Map(), populationCache=new Map();
let readCount=0, failedCount=0, mounted=false, refreshUI=()=>{};
function getTiff(url){
 if(!cache.has(url)){
   const pending=window.GeoTIFF.fromUrl(url,{allowFullFile:false,blockSize:65536,cacheSize:64});
   cache.set(url,pending);pending.catch(()=>{if(cache.get(url)===pending)cache.delete(url);});
   if(cache.size>24)cache.delete(cache.keys().next().value);
 }else{const p=cache.get(url);cache.delete(url);cache.set(url,p);}
 return cache.get(url);
}
async function read(z,x,y,size,signal){
 if(!window.GeoTIFF)throw Error("GeoTIFF.js не е зареден.");
 const tiff=await getTiff(urlFor(z,x,y));
 if(signal?.aborted)throw new DOMException("Aborted","AbortError");
 const values=await tiff.readRasters({bbox:tileBounds(z,x,y),width:size,height:size,samples:[0],interleave:true,resampleMethod:"nearest",fillValue:0,signal});
 if(values.length!==size*size)throw Error("Невалиден CHM растер.");
 return values;
}
async function readPopulationUncached(z,x,y,signal){
 if(z<NATIVE_ZOOM){
   const factor=Math.min(4,2**(NATIVE_ZOOM-z));
   return aggregatePoints(await read(z,x,y,SIZE*factor,signal),z,x,y,SIZE,factor);
 }
 if(!window.GeoTIFF)throw Error("GeoTIFF.js не е зареден.");
 const tiff=await getTiff(urlFor(z,x,y));
 const image=await tiff.getImage(0);
 if(signal.aborted)throw new DOMException("Aborted","AbortError");
 const origin=image.getOrigin(),resolution=image.getResolution();
 const offset=image.getGeoKeys()?.GTRasterTypeGeoKey===2?0:.5;
 const pixelWindow=nativeWindow(tileBounds(z,x,y),origin,resolution,image.getWidth(),image.getHeight(),offset);
 const width=pixelWindow[2]-pixelWindow[0],height=pixelWindow[3]-pixelWindow[1];
 if(width<=0||height<=0)return [];
 const values=await image.readRasters({window:pixelWindow,samples:[0],interleave:true,signal});
 if(values.length!==width*height)throw Error("Невалиден изходен CHM прозорец.");
 return nativePoints(values,pixelWindow,origin,resolution,offset);
}
async function readPopulation(z,x,y,signal){
 const key=z+"/"+x+"/"+y;
 if(populationCache.has(key)){
   const cached=populationCache.get(key);
   populationCache.delete(key);populationCache.set(key,cached);
   return cached;
 }
 const points=await readPopulationUncached(z,x,y,signal);
 if(!signal.aborted){
   populationCache.set(key,points);
   if(populationCache.size>64)populationCache.delete(populationCache.keys().next().value);
 }
 return points;
}
function png(data,z,x,y){
 const c=document.createElement("canvas");c.width=c.height=256;
 const ctx=c.getContext("2d"),im=ctx.createImageData(256,256);
 const [w,s,e,n]=tileBounds(z,x,y),d=(e-w)/256;
 for(let j=0;j<256;j++)for(let i=0;i<256;i++){
   const k=j*256+i,h=data[k];
   if(!valid(h)||!within(lon(w+(i+.5)*d),lat(n-(j+.5)*d)))continue;
   const col=parseInt(color(h).slice(1),16);
   im.data[k*4]=col>>16;im.data[k*4+1]=(col>>8)&255;im.data[k*4+2]=col&255;im.data[k*4+3]=255;
 }
 ctx.putImageData(im,0,0);
 return new Promise((resolve,reject)=>c.toBlob(async b=>{if(!b)reject(Error("PNG"));else resolve({data:await b.arrayBuffer()});},"image/png"));
}
ml.addProtocol("vechm",async(req,controller)=>{
 const [z,x,y]=req.url.slice("vechm://".length).split("/").map(Number);
 if(![z,x,y].every(Number.isInteger)||z<0||z>17||x<0||y<0||x>=2**z||y>=2**z)throw Error("Invalid CHM tile");
 try{
   const values=await read(z,x,y,256,controller.signal);
   readCount++;refreshUI();return await png(values,z,x,y);
 }catch(e){if(!controller.signal.aborted){failedCount++;refreshUI();}throw e;}
});
function getMap(){try{return typeof map!=="undefined"&&map?.getStyle?map:window.map;}catch(_){return window.map;}}
// Three.js instancing keeps the per-pixel models inexpensive: one crown batch and one trunk batch.
function createVegetationModels(map,visible){
 const T=window.THREE;
 if(!T)throw Error("Three.js не е зареден.");
 let points=[],dirty=true,opacity=1,scene,camera,renderer,crownGeometry,trunkGeometry,
     crownMaterial,trunkMaterial,crowns,trunks,capacity=0,origin;
 const transform=new T.Matrix4(),projection=new T.Matrix4(),originMatrix=new T.Matrix4();
 const tint=new T.Color();
 function releaseMeshes(){
   for(const mesh of [crowns,trunks])if(mesh){scene?.remove(mesh);mesh.dispose();}
   crowns=trunks=null;capacity=0;
 }
 function makeMeshes(n){
   if(capacity>=n)return;
   releaseMeshes();
   capacity=Math.max(1024,Math.ceil(n/1024)*1024);
   crowns=new T.InstancedMesh(crownGeometry,crownMaterial,capacity);
   trunks=new T.InstancedMesh(trunkGeometry,trunkMaterial,capacity);
   for(const mesh of [crowns,trunks]){
     mesh.count=0;mesh.frustumCulled=false;
     mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(mesh);
   }
 }
 function updateOpacity(){
   for(const mat of [crownMaterial,trunkMaterial]){
     if(!mat)continue;
     const transparent=opacity<.999;
     if(mat.transparent!==transparent){mat.transparent=transparent;mat.needsUpdate=true;}
     mat.opacity=opacity;
   }
 }
 function rebuild(){
   dirty=false;if(!scene||!points.length){
     if(crowns)crowns.count=0;if(trunks)trunks.count=0;return;
   }
   makeMeshes(points.length);
   origin=ml.MercatorCoordinate.fromLngLat(points[0].coordinates,0);
   originMatrix.makeTranslation(origin.x,origin.y,0);
   let treeCount=0,crownCount=0;
   for(const p of points){
     const anchor=ml.MercatorCoordinate.fromLngLat(p.coordinates,0);
     const scale=anchor.meterInMercatorCoordinateUnits();
     const el=map.queryTerrainElevation?.(p.coordinates);
     // queryTerrainElevation includes map terrain exaggeration, but vegetation height remains 1:1.
     const z=Number.isFinite(el)?el*scale:0;
     const x=anchor.x-origin.x,y=anchor.y-origin.y;
     const d=vegetationDimensions(p.height,p.spacing,p.coverage);
     transform.makeScale(d.crownWidth*scale,d.crownWidth*scale,d.crownHeight*scale);
     transform.setPosition(x,y,z+d.crownCenter*scale);
     crowns.setMatrixAt(crownCount,transform);
     tint.set(color(p.height));crowns.setColorAt(crownCount++,tint);
     if(!d.shrub){
       transform.makeScale(d.trunkWidth*scale,d.trunkWidth*scale,d.trunkHeight*scale);
       transform.setPosition(x,y,z+d.trunkHeight*scale/2);
       trunks.setMatrixAt(treeCount++,transform);
     }
   }
   crowns.count=crownCount;trunks.count=treeCount;
   crowns.instanceMatrix.needsUpdate=true;trunks.instanceMatrix.needsUpdate=true;
   if(crowns.instanceColor)crowns.instanceColor.needsUpdate=true;
 }
 const layer={
   id:VOLUME,type:"custom",renderingMode:"3d",
   onAdd(m,gl){
     // Both geometries are unit height, aligned to MapLibre's vertical Z axis.
     crownGeometry=new T.SphereGeometry(.5,8,6);crownGeometry.rotateX(Math.PI/2);
     trunkGeometry=new T.CylinderGeometry(.42,.50,1,6,1);trunkGeometry.rotateX(Math.PI/2);
     crownMaterial=new T.MeshLambertMaterial({color:0xffffff});
     trunkMaterial=new T.MeshLambertMaterial({color:0x705038});
     camera=new T.Camera();scene=new T.Scene();
     scene.add(new T.HemisphereLight(0xe4f0ff,0xa69b7f,1.4));
     const light=new T.DirectionalLight(0xfff1d5,1.6);light.position.set(-1,-1,3);scene.add(light);
     renderer=new T.WebGLRenderer({canvas:m.getCanvas(),context:gl});renderer.autoClear=false;
     updateOpacity();dirty=true;
   },
   render(gl,matrix){
     if(!renderer||!visible()||!points.length||opacity<=0)return;
     if(dirty)rebuild();
     if(!origin||!crowns?.count)return;
     projection.fromArray(matrix).multiply(originMatrix);
     camera.projectionMatrix.copy(projection);
     camera.projectionMatrixInverse.copy(projection).invert();
     renderer.resetState();renderer.render(scene,camera);
   },
   onRemove(){
     releaseMeshes();
     for(const r of [crownGeometry,trunkGeometry,crownMaterial,trunkMaterial,renderer])r?.dispose();
     renderer=scene=camera=crownGeometry=trunkGeometry=crownMaterial=trunkMaterial=null;
     points=[];origin=null;dirty=true;
   }
 };
 return {layer,setPoints(list){points=list;dirty=true;map.triggerRepaint();},
   setOpacity(value){opacity=value;updateOpacity();map.triggerRepaint();},
   invalidate(){dirty=true;map.triggerRepaint();}};
}
function init(){
 const m=getMap(),panel=document.getElementById("panel");
 if(!m||!panel){setTimeout(init,250);return;}
 if(mounted)return;mounted=true;
 let enabled=false,opacity=75,detail=true,abort=null,timer=null,signature="",volumeNote="",lastCount=0,ui,models=null,terrainTimer=null;
 function syncText(){
   if(!ui?.isConnected)return;
   ui.querySelector("#veChmStatus").textContent=!enabled?"Слоят е изключен.":(volumeNote||"CHM: "+(readCount?"растерни данни заредени.":"зареждане…"))+(failedCount?" Някои плочки не са достъпни ("+failedCount+").":"");
 }
 refreshUI=syncText;
 function ensurePanel(){
   const p=document.getElementById("panel");if(!p)return;
   if(p.querySelector("#veChmPanel"))return;
   ui=document.createElement("div");ui.id="veChmPanel";ui.className="psec";
   ui.innerHTML='<label class="ve-flat-layer-head"><input type="checkbox" class="ve-flat-main-check" id="veChmToggle"><span class="ve-flat-title">ВИСОЧИНА НА РАСТИТЕЛНОСТТА · CHM v2</span></label><div class="ve-flat-root"><small>Meta/WRI · ~1 m изходни пиксели · височина над терена</small><label>Непрозрачност <input type="range" id="veChmOpacity" min="0" max="100" value="75" aria-label="Непрозрачност на CHM"></label><label><input id="veChm3d" type="checkbox" checked> Показвай 3D растителност със запазена гъстота</label><div id="veChmLegend"></div><small id="veChmStatus" role="status" aria-live="polite"></small><div><a href="https://source.coop/tge-labs/meta-chm-v2" target="_blank" rel="noopener">Данни и лиценз</a> · <a href="https://arxiv.org/abs/2603.06382" target="_blank" rel="noopener">Методика</a></div><small>0: без корона или липса на данни. 3D символите са по пиксели, не инвентаризация на отделни растения. Под 5 m: стилизиран храст; от 5 m: дърво.</small></div>';
   const legend=ui.querySelector("#veChmLegend");
   for(let i=0;i<STOPS.length;i++){
     const [lo,col]=STOPS[i],hi=STOPS[i+1]?.[0],row=document.createElement("div"),sw=document.createElement("span");
     row.style.cssText="display:flex;align-items:center;gap:7px;font-size:12px";
     sw.style.cssText="display:inline-block;width:18px;height:10px;border-radius:2px;background:"+col;
     row.append(sw,document.createTextNode(hi?lo+"–"+hi+" m":lo+"+ m"));legend.append(row);
   }
   p.append(ui);
   const cb=ui.querySelector("#veChmToggle"),op=ui.querySelector("#veChmOpacity"),three=ui.querySelector("#veChm3d");
   cb.checked=enabled;op.value=opacity;three.checked=detail;
   cb.onchange=()=>{enabled=cb.checked;if(enabled){readCount=failedCount=0;}apply();};
   op.oninput=()=>{opacity=Number(op.value);paint();};
   three.onchange=()=>{detail=three.checked;schedule(true);};
   syncText();
 }
 function paint(){
   if(m.getLayer(FLAT))m.setPaintProperty(FLAT,"raster-opacity",opacity/100);
   models?.setOpacity(opacity/100);
 }
 function beforeLabels(){return m.getStyle()?.layers?.find(l=>l.type==="symbol")?.id;}
 function install(){
   if(!m.getSource(ID))m.addSource(ID,{type:"raster",tiles:["vechm://{z}/{x}/{y}"],tileSize:256,minzoom:6,maxzoom:17,bounds:LIMIT,attribution:ATTR});
   if(!m.getLayer(FLAT))m.addLayer({id:FLAT,type:"raster",source:ID,minzoom:6,paint:{"raster-opacity":opacity/100,"raster-resampling":"nearest","raster-fade-duration":0}},beforeLabels());

 }
 function clearVolume(){
   if(abort){abort.abort();abort=null;}
   signature="";lastCount=0;
   models?.setPoints([]);
 }
 function in3d(){return typeof window.wxMode==="string"?window.wxMode==="3d":!!m.getTerrain?.()||m.getPitch()>15;}
 function apply(){
   try{
     if(enabled){install();m.setLayoutProperty(FLAT,"visibility","visible");schedule(true);}
     else{clearVolume();if(m.getLayer(FLAT))m.setLayoutProperty(FLAT,"visibility","none");volumeNote="";syncText();}
   }catch(e){volumeNote="CHM: "+e.message;syncText();}
 }
 function schedule(force){
   clearTimeout(timer);
   if(force){signature="";if(abort)abort.abort();}
   timer=setTimeout(()=>updateVolume(),180);
 }
 async function updateVolume(){
   if(!enabled)return;
   if(!m.getSource(ID)){try{install();}catch(e){volumeNote=e.message;syncText();return;}}
   if(!detail||!in3d()||m.getZoom()<MIN_3D_ZOOM){
     clearVolume();
     volumeNote="2D височини. За 3D включете релеф и приближете (zoom 12.5+).";syncText();return;
   }
   try{
     if(!models)models=createVegetationModels(m,()=>enabled&&detail&&in3d()&&m.getZoom()>=MIN_3D_ZOOM);
     if(!m.getLayer(VOLUME))m.addLayer(models.layer);
     models.setOpacity(opacity/100);
   }catch(e){volumeNote="3D CHM: "+e.message;syncText();return;}
   const b=m.getBounds(),list=tilesFor([b.getWest(),b.getSouth(),b.getEast(),b.getNorth()],m.getZoom());
   if(!list.length){clearVolume();volumeNote="Извън областта или твърде широк 3D изглед.";syncText();return;}
   const key=JSON.stringify(list);
   if(key===signature)return;
   if(abort)abort.abort();const ctl=new AbortController();abort=ctl;signature=key;
   // Keep the previous models during the asynchronous LOD transition; swap atomically.
   volumeNote="Зареждане на 3D растителност…";syncText();
   const points=[];let errors=0;
   // Bound concurrent COG reads and total geometry.
   for(let i=0;i<list.length;i+=4){
     const result=await Promise.allSettled(list.slice(i,i+4).map(([z,x,y])=>readPopulation(z,x,y,ctl.signal)));
     if(ctl.signal.aborted||!enabled)return;
     for(const r of result){if(r.status==="fulfilled")points.push(...r.value);else errors++;}
   }
   if(ctl.signal.aborted||!enabled||!m.getLayer(VOLUME))return;
   if(points.length||errors<list.length)models.setPoints(points);
   const native=list[0][0]===NATIVE_ZOOM;
   lastCount=points.length;
   const spacing=points[0]?.spacing??0;
   volumeNote=lastCount?"3D: "+lastCount.toLocaleString("bg-BG")+" символа, "+(native?"1 на валиден изходен пиксел":"обобщено покритие със запазена гъстота, стъпка ~"+spacing.toFixed(1)+" m")+", височина 1:1.":(errors===list.length?"Новите плочки не са заредени; запазен е предишният изглед.":"Няма положителни CHM стойности в този изглед.");
   if(errors){volumeNote+=" Недостъпни 3D плочки: "+errors+".";signature="";}
   syncText();
 }
 ensurePanel();
 const observer=new MutationObserver(ensurePanel);observer.observe(panel,{childList:true});
 m.on("moveend",()=>{if(enabled)schedule(false);});
 m.on("terrain",()=>{if(enabled){models?.invalidate();schedule(true);}});
 m.on("sourcedata",e=>{
   if(!enabled||!models||e.sourceId!==m.getTerrain?.()?.source)return;
   clearTimeout(terrainTimer);terrainTimer=setTimeout(()=>models?.invalidate(),250);
 });
 m.on("style.load",()=>{signature="";if(enabled)apply();});
 m.on("load",()=>{if(enabled)apply();});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
