/* Meta/WRI CHMv2 canopy height, streamed from Taylor Geospatial's CORS COG mirror.
   The 3D layer depicts the height at each native pixel centre with a vegetation symbol. */
(function(){
"use strict";
const ROOT="https://data.source.coop/tge-labs/meta-chm-v2/";
const R=20037508.342789244, WORLD=2*R, LIMIT=[22.2,41.0,28.8,44.4];
const ATTR='<a href="https://registry.opendata.aws/dataforgood-fb-forestsv2/" target="_blank" rel="noopener">Meta/WRI CHMv2</a> · <a href="https://source.coop/tge-labs/meta-chm-v2" target="_blank" rel="noopener">Taylor Geospatial / Source Cooperative</a> · CC BY 4.0';
const ID="ve-chm", FLAT=ID+"-raster", VOLUME=ID+"-3d";
const DETAIL_ZOOM=17, SHRUB_LIMIT=3, TERRAIN_STEP=8;
const COMPACT_SPAN=192, WIDE_SPAN=288; // EPSG:3857 metres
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
function detailArea(bounds,centre,compact){
 const w=Math.max(bounds[0],LIMIT[0]),s=Math.max(bounds[1],LIMIT[1]),e=Math.min(bounds[2],LIMIT[2]),n=Math.min(bounds[3],LIMIT[3]);
 if(w>=e||s>=n)return null;
 const [left,top]=xy(w,n,0),[right,bottom]=xy(e,s,0),[cx,cy]=xy(centre.lng,centre.lat,0);
 const x=Math.round((cx*WORLD-R)/TERRAIN_STEP)*TERRAIN_STEP;
 const y=Math.round((R-cy*WORLD)/TERRAIN_STEP)*TERRAIN_STEP;
 const half=(compact?COMPACT_SPAN:WIDE_SPAN)/2;
 const area=[Math.max(left*WORLD-R,x-half),Math.max(R-bottom*WORLD,y-half),
   Math.min(right*WORLD-R,x+half),Math.min(R-top*WORLD,y+half)];
 return area[0]<area[2]&&area[1]<area[3]?area:null;
}
function nativeTiles([w,s,e,n]){
 const span=WORLD/2**10,list=[];
 for(let y=Math.floor((R-n)/span);y<Math.ceil((R-s)/span);y++)
   for(let x=Math.floor((w+R)/span);x<Math.ceil((e+R)/span);x++)list.push([x,y]);
 return list;
}
function nativeWindow([w,s,e,n],[x,y],[dx,dy],width,height){
 const column=v=>Math.min(width,Math.max(0,Math.ceil((v-x)/dx-.5)));
 const row=v=>Math.min(height,Math.max(0,Math.ceil((v-y)/dy-.5)));
 return [column(w),row(n),column(e),row(s)];
}
function nativeSamples(data,[left,top,right,bottom],[x,y],[dx,dy],noData){
 const samples=[],width=right-left;
 for(let j=top;j<bottom;j++)for(let i=left;i<right;i++){
   const height=data[(j-top)*width+i-left];
   if(valid(height)&&height!==noData)samples.push([x+(i+.5)*dx,y+(j+.5)*dy,height]);
 }
 return samples;
}
if(typeof module==="object"&&module.exports){module.exports={quad,tileBounds,urlFor,color,valid,detailArea,nativeTiles,nativeWindow,nativeSamples,xy};return;}
if(!window.maplibregl)return;
const ml=window.maplibregl, cache=new Map();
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
async function readNative(area,x,y,signal){
 if(!window.GeoTIFF)throw Error("GeoTIFF.js не е зареден.");
 const tiff=await getTiff(urlFor(10,x,y));
 const image=await tiff.getImage();
 if(signal.aborted)throw new DOMException("Aborted","AbortError");
 const origin=image.getOrigin(),resolution=image.getResolution();
 const pixelWindow=nativeWindow(area,origin,resolution,image.getWidth(),image.getHeight());
 if(pixelWindow[0]>=pixelWindow[2]||pixelWindow[1]>=pixelWindow[3])return [];
 const data=await image.readRasters({window:pixelWindow,samples:[0],interleave:true,signal});
 return nativeSamples(data,pixelWindow,origin,resolution,image.getGDALNoData());
}

function terrainGrid(m,[w,s,e,n],reference){
 const west=Math.floor(w/TERRAIN_STEP)*TERRAIN_STEP,south=Math.floor(s/TERRAIN_STEP)*TERRAIN_STEP;
 const width=Math.ceil((e-west)/TERRAIN_STEP)+2,height=Math.ceil((n-south)/TERRAIN_STEP)+2;
 const elevations=new Float32Array(width*height);
 for(let j=0;j<height;j++)for(let i=0;i<width;i++){
   const offset=m.queryTerrainElevation([lon(west+i*TERRAIN_STEP),lat(south+j*TERRAIN_STEP)]);
   elevations[j*width+i]=Number.isFinite(offset)?offset+reference:0;
 }
 return (x,y)=>{
   const ix=(x-west)/TERRAIN_STEP,iy=(y-south)/TERRAIN_STEP;
   const i=Math.floor(ix),j=Math.floor(iy),fx=ix-i,fy=iy-j,k=j*width+i;
   const a=elevations[k]*(1-fx)+elevations[k+1]*fx;
   const b=elevations[k+width]*(1-fx)+elevations[k+width+1]*fx;
   return a*(1-fy)+b*fy;
 };
}
function vegetationLayer(m,three){
 let renderer,scene,crowns,trunks,foliageGeometry,trunkGeometry,foliageMaterial,trunkMaterial;
 let area,samples=[],origin,metre=0,dirty=false,opacity=1;
 const camera=new three.Camera(),matrix=new three.Matrix4(),transform=new three.Matrix4();
 const tint=new three.Color();
 // MapLibre 4 positions custom models relative to the terrain at the map centre.
 const referenceElevation=()=>m.transform.elevation||0;
 function clearMeshes(){
   if(!crowns)return;
   scene.remove(crowns,trunks);
   crowns.dispose();
   trunks.dispose();
   crowns=trunks=null;
 }
 function rebuild(){
   clearMeshes();
   dirty=false;
   if(!samples.length)return;
   let trees=0;
   for(const [, ,height] of samples)if(height>=SHRUB_LIMIT)trees++;
   crowns=new three.InstancedMesh(foliageGeometry,foliageMaterial,samples.length);
   trunks=new three.InstancedMesh(trunkGeometry,trunkMaterial,trees);
   scene.add(trunks,crowns);
   const [w,s,e,n]=area,ox=(w+e)/2,oy=(s+n)/2;
   origin=ml.MercatorCoordinate.fromLngLat([lon(ox),lat(oy)]);
   metre=origin.meterInMercatorCoordinateUnits();
   const elevations=terrainGrid(m,area,referenceElevation());
   let treeIndex=0;
   for(let i=0;i<samples.length;i++){
     const [x,y,height]=samples[i],tree=height>=SHRUB_LIMIT;
     const east=(x-ox)/WORLD,south=(oy-y)/WORLD,ground=elevations(x,y)*metre;
     const crownBase=tree?height*.42:0,crownRadius=(height-crownBase)*metre/2;
     const width=tree?Math.min(1.34,.4+height*.052):.42+height*.055;
     transform.makeScale(width*metre,width*metre,crownRadius);
     transform.setPosition(east,south,ground+crownBase*metre+crownRadius);
     crowns.setMatrixAt(i,transform);
     const shade=.88+((Math.floor(x*100)+Math.floor(y*100))%11+11)%11*.018;
     crowns.setColorAt(i,tint.set(color(height)).multiplyScalar(shade));
     if(tree){
       const radius=Math.min(.14,.035+height*.004)*metre,length=height*.56*metre;
       transform.makeScale(radius,radius,length);
       transform.setPosition(east,south,ground+length/2);
       trunks.setMatrixAt(treeIndex++,transform);
     }
   }
 }
 const layer={
   id:VOLUME,type:"custom",renderingMode:"3d",
   onAdd(map,gl){
     renderer=new three.WebGLRenderer({canvas:map.getCanvas(),context:gl});
     renderer.autoClear=false;
     scene=new three.Scene();
     const sky=new three.HemisphereLight(0xfff7df,0x899376,1.35);
     sky.position.set(0,0,1);
     const sun=new three.DirectionalLight(0xfff4df,1.35);
     sun.position.set(-1,-2,3);
     scene.add(sky,sun);
     foliageGeometry=new three.SphereGeometry(1,6,4).rotateX(Math.PI/2);
     trunkGeometry=new three.CylinderGeometry(.7,1,1,4,1).rotateX(Math.PI/2);
     foliageMaterial=new three.MeshLambertMaterial({opacity,alphaHash:true});
     trunkMaterial=new three.MeshLambertMaterial({color:0x634936,opacity,alphaHash:true});
     dirty=true;
   },
   render(gl,view){
     if(window.wxMode!=="3d"||m.getZoom()<DETAIL_ZOOM||!m.getTerrain())return;
     if(dirty)rebuild();
     if(!crowns||!opacity)return;
     matrix.makeTranslation(origin.x,origin.y,-referenceElevation()*metre);
     camera.projectionMatrix.fromArray(view).multiply(matrix);
     renderer.resetState();
     renderer.render(scene,camera);
   },
   onRemove(){
     clearMeshes();
     foliageGeometry?.dispose();
     trunkGeometry?.dispose();
     foliageMaterial?.dispose();
     trunkMaterial?.dispose();
     renderer?.dispose();
     renderer=scene=null;
   }
 };
 function invalidate(){
   dirty=true;
   if(renderer)m.triggerRepaint();
 }
 return {layer,invalidate,
   show(bounds,points){area=bounds;samples=points;invalidate();},
   setOpacity(value){
     opacity=value;
     if(!renderer)return;
     foliageMaterial.opacity=trunkMaterial.opacity=opacity;
     m.triggerRepaint();
   }
 };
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
function init(){
 const m=getMap(),panel=document.getElementById("panel");
 if(!m||!panel){setTimeout(init,250);return;}
 if(mounted)return;mounted=true;
 let enabled=false,opacity=75,detail=true,abort=null,timer=null,terrainTimer=null,signature="",volumeNote="",ui,vegetation;
 function syncText(){
   if(!ui?.isConnected)return;
   ui.querySelector("#veChmStatus").textContent=!enabled?"Слоят е изключен.":(volumeNote||"CHM: "+(readCount?"растерни данни заредени.":"зареждане…"))+(failedCount?" Някои плочки не са достъпни ("+failedCount+").":"");
 }
 refreshUI=syncText;
 function ensurePanel(){
   const p=document.getElementById("panel");if(!p)return;
   if(p.querySelector("#veChmPanel"))return;
   ui=document.createElement("div");ui.id="veChmPanel";ui.className="psec";
   ui.innerHTML='<label class="ve-flat-layer-head"><input type="checkbox" class="ve-flat-main-check" id="veChmToggle"><span class="ve-flat-title">ВИСОЧИНА НА РАСТИТЕЛНОСТТА · CHM v2</span></label><div class="ve-flat-root"><small>Meta/WRI · ~1 m изходни пиксели · височина над терена</small><label>Непрозрачност <input type="range" id="veChmOpacity" min="0" max="100" value="75" aria-label="Непрозрачност на CHM"></label><label><input id="veChm3d" type="checkbox" checked> Стилизирани дървета и храсти в близък 3D изглед</label><div id="veChmLegend"></div><small id="veChmStatus" role="status" aria-live="polite"></small><div><a href="https://source.coop/tge-labs/meta-chm-v2" target="_blank" rel="noopener">Данни и лиценз</a> · <a href="https://arxiv.org/abs/2603.06382" target="_blank" rel="noopener">Методика</a></div><small>Един символ на пиксел с положителна височина. Под 3 m символът е храст, а от 3 m нагоре е дърво. Формите са условни.</small></div>';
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
   vegetation?.setOpacity(opacity/100);
 }
 function beforeLabels(){return m.getStyle()?.layers?.find(l=>l.type==="symbol")?.id;}
 function install(){
   if(!m.getSource(ID))m.addSource(ID,{type:"raster",tiles:["vechm://{z}/{x}/{y}"],tileSize:256,minzoom:6,maxzoom:17,bounds:LIMIT,attribution:ATTR});
   if(!m.getLayer(FLAT))m.addLayer({id:FLAT,type:"raster",source:ID,minzoom:6,paint:{"raster-opacity":opacity/100,"raster-resampling":"nearest","raster-fade-duration":0}},beforeLabels());
 }
 function clearVolume(){
   clearTimeout(terrainTimer);
   if(abort){abort.abort();abort=null;}
   signature="";
   vegetation?.show(null,[]);
 }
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
   if(!detail||window.wxMode!=="3d"||!m.getTerrain()||m.getZoom()<DETAIL_ZOOM){
     clearVolume();
     volumeNote=detail?"3D символите се появяват при приближение в 3D режим (zoom "+DETAIL_ZOOM+"+).":"Растерни височини.";
     syncText();return;
   }
   if(!window.THREE){volumeNote="3D символите са недостъпни. Растерът остава видим.";syncText();return;}
   if(!m.getLayer(VOLUME)){
     try{
       if(!vegetation)vegetation=vegetationLayer(m,window.THREE);
       m.addLayer(vegetation.layer,beforeLabels());
       vegetation.setOpacity(opacity/100);
     }catch(e){volumeNote="3D слой: "+e.message;syncText();return;}
   }
   const b=m.getBounds(),area=detailArea([b.getWest(),b.getSouth(),b.getEast(),b.getNorth()],
     m.getCenter(),m.getCanvas().clientWidth<720);
   if(!area){clearVolume();volumeNote="Извън покритието на слоя.";syncText();return;}
   const key=area.join(",");
   if(key===signature)return;
   if(abort)abort.abort();const ctl=new AbortController();abort=ctl;signature=key;
   volumeNote="Зареждане на 3D растителност…";syncText();
   const result=await Promise.allSettled(nativeTiles(area).map(([x,y])=>readNative(area,x,y,ctl.signal)));
   if(ctl.signal.aborted||!enabled||!m.getLayer(VOLUME))return;
   const samples=[];let errors=0;
   for(const tile of result){
     if(tile.status==="fulfilled"){for(const sample of tile.value)samples.push(sample);}
     else errors++;
   }
   vegetation.show(area,samples);
   abort=null;
   volumeNote=samples.length?samples.length.toLocaleString("bg-BG")+" символа в близкия изглед.":"Няма положителни CHM стойности в близкия изглед.";
   if(errors){volumeNote+=" Недостъпни 3D плочки: "+errors+".";signature="";}
   syncText();
 }
 ensurePanel();
 const observer=new MutationObserver(ensurePanel);observer.observe(panel,{childList:true});
 m.on("moveend",()=>{if(enabled)schedule(false);});
 m.on("resize",()=>{if(enabled)schedule(false);});
 m.on("terrain",()=>{if(enabled)schedule(true);});
 m.on("sourcedata",event=>{
   if(!enabled||!signature||event.sourceId!==m.getTerrain()?.source||event.sourceDataType!=="content")return;
   clearTimeout(terrainTimer);
   terrainTimer=setTimeout(()=>vegetation?.invalidate(),160);
 });
 m.on("style.load",()=>{if(enabled)apply();});
 m.on("load",()=>{if(enabled)apply();});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
