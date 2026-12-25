/* Via Eolica - analysis data adapters; never infer measurements from display colors. GPL-3.0-or-later. */
(function(root,factory){const api=factory(root);if(typeof module==="object"&&module.exports)module.exports=api;else root.VeStatisticsSources=api;})(typeof globalThis!=="undefined"?globalThis:this,function(root){
"use strict";
const W=2*Math.PI*6378137,MAX=60000,rootURL="data/";
const collection=features=>({type:"FeatureCollection",features});
const feature=(geometry,properties,id)=>({type:"Feature",id,geometry,properties});
const boxFeature=(b,p,id)=>feature({type:"Polygon",coordinates:[[[b[0],b[1]],[b[2],b[1]],[b[2],b[3]],[b[0],b[3]],[b[0],b[1]]]]},p,id);
const xy=(lon,lat)=>[W*(lon+180)/360,W*(.5-Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))/(2*Math.PI))];
const ll=(x,y)=>[x/W*360-180,Math.atan(Math.sinh(Math.PI*(1-2*y/W)))*180/Math.PI];
const boxesOverlap=(a,b)=>a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1];
const limit=()=>{throw Error("Над 60 000 кандидат-обекта или клетки. Намали текущия изглед или полигона.");};
const requireBounds=b=>{if(!b||b.length!==4||!b.every(Number.isFinite)||b[0]>b[2]||b[1]>b[3])throw Error("За този голям масив избери ограничение до текущия изглед или начертан полигон.");return b;};
const pause=()=>new Promise(r=>setTimeout(r,0));
async function get(url){const response=await fetch(url);if(!response.ok)throw Error("HTTP "+response.status+" - "+url);return response;}
async function json(url){return (await get(url)).json();}
async function gzJson(url){
 const bytes=await (await get(url)).arrayBuffer(),h=new Uint8Array(bytes,0,Math.min(2,bytes.byteLength));
 const text=h[0]===31&&h[1]===139?await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"))).text():new TextDecoder().decode(bytes);
 return JSON.parse(text);
}
const pending=new Map();
async function script(url,key){
 if(root[key])return root[key];if(!pending.has(key))pending.set(key,new Promise((resolve,reject)=>{
  const el=document.createElement("script");el.src=url;el.onload=()=>root[key]?resolve(root[key]):reject(Error(key+" не е наличен."));
  el.onerror=()=>reject(Error("Не се зареди "+url));document.head.append(el);
 }).catch(e=>{pending.delete(key);throw e;}));
 return pending.get(key);
}
// Native infrastructure uses the upstream ODbL cell index. Lines are split at
// cell boundaries by its publisher; report fragments, never whole line counts.
function decodeGridCell(index,key,data,kind){
 const out=[],S=index.scale,K=index.kinds;let n=0;
 for(const r of data.l||[]){const coords=r[2];let x=coords[0],y=coords[1];const line=[[x/S,y/S]];
  for(let i=2;i<coords.length;i+=2){x+=coords[i];y+=coords[i+1];line.push([x/S,y/S]);}
  const k=K[r[0]];if(kind==="lines"&&line.length>=2)out.push(feature({type:"LineString",coordinates:line},{k,v:r[1]||0,n:r[3]||"",t:r[4]||""},key+":"+n));n++;
 }
 let x=0,y=0;
 for(const r of data.p||[]){x+=r[0];y+=r[1];const k=K[r[2]];
  if(kind==="points"&&k!=="turbine")out.push(feature({type:"Point",coordinates:[x/S,y/S]},{k,h:(r[3]||0)/10,v:r[4]||0,n:r[5]||"",t:r[6]||""},key+":"+n));n++;
 }
 return out;
}
async function nativeGrid(kind,{bbox,progress}){
 const scope=requireBounds(bbox),base=root.wxObsUrl||"obstacles/",idx=await json(base+"index.json");
 if(!Number.isFinite(idx.cell)||!Number.isFinite(idx.scale)||!Array.isArray(idx.cells)||!Array.isArray(idx.kinds))throw Error("Невалиден индекс на ЕП и ЕР мрежата.");
 const cells=idx.cells.filter(([x,y])=>{const w=idx.x0+x*idx.cell,s=idx.y0+y*idx.cell;return boxesOverlap(scope,[w,s,w+idx.cell,s+idx.cell]);});
 if(cells.length>24)throw Error("Избери по-малък обхват на ЕП и ЕР мрежата.");
 const out=[];for(let i=0;i<cells.length;i++){const key=cells[i].join("_");progress?.("ЕП и ЕР мрежа: "+(i+1)+"/"+cells.length);
  const c=await json(base+"c"+key+".json?v="+encodeURIComponent(idx.changed||""));for(const f of decodeGridCell(idx,key,c,kind)){if(boxesOverlap(scope,root.VeSpatialStatistics.bounds(f)))out.push(f);if(out.length>MAX)limit();}await pause();}
 return collection(out);
}
function tileBounds(x,y,z){const u=W/2**z,sw=ll(x*u,(y+1)*u),ne=ll((x+1)*u,y*u);return [sw[0],sw[1],ne[0],ne[1]];}
function gridRange(b,p){
 const a=xy(b[0],b[3]),c=xy(b[2],b[1]);
 return [Math.floor(a[0]/p),Math.floor(a[1]/p),Math.max(Math.floor(a[0]/p),Math.ceil(c[0]/p)-1),Math.max(Math.floor(a[1]/p),Math.ceil(c[1]/p)-1)];
}
async function flh(id,{bbox,progress,t}){
 let b=requireBounds(bbox);
 const P=await script("vendor/pmtiles.js","pmtiles"),{Pbf,VectorTile}=await import("./vendor/flh-vector-tile.mjs");
 const archive=new P.PMTiles(new URL(rootURL+id+".pmtiles",document.baseURI).href),h=await archive.getHeader(),z=h.maxZoom,u=W/2**z;
 b=[Math.max(b[0],h.minLon),Math.max(b[1],h.minLat),Math.min(b[2],h.maxLon),Math.min(b[3],h.maxLat)];if(b[0]>b[2]||b[1]>b[3])return collection([]);
 const [x0,y0,x1,y1]=gridRange(b,u);
 if((x1-x0+1)*(y1-y0+1)>128)throw Error("Твърде много FLH плочки. Намали текущия изглед.");
 const out=[];let n=0,total=(x1-x0+1)*(y1-y0+1);
 for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
  progress?.("FLH: "+(++n)+"/"+total);
  const tile=await archive.getZxy(z,x,y);if(!tile)continue;
  const layer=new VectorTile(new Pbf(tile.data)).layers.flh;if(!layer)continue;
  const tb=tileBounds(x,y,z);
  for(let j=0;j<layer.length;j++){
   const f=layer.feature(j).toGeoJSON(x,y,z);
   // Remove vector-tile buffer by clipping to the tile's true footprint.
   if(!boxesOverlap(b,root.VeSpatialStatistics.bounds(f)))continue;
   const c=root.VeSpatialStatistics.clip(f,tb,t);if(c){c.id=z+"/"+x+"/"+y+":"+j;out.push(c);if(out.length>MAX)limit();}
  }await pause();
 }
 return collection(out);
}
// Read ORIGINAL numeric GeoTIFF values, not the RGB illustration. Only north-up
// geographic or Web Mercator grids are supported; refuse unknown CRSs.
async function gwa(id,{bbox,progress}){
 const b=requireBounds(bbox),GT=await script("vendor/geotiff-2.1.3.js","GeoTIFF");
 progress?.("Зареждане на оригиналния GeoTIFF на Global Wind Atlas...");
 const tif=await GT.fromUrl("BGR_"+id+"_150m.tif",{allowFullFile:true}),im=await tif.getImage();
 const keys=im.getGeoKeys(),projected=keys.ProjectedCSTypeGeoKey===3857,geographic=keys.GeographicTypeGeoKey===4326&&!keys.ProjectedCSTypeGeoKey;
 if(!projected&&!geographic)throw Error("Неподдържана координатна система на GeoTIFF.");
 const [ox,oy]=im.getOrigin(),[rx,ry]=im.getResolution();
 if(!(rx>0&&ry<0)||im.getFileDirectory().ModelTransformation)throw Error("Неподдържана трансформация на GeoTIFF.");
 const project=(x,y)=>{if(!projected)return [x,y];const p=xy(x,y);return [p[0]-W/2,W/2-p[1]];};
 const unproject=(x,y)=>projected?ll(x+W/2,W/2-y):[x,y];
 const p=project(b[0],b[3]),q=project(b[2],b[1]);
 const x0=Math.max(0,Math.floor((p[0]-ox)/rx)),y0=Math.max(0,Math.floor((p[1]-oy)/ry));
 const x1=Math.min(im.getWidth(),Math.ceil((q[0]-ox)/rx)),y1=Math.min(im.getHeight(),Math.ceil((q[1]-oy)/ry));
 if(x1<=x0||y1<=y0)return collection([]);
 if((x1-x0)*(y1-y0)>MAX)limit();
 const vals=await im.readRasters({window:[x0,y0,x1,y1],samples:[0],interleave:true}),nodata=im.getGDALNoData(),out=[];
 for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
  const value=Number(vals[(y-y0)*(x1-x0)+x-x0]);if(!Number.isFinite(value)||value===nodata||value<0)continue;
  const a=unproject(ox+x*rx,oy+(y+1)*ry),c=unproject(ox+(x+1)*rx,oy+y*ry);
  const size=id==="wind-speed"?1:250,base=Math.floor(value/size)*size;
  out.push(boxFeature([a[0],a[1],c[0],c[1]],{value,range:base+"-"+(base+size)},x+":"+y));
 }
 return collection(out);
}
// Terrain and canopy use an explicitly labelled common z11 grid (~76.4m
// projected, ~56m ground in Bulgaria), so raster-raster comparisons align.
// Imperfect/missing source cells are not interpreted as zero.
async function sampled(kind,{bbox,progress}){
 const b=requireBounds(bbox),z=11,pixel=W/(2**z*256),[gx0,gy0,gx1,gy1]=gridRange(b,pixel);
 if((gx1-gx0+1)*(gy1-gy0+1)>MAX)limit();
 const x0=Math.floor(gx0/256),x1=Math.floor(gx1/256),y0=Math.floor(gy0/256),y1=Math.floor(gy1/256),unit=pixel*256;
 const plan={z,x0,x1,y0,y1,unit};
 let at,missing=0;
 if(kind==="chm"){
  const loader=await script("viewshed-chm.js?v=1","VeViewshedCHM"),GT=await script("vendor/geotiff-2.1.3.js","GeoTIFF");
  const chm=await loader.load(plan,GT,(done,total)=>progress?.("Растителност: "+done+"/"+total));
  at=(x,y)=>chm.sample((x+.5)*pixel,(y+.5)*pixel);
 }else{
  const cache=new Map(),total=(x1-x0+1)*(y1-y0+1);let n=0;
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
   progress?.("Релеф: "+(++n)+"/"+total);
   const image=await createImageBitmap(await(await get("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/"+z+"/"+x+"/"+y+".png")).blob(),{colorSpaceConversion:"none"});
   try{if(image.width!==256||image.height!==256)throw Error("Невалидна DEM плочка.");const canvas=document.createElement("canvas");canvas.width=canvas.height=256;const ctx=canvas.getContext("2d",{willReadFrequently:true});ctx.drawImage(image,0,0);cache.set(x+":"+y,ctx.getImageData(0,0,256,256).data);}finally{image.close();}
  }
  at=(x,y)=>{const a=cache.get(Math.floor(x/256)+":"+Math.floor(y/256)),i=((y%256)*256+x%256)*4;return a?.[i+3]?a[i]*256+a[i+1]+a[i+2]/256-32768:NaN;};
 }
 const out=[];
 for(let y=gy0;y<=gy1;y++)for(let x=gx0;x<=gx1;x++){
  const value=at(x,y);if(!Number.isFinite(value)){missing++;continue;}
  const a=ll(x*pixel,(y+1)*pixel),c=ll((x+1)*pixel,y*pixel),step=kind==="chm"?5:100,low=Math.floor(value/step)*step;
  const range=kind==="chm"&&value===0?"0 - няма отчетена височина":low+"-"+(low+step);
  out.push(boxFeature([a[0],a[1],c[0],c[1]],{value,range},x+":"+y));
 }
 if(!out.length&&missing)throw Error("Няма валидни растерни клетки в обхвата.");
 const data=collection(out);if(missing)data.warning=missing+" растерни клетки без стойност са изключени.";
 return data;
}
function sources(){
 const el=id=>typeof document!=="undefined"&&document.getElementById(id);
 const on=id=>!!el(id)?.checked;
 const group=p=>String(p.range??p.value??"Неуточнена");
 const raster=(id,name,fetchData,method,selected=false)=>({id,name,selected,fetchData,method,group,attributes:["range","value"],attribute:"range",approximate:true,requiresScope:true,grid:true});
 return [
  {id:"wind-existing",name:"Изградени вятърни генератори",fetchData:()=>json(rootURL+"wind-existing.geojson"),selected:false,attribute:"farm_name",attributes:["farm_name","farm_code","height_m"],group:p=>p.farm_name||p.farm_code||"Неуточнена"},
  {id:"wind-projects",name:"Проектни вятърни генератори",fetchData:()=>json(rootURL+"wind-projects.geojson"),selected:false,attribute:"project_id",attributes:["project_id"],group:p=>p.project_id||"Неуточнена"},
  {id:"wind-removed",name:"Демонтирани и неизградени вятърни генератори",fetchData:()=>json(rootURL+"wind-removed-or-unbuilt.geojson"),selected:false,attribute:"audit_status",attributes:["audit_status","farm_name"],group:p=>p.audit_status||"Неуточнена"},
  ...["lines","points"].map(kind=>({id:"native-grid-"+kind,name:kind==="lines"?"ЕП и ЕР мрежа - линии":"ЕП и ЕР мрежа - съоръжения",selected:false,fetchData:o=>nativeGrid(kind,o),requiresScope:true,attribute:"k",attributes:["k","v","n","t"],method:"OSM/ЕСО - географски фрагменти",approximate:true,group:p=>p.k})),
  ...[["capacity_points","ЕСО - капацитет, подстанции"],["capacity_lines","ЕСО - капацитет, линии"],["joining_points","ЕСО - присъединяване, подстанции"],["joining_lines","ЕСО - присъединяване, линии"]].map(([id,name])=>({id:"eso-"+id,name,selected:false,fetchData:()=>gzJson(rootURL+"eso/"+id+".geojson.gz"),attribute:"voltage",attributes:["voltage","name","status"],group:p=>String(p.voltage??"Неуточнена"),method:"ЕСО - публикуван GeoJSON"})),
  ...[["flh-pgn","FLH (базов слой)"],["flh-constrained","FLH (constrained)"],["flh-outside-restrictions","FLH извън зони с ограничения"]].map(([id,name])=>({id,name,selected:!!document.querySelector('#veFlhPanel input[value="'+id+'"]')?.checked,fetchData:o=>flh(id,o),requiresScope:true,approximate:true,method:"FLH - клетки/фрагменти от детайлни PMTiles",grid:true,attributes:["flh"],attribute:"flh",group:p=>String(p.flh??"Неуточнена")})),
  raster("gwa-wind-speed","Вятърен потенциал - скорост (m/s)",o=>gwa("wind-speed",o),"Global Wind Atlas - оригинални GeoTIFF клетки",el("gwaChoice")?.value==="wind-speed"),
  raster("gwa-power-density","Вятърен потенциал - плътност на мощността (W/m²)",o=>gwa("power-density",o),"Global Wind Atlas - оригинални GeoTIFF клетки",el("gwaChoice")?.value==="power-density"),
  raster("terrain","Релеф - надморска височина (м)",o=>sampled("dem",o),"Terrarium DEM - изчислителна решетка z11 (~76 м в EPSG:3857)"),
  raster("canopy","Растителност - височина (м)",o=>sampled("chm",o),"Meta/WRI CHMv2 - проби z11 (~76 м в EPSG:3857); 0 може да е липса на данни")
 ];
}
return {sources,decodeGridCell,gridRange,tileBounds,boxFeature,gzJson,requireBounds};
});
