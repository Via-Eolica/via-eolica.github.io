/* Meta/WRI CHMv2 canopy height, streamed from Taylor Geospatial's CORS COG mirror.
   The 3D surface uses sampled raster cells, not detected tree trunks or species. */
(function(){
"use strict";
const ROOT="https://data.source.coop/tge-labs/meta-chm-v2/";
const R=20037508.342789244, WORLD=2*R, LIMIT=[22.2,41.0,28.8,44.4];
const ATTR='<a href="https://registry.opendata.aws/dataforgood-fb-forestsv2/" target="_blank" rel="noopener">Meta/WRI CHMv2</a> · <a href="https://source.coop/tge-labs/meta-chm-v2" target="_blank" rel="noopener">Taylor Geospatial / Source Cooperative</a> · CC BY 4.0';
const ID="ve-chm", FLAT=ID+"-raster", VOLUME=ID+"-3d", CELLS=ID+"-cells", SIZE=32, MAX_TILES=16;
const STOPS=[[1,"#b8d78a"],[3,"#94bb5f"],[5,"#5da14b"],[10,"#378348"],[20,"#17603e"],[30,"#103d32"]];
const empty=()=>({type:"FeatureCollection",features:[]});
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
 for(let z=Math.min(20,Math.max(10,Math.floor(zoom)));z>=10;z--){
   const a=xy(w,n,z),b=xy(e,s,z),x0=Math.floor(a[0]),x1=Math.floor(b[0]),y0=Math.floor(a[1]),y1=Math.floor(b[1]);
   if((x1-x0+1)*(y1-y0+1)>MAX_TILES)continue;
   const out=[];for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)out.push([z,x,y]);return out;
 }
 return [];
}
function cells(data,z,x,y,size){
 const [w,s,e,n]=tileBounds(z,x,y),d=(e-w)/size,features=[];
 for(let j=0;j<size;j++)for(let i=0;i<size;i++){
   const h=Number(data[j*size+i]);if(!valid(h))continue;
   const a=lon(w+i*d),b=lon(w+(i+1)*d),top=lat(n-j*d),bottom=lat(n-(j+1)*d);
   if(!within((a+b)/2,(top+bottom)/2))continue;
   features.push({type:"Feature",properties:{height:h,color:color(h)},geometry:{type:"Polygon",coordinates:[[[a,bottom],[b,bottom],[b,top],[a,top],[a,bottom]]]}});
 }
 return features;
}
if(typeof module==="object"&&module.exports){module.exports={quad,tileBounds,urlFor,color,valid,cells,tilesFor,xy};return;}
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
 let enabled=false,opacity=75,detail=true,abort=null,timer=null,signature="",volumeNote="",lastCount=0,ui,observedPanel;
 function syncText(){
   if(!ui?.isConnected)return;
   ui.querySelector("#veChmStatus").textContent=!enabled?"Слоят е изключен.":(volumeNote||"CHM: "+(readCount?"растерни данни заредени.":"зареждане…"))+(failedCount?" Някои плочки не са достъпни ("+failedCount+").":"");
 }
 refreshUI=syncText;
 function ensurePanel(){
   const p=document.getElementById("panel");if(!p)return;
   if(p.querySelector("#veChmPanel"))return;
   ui=document.createElement("div");ui.id="veChmPanel";ui.className="psec";
   ui.innerHTML='<label class="ve-flat-layer-head"><input type="checkbox" class="ve-flat-main-check" id="veChmToggle"><span class="ve-flat-title">ВИСОЧИНА НА РАСТИТЕЛНОСТТА · CHM v2</span></label><div class="ve-flat-root"><small>Meta/WRI · ~1 m изходни пиксели · височина над терена</small><label>Непрозрачност <input type="range" id="veChmOpacity" min="0" max="100" value="75" aria-label="Непрозрачност на CHM"></label><label><input id="veChm3d" type="checkbox" checked> Показвай 3D корони при приближение</label><div id="veChmLegend"></div><small id="veChmStatus" role="status" aria-live="polite"></small><div><a href="https://source.coop/tge-labs/meta-chm-v2" target="_blank" rel="noopener">Данни и лиценз</a> · <a href="https://arxiv.org/abs/2603.06382" target="_blank" rel="noopener">Методика</a></div><small>0: без корона или липса на данни. 3D клетките не са отделни идентифицирани дървета.</small></div>';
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
   if(m.getLayer(VOLUME))m.setPaintProperty(VOLUME,"fill-extrusion-opacity",opacity/100);
 }
 function beforeLabels(){return m.getStyle()?.layers?.find(l=>l.type==="symbol")?.id;}
 function install(){
   if(!m.getSource(ID))m.addSource(ID,{type:"raster",tiles:["vechm://{z}/{x}/{y}"],tileSize:256,minzoom:6,maxzoom:17,bounds:LIMIT,attribution:ATTR});
   if(!m.getLayer(FLAT))m.addLayer({id:FLAT,type:"raster",source:ID,minzoom:6,paint:{"raster-opacity":opacity/100,"raster-resampling":"nearest","raster-fade-duration":0}},beforeLabels());
   if(!m.getSource(CELLS))m.addSource(CELLS,{type:"geojson",data:empty(),maxzoom:22,tolerance:0});
   if(!m.getLayer(VOLUME))m.addLayer({id:VOLUME,type:"fill-extrusion",source:CELLS,minzoom:15.5,layout:{visibility:"none"},paint:{"fill-extrusion-color":["get","color"],"fill-extrusion-height":["get","height"],"fill-extrusion-base":0,"fill-extrusion-opacity":opacity/100,"fill-extrusion-vertical-gradient":true}},beforeLabels());
 }
 function clearVolume(){
   if(abort){abort.abort();abort=null;}
   signature="";lastCount=0;
   if(m.getLayer(VOLUME))m.setLayoutProperty(VOLUME,"visibility","none");
   m.getSource(CELLS)?.setData(empty());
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
   if(!m.getSource(CELLS)){try{install();}catch(e){volumeNote=e.message;syncText();return;}}
   if(!detail||!in3d()||m.getZoom()<15.5){
     clearVolume();
     volumeNote="2D височини. За 3D включете релеф и приближете (zoom 15.5+).";syncText();return;
   }
   const b=m.getBounds(),list=tilesFor([b.getWest(),b.getSouth(),b.getEast(),b.getNorth()],m.getZoom());
   if(!list.length){clearVolume();volumeNote="Извън областта или твърде широк 3D изглед.";syncText();return;}
   const key=JSON.stringify(list);
   if(key===signature)return;
   if(abort)abort.abort();const ctl=new AbortController();abort=ctl;signature=key;
   // Do not display stale 3D cells from a previous viewport.
   m.getSource(CELLS)?.setData(empty());
   volumeNote="Зареждане на 3D CHM клетки…";syncText();
   const features=[];let errors=0;
   // Bound concurrent COG reads and total geometry.
   for(let i=0;i<list.length;i+=4){
     const result=await Promise.allSettled(list.slice(i,i+4).map(async ([z,x,y])=>cells(await read(z,x,y,SIZE,ctl.signal),z,x,y,SIZE)));
     if(ctl.signal.aborted||!enabled)return;
     for(const r of result){if(r.status==="fulfilled")features.push(...r.value);else errors++;}
   }
   if(ctl.signal.aborted||!enabled||!m.getSource(CELLS))return;
   m.getSource(CELLS).setData({type:"FeatureCollection",features});
   m.setLayoutProperty(VOLUME,"visibility","visible");
   const pitchMetres=WORLD/(2**list[0][0]*SIZE)*Math.cos(m.getCenter().lat*Math.PI/180);
   lastCount=features.length;
   volumeNote=lastCount?"3D: "+lastCount.toLocaleString("bg-BG")+" клетки, стъпка ~"+Math.max(.8,pitchMetres).toFixed(1)+" m, височини 1:1.":"Няма положителни CHM стойности в този изглед.";
   if(errors){volumeNote+=" Недостъпни 3D плочки: "+errors+".";signature="";}
   syncText();
 }
 ensurePanel();
 const observer=new MutationObserver(ensurePanel);observer.observe(panel,{childList:true});
 m.on("moveend",()=>{if(enabled)schedule(false);});
 m.on("terrain",()=>{if(enabled)schedule(true);});
 m.on("style.load",()=>{if(enabled)apply();});
 m.on("load",()=>{if(enabled)apply();});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
