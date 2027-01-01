 

(function(){
"use strict";
const ROOT="https://data.source.coop/tge-labs/meta-chm-v2/";
const R=20037508.342789244, WORLD=2*R, LIMIT=[22.2,41.0,28.8,44.4];
const ATTR='<a href="https://registry.opendata.aws/dataforgood-fb-forestsv2/" target="_blank" rel="noopener">Meta/WRI CHMv2</a> · <a href="https://source.coop/tge-labs/meta-chm-v2" target="_blank" rel="noopener">Taylor Geospatial / Source Cooperative</a> · CC BY 4.0';
const ID="ve-chm", FLAT=ID+"-raster", VOLUME=ID+"-3d", FOREST="ve-forest", SIZE=32, MAX_TILES=32, NATIVE_ZOOM=20;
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
// Natural-looking canopy seen from above, draped on the terrain in 3D: dark crowns
// for forest (5 m and more), lighter bushes for 3-5 m, plain grass below. The
// pattern is fixed to the ground, so neighbouring tiles join.
function mix(a,b){let h=(Math.imul(a,73856093)^Math.imul(b,19349663))>>>0;h=Math.imul(h^(h>>>15),0x2c1b3c6d)>>>0;h=Math.imul(h^(h>>>12),0x297a2d39)>>>0;return (h^(h>>>15))>>>0;}
// Foliage colours taken from the look of the near 3D trees, from shade to sunlit.
const FOLIAGE=[[22,34,14],[35,51,22],[47,65,28],[62,81,36],[84,103,48]];
function forestPixels(data,z,x,y,size=256){
 const out=new Uint8ClampedArray(size*size*4),[w,s,e,n]=tileBounds(z,x,y),d=(e-w)/size;
 const scale=1/Math.cos(lat((s+n)/2)*Math.PI/180),leaf=Math.max(d,1.1*scale);
 // Crowns sit on a jittered grid fixed to the ground, never finer than 4 pixels.
 function layer(metres){
   const cell=Math.max(metres*scale,4*d),x0=Math.floor(w/cell)-2,y0=Math.floor(s/cell)-2,cols=Math.floor(e/cell)-x0+3,rows=Math.floor(n/cell)-y0+3;
   const cx=new Float64Array(cols*rows),cy=new Float64Array(cols*rows),radius=new Float32Array(cols*rows),tone=new Float32Array(cols*rows),warm=new Float32Array(cols*rows),rank=new Uint32Array(cols*rows);
   for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
     const k=j*cols+i,m=mix(x0+i,y0+j),m2=mix(m,977);
     cx[k]=(x0+i+(m%1024)/1023)*cell;cy[k]=(y0+j+((m>>>10)%1024)/1023)*cell;radius[k]=cell*(.62+.3*((m>>>20)%1024)/1023);
     tone[k]=.84+.32*(m2%1024)/1023;warm[k]=((m2>>>10)%21-10)/100;rank[k]=m2>>>15;
   }
   return {cell,x0,y0,cols,cx,cy,radius,tone,warm,rank};
 }
 const forest=layer(7.5),bush=layer(3.8),rgb=[0,0,0];
 // One sample: the topmost crown here, its light and shade, and the leaf grain.
 function shade(c,px,py){
   const grain=((mix(Math.floor(px/leaf),Math.floor(py/leaf))&1023)/1023)-.5;
   const i=Math.floor(px/c.cell)-c.x0,j=Math.floor(py/c.cell)-c.y0;let top=-1,best=-1,u=0,v=0,q=0;
   for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
     const k=(j+dy)*c.cols+i+dx,a=(px-c.cx[k])/c.radius[k],b=(py-c.cy[k])/c.radius[k]*.88,r=a*a+b*b;
     if(r<1+grain*.9&&c.rank[k]>best){best=c.rank[k];top=k;u=a;v=b;q=r;}
   }
   let t=top<0?.08:.47+.34*(v-u*.6)+(1-q)*.14+grain*.62;
   t=Math.max(0,Math.min(.999,t*(top<0?1:c.tone[top])))*(FOLIAGE.length-1);
   const k=Math.floor(t),f=t-k,lo=FOLIAGE[k],hi=FOLIAGE[k+1],yellow=top<0?0:c.warm[top];
   rgb[0]+=(lo[0]+(hi[0]-lo[0])*f)*(1+yellow);rgb[1]+=lo[1]+(hi[1]-lo[1])*f;rgb[2]+=lo[2]+(hi[2]-lo[2])*f;
 }
 for(let j=0;j<size;j++)for(let i=0;i<size;i++){
   const k=j*size+i,h=data[k];if(!valid(h))continue;
   const px=w+(i+.5)*d,py=n-(j+.5)*d;if(!within(lon(px),lat(py)))continue;
   let r,g,b;
   if(h<3){
     const grain=(mix(Math.floor(px/leaf),Math.floor(py/leaf))%1000)/999;
     r=92+26*grain;g=110+28*grain;b=56+18*grain;
   }else{
     const c=h>=5?forest:bush,fine=c.cell<8*d,lift=h>=5?1-.12*Math.min(1,(h-5)/10):1.38;
     rgb[0]=rgb[1]=rgb[2]=0;
     // Small crowns get four samples a pixel, so that they do not turn square.
     if(fine){for(const sx of [-.25,.25])for(const sy of [-.25,.25])shade(c,px+sx*d,py+sy*d);}else shade(c,px,py);
     const f=lift/(fine?4:1);r=rgb[0]*f;g=rgb[1]*f;b=rgb[2]*f;
   }
   out[k*4]=r;out[k*4+1]=g;out[k*4+2]=b;out[k*4+3]=255;
 }
 return out;
}
function vegetationDimensions(h,spacing){
 const shrub=h<5;
  
 const crownWidth=Math.min(Math.max(shrub ? .65 : 1.0,h*(shrub ? .85 : .30)),Math.max(1.8,spacing*2.15));
 const crownHeight=h*(shrub?1:.69);
 return {shrub,crownWidth,crownHeight,crownCenter:h-crownHeight/2,
         trunkHeight:shrub?0:h*.43,trunkWidth:shrub?0:Math.min(crownWidth*.22,Math.max(.09,h*.028))};
}
if(typeof module==="object"&&module.exports){
 module.exports={quad,tileBounds,urlFor,color,valid,forestPixels,samplePoints,nativeWindow,nativePoints,tilesFor,xy,vegetationDimensions};return;
}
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
async function readPopulation(z,x,y,signal){
 if(z<NATIVE_ZOOM)return samplePoints(await read(z,x,y,SIZE,signal),z,x,y,SIZE);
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
ml.addProtocol("veforest",async(req,controller)=>{
 const [z,x,y]=req.url.slice("veforest://".length).split("/").map(Number);
 if(![z,x,y].every(Number.isInteger)||z<0||z>17||x<0||y<0||x>=2**z||y>=2**z)throw Error("Invalid CHM tile");
 const values=await read(z,x,y,256,controller.signal);
 const c=document.createElement("canvas");c.width=c.height=256;
 c.getContext("2d").putImageData(new ImageData(forestPixels(values,z,x,y),256,256),0,0);
 return new Promise((resolve,reject)=>c.toBlob(async b=>{if(!b)reject(Error("PNG"));else resolve({data:await b.arrayBuffer()});},"image/png"));
});
function getMap(){try{return typeof map!=="undefined"&&map?.getStyle?map:window.map;}catch(_){return window.map;}}
function init(){
 const m=getMap(),panel=document.getElementById("panel");
 if(!m||!panel){setTimeout(init,250);return;}
 if(mounted)return;mounted=true;
 let enabled=false,opacity=75,vegOpacity=100,detail=true,rasterIn3d=false,timer=null,volumeNote="",ui,models=null,terrainTimer=null,loading=null;
 function syncText(){
   if(!ui?.isConnected)return;
   ui.querySelector("#veChmStatus").textContent=!enabled?"Слоят е изключен.":(volumeNote||"CHM: "+(readCount?"растерни данни заредени.":"зареждане…"))+(failedCount?" Някои плочки не са достъпни ("+failedCount+").":"");
 }
 refreshUI=syncText;
 function ensurePanel(){
   const p=document.getElementById("panel");if(!p)return;
   if(p.querySelector("#veChmPanel"))return;
   ui=document.createElement("div");ui.id="veChmPanel";ui.className="psec";
   ui.innerHTML='<label class="ve-flat-layer-head"><input type="checkbox" class="ve-flat-main-check" id="veChmToggle"><span class="ve-flat-title">ВИСОЧИНА НА РАСТИТЕЛНОСТТА · CHM v2</span></label><div class="ve-flat-root"><small>Meta/WRI · ~1 m изходни пиксели · височина над терена</small><label>Непрозрачност на растера <input type="range" id="veChmOpacity" min="0" max="100" value="75" aria-label="Непрозрачност на CHM"></label><label><input id="veChm3d" type="checkbox" checked> Показвай 3D растителност при приближение</label><label>Непрозрачност на 3D растителността <input type="range" id="veChmVegOpacity" min="0" max="100" value="100"></label><label><input id="veChmRaster3d" type="checkbox"> Показвай и растера в 3D</label><div id="veChmLegend"></div><small id="veChmStatus" role="status" aria-live="polite"></small><div><a href="https://source.coop/tge-labs/meta-chm-v2" target="_blank" rel="noopener">Данни и лиценз</a> · <a href="https://arxiv.org/abs/2603.06382" target="_blank" rel="noopener">Методика</a></div><small>0: без корона или липса на данни. 3D контури и височини от CHM. Детайлът се адаптира към мащаба; короните са приблизителни модели, не инвентаризация на растения. Под 5 m: храстова форма.</small></div>';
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
   three.onchange=()=>{detail=three.checked;apply();};
   const veg=ui.querySelector("#veChmVegOpacity"),raster=ui.querySelector("#veChmRaster3d");veg.value=vegOpacity;raster.checked=rasterIn3d;
   veg.oninput=()=>{vegOpacity=Number(veg.value);models?.setOpacity(vegOpacity/100);apply();};raster.onchange=()=>{rasterIn3d=raster.checked;paint();};
   syncText();
 }
 function in3d(){return typeof window.wxMode==="string"?window.wxMode==="3d":!!m.getTerrain?.()||m.getPitch()>15;}
 function wants3d(){return enabled&&detail&&in3d()&&m.getZoom()>=13&&vegOpacity>0;}
 function rasterActive(){return enabled&&(!wants3d()||rasterIn3d)&&opacity>0&&m.getZoom()>=6;}
 function getLoading(){return loading||(loading=window.veCreateCanopyLoading?.(m,{rasterActive,volumeActive:wants3d,retryRaster,retryVolume:()=>updateVolume(true)}));}
 function retryRaster(){try{getLoading()?.retryRaster();const source=m.getSource(ID);if(source?.setTiles)source.setTiles(["vechm://{z}/{x}/{y}"]);else{if(m.getLayer(FLAT))m.removeLayer(FLAT);if(source)m.removeSource(ID);install();paint();}}catch(e){getLoading()?.failRaster();volumeNote="CHM: "+e.message;syncText();}}
 // Above the basemap and below every data layer.
 function forestAnchor(){
   const base=new Set(window.BM_ALL||["osm","sat","dg","mt_topo","mt_winter","mt_landscape"]);base.delete("lbl");
   return (m.getStyle()?.layers||[]).find(l=>l.id!==FOREST&&l.type!=="background"&&!(l.type==="raster"&&(base.has(l.id)||l.id.startsWith("google_"))))?.id;
 }
 function forest(){
   const show=wants3d()&&!rasterIn3d;
   if(show&&!m.getSource(FOREST))m.addSource(FOREST,{type:"raster",tiles:["veforest://{z}/{x}/{y}"],tileSize:256,minzoom:10,maxzoom:17,bounds:LIMIT,attribution:ATTR});
   if(show&&!m.getLayer(FOREST))m.addLayer({id:FOREST,type:"raster",source:FOREST,minzoom:10,paint:{"raster-fade-duration":0}},forestAnchor());
   if(!m.getLayer(FOREST))return;
   m.setLayoutProperty(FOREST,"visibility",show?"visible":"none");
   // Slightly see-through, so that the relief shading of the imagery stays.
   m.setPaintProperty(FOREST,"raster-opacity",.93*vegOpacity/100);
 }
 function paint(){
   forest();
   if(m.getLayer(FLAT)){
     m.setPaintProperty(FLAT,"raster-opacity",opacity/100);
     m.setLayoutProperty(FLAT,"visibility",enabled&&(!wants3d()||rasterIn3d)&&opacity>0?"visible":"none");
   }
   if(enabled||loading)getLoading()?.sync();
 }
 function beforeLabels(){return m.getStyle()?.layers?.find(l=>l.type==="symbol")?.id;}
 function install(){
   if(!m.getSource(ID))m.addSource(ID,{type:"raster",tiles:["vechm://{z}/{x}/{y}"],tileSize:256,minzoom:6,maxzoom:17,bounds:LIMIT,attribution:ATTR});
   if(!m.getLayer(FLAT))m.addLayer({id:FLAT,type:"raster",source:ID,minzoom:6,layout:{visibility:"none"},paint:{"raster-opacity":opacity/100,"raster-resampling":"nearest","raster-fade-duration":0}},beforeLabels());
 }
 function apply(){
   try{if(enabled)install();paint();if(wants3d())schedule();else{clearTimeout(timer);models?.clear();volumeNote=enabled?"2D височини. За 3D включете релеф и приближете (zoom 13+).":"";syncText();}}catch(e){volumeNote="CHM: "+e.message;syncText();}
 }
 function schedule(){
   clearTimeout(timer);
   if(!wants3d()){apply();return;}
   if(m.isMoving())return;
   timer=setTimeout(updateVolume,220);
 }
 function status(s){
   if(!wants3d())return;
   getLoading()?.status(s);
   volumeNote=s.busy?"Зареждане на 3D растителност… "+s.completed+"/"+s.total:
     (s.positive?"3D CHM: "+s.positive.toLocaleString("bg-BG")+" проби · "+s.crowns.toLocaleString("bg-BG")+" модела на корони · детайл по разстояние"+(s.classified?" · DLT "+s.source:" · без потвърден тип листа"):"Няма заредени положителни CHM стойности в този изглед.")+(s.errors?" Недостъпни плочки: "+s.errors+".":"");
   syncText();
 }
 function updateVolume(force=false){
   if(!wants3d()||m.isMoving())return;
   try{
     if(!models)models=window.veCreateCanopyLandscape(m,wants3d,status);
     if(!m.getLayer(VOLUME))m.addLayer(models.layer);
     models.setOpacity(vegOpacity/100);
     const z=m.getZoom(),b=m.getBounds(),c=m.getCenter(),canvas=m.getCanvas(),w=canvas.clientWidth,h=canvas.clientHeight;
     let f=m.unproject([w*.5,h*.78]);if(!Number.isFinite(f.lng)||!Number.isFinite(f.lat))f=c;
     const mobile=matchMedia("(pointer:coarse)").matches||w<700;
     // A tilted camera sees far: vegetation has to reach the horizon.
     const pitch=m.getPitch(),horizon=Math.max(0,pitch-48)*1200;
     const radius=Math.max(150,Math.min(pitch>55?40000:14000,Math.max(horizon,40075016*Math.cos(c.lat*Math.PI/180)/(512*2**z)*Math.max(w,h)*5)));
     const dy=radius/111320,dx=dy/Math.cos(c.lat*Math.PI/180);
     const bounds=[Math.max(b.getWest(),c.lng-dx),Math.max(b.getSouth(),c.lat-dy),Math.min(b.getEast(),c.lng+dx),Math.min(b.getNorth(),c.lat+dy)];
     f={lng:Math.min(c.lng+dx,Math.max(c.lng-dx,f.lng)),lat:Math.min(c.lat+dy,Math.max(c.lat-dy,f.lat))};
     const focusPoints=[[w*.5,h*.94],[w*.25,h*.83],[w*.75,h*.83],[w*.5,h*.56]].map(p=>m.unproject(p)).filter(p=>Number.isFinite(p.lng)&&Number.isFinite(p.lat)).map(p=>[Math.min(bounds[2],Math.max(bounds[0],p.lng)),Math.min(bounds[3],Math.max(bounds[1],p.lat))]);
     const pose=models.cameraPose();
     const list=window.VECanopyCore.plan(bounds,z,[f.lng,f.lat],mobile?(pitch>55?48:32):(pitch>55?60:48),mobile?(pitch>55?220000:185000):(pitch>55?340000:295000),focusPoints,pose);
     if(!list.length){models.clear();getLoading()?.clearVolume();volumeNote="Извън областта на CHM.";syncText();return;}
     models.setPlan(list,force===true);
   }catch(e){getLoading()?.failVolume();volumeNote="3D CHM: "+e.message;syncText();}
 }
 ensurePanel();
 const observer=new MutationObserver(ensurePanel);observer.observe(panel,{childList:true});
 m.on("movestart",()=>clearTimeout(timer));
 m.on("moveend",()=>{if(enabled){paint();schedule();}});
 m.on("terrain",()=>{if(enabled){apply();clearTimeout(terrainTimer);terrainTimer=setTimeout(()=>models?.invalidateTerrain(),1200);}});
 m.on("sourcedata",e=>{
   if(!enabled||!models||e.sourceId!==m.getTerrain?.()?.source)return;
   clearTimeout(terrainTimer);terrainTimer=setTimeout(()=>models?.invalidateTerrain(),1500);
 });
 m.on("style.load",()=>{if(enabled){loading?.clearVolume();apply();}});
 m.on("load",()=>{if(enabled)apply();});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
