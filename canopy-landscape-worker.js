 
"use strict";
importScripts("vendor/geotiff-2.1.3.js","canopy-landscape-core.js?v=11");
const C=self.VECanopyCore,GT=self.GeoTIFF;
const tiffs=new Map(),leafCache=new Map(),jobs=new Map();
const PARALLEL=2;
let queue=[],leafRetryAt=0,fallbackRetryAt=0,fallback=null;
const DLT="https://image.discomap.eea.europa.eu/arcgis/rest/services/GioLandPublic/HRL_DominanteLeafType_2018/ImageServer";
function open(url){
 if(tiffs.has(url)){const p=tiffs.get(url);tiffs.delete(url);tiffs.set(url,p);return p;}
 const p=GT.fromUrl(url,{allowFullFile:false,blockSize:65536,cacheSize:24});
 tiffs.set(url,p);p.catch(()=>{if(tiffs.get(url)===p)tiffs.delete(url);});
 while(tiffs.size>6)tiffs.delete(tiffs.keys().next().value);return p;
}
async function leafGrid(z,x,y){
 const lz=Math.min(15,z),d=2**(z-lz),lx=Math.floor(x/d),ly=Math.floor(y/d),size=128,key=[lz,lx,ly].join("/");
 const old=leafCache.get(key);
 if(old&&old.expires>Date.now()){leafCache.delete(key);leafCache.set(key,old);return old.promise;}
 // Leaf grids may be shared by multiple CHM jobs. Do not let a cancelled tile abort a neighbour's classification.
 const entry={expires:Infinity,promise:null};
 entry.promise=(async()=>{
  let values=null,source="none";
  if(Date.now()>leafRetryAt){
   const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),1600);
   try{
    const url=DLT+"/exportImage?"+new URLSearchParams({bbox:C.bounds(lz,lx,ly).join(","),bboxSR:"3857",imageSR:"3857",size:size+","+size,format:"tiff",pixelType:"U8",interpolation:"RSP_NearestNeighbor",adjustAspectRatio:"false",compression:"LZ77",f:"image"});
    const r=await fetch(url,{signal:ctl.signal});if(!r.ok)throw Error("DLT");
    const im=await (await GT.fromArrayBuffer(await r.arrayBuffer())).getImage();
    if(im.getWidth()!==size||im.getHeight()!==size||im.getSamplesPerPixel()!==1)throw Error("DLT size");
    values=await im.readRasters({samples:[0],interleave:true,signal:ctl.signal});source="10m";
   }catch(e){leafRetryAt=Date.now()+60000;}
   finally{clearTimeout(timer);}
  }
  if(!values&&Date.now()>fallbackRetryAt){
   const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),5000);
   try{
    fallback??=GT.fromUrl(new URL("data/dlt2018-bg-100m.tif",self.location.href).href,{allowFullFile:true,blockSize:65536,cacheSize:12});
    const t=await fallback;values=await t.readRasters({bbox:C.bounds(lz,lx,ly),width:size,height:size,samples:[0],interleave:true,resampleMethod:"nearest",fillValue:0,signal:ctl.signal});source="100m";
   }catch{fallback=null;fallbackRetryAt=Date.now()+120000;}
   finally{clearTimeout(timer);}
  }
  entry.expires=Date.now()+(source==="10m"?600000:source==="100m"?60000:15000);
  return {lz,lx,ly,size,values,source};
 })();
 leafCache.set(key,entry);while(leafCache.size>18)leafCache.delete(leafCache.keys().next().value);
 return entry.promise;
}
async function build(job,signal){
 const {z,x,y}=job,[w,s,e,n]=C.bounds(z,x,y),span=e-w,size=job.size,step=span/size;
 const tiff=await open(C.url(z,x,y));
 if(signal.aborted)throw new DOMException("Aborted","AbortError");
  
  
 const values=await tiff.readRasters({bbox:[w-step/2,s-step/2,e+step/2,n+step/2],width:size+1,height:size+1,samples:[0],interleave:true,resampleMethod:"nearest",fillValue:0,signal});
 if(values.length!==(size+1)**2)throw Error("Invalid CHM lattice");
 const grid=Float32Array.from(values,h=>C.valid(h)?h:0);
 let types=new Uint8Array(grid.length),source="none";
 if(grid.some(C.valid)){
  const leaf=await leafGrid(z,x,y);
  if(signal.aborted)throw new DOMException("Aborted","AbortError");
  if(leaf.values?.length===leaf.size**2){
   source=leaf.source;const scale=2**(leaf.lz-z);
   for(let j=0;j<=size;j++)for(let i=0;i<=size;i++){
    const u=Math.floor(((x+i/size)*scale-leaf.lx)*leaf.size),v=Math.floor(((y+j/size)*scale-leaf.ly)*leaf.size);
    if(u>=0&&v>=0&&u<leaf.size&&v<leaf.size){const k=leaf.values[v*leaf.size+u];types[j*(size+1)+i]=k===1||k===2?k:0;}
   }
  }
 }
 if(signal.aborted)throw new DOMException("Aborted","AbortError");
 const mesh=C.build(grid,size,types,job);mesh.source=source;return mesh;
}
async function run({id,job}){
 const ctl=new AbortController();jobs.set(id,ctl);
 try{const mesh=await build(job,ctl.signal);if(!ctl.signal.aborted)self.postMessage({id,mesh},[mesh.uv.buffer,mesh.full.buffer,mesh.detail.buffer,mesh.colors.buffer,mesh.indices.buffer]);}
 catch(error){if(!ctl.signal.aborted)self.postMessage({id,error:String(error.message||error)});}
 finally{jobs.delete(id);drain();}
}
function drain(){while(jobs.size<PARALLEL&&queue.length)run(queue.shift());}
self.onmessage=e=>{
 const m=e.data;
 if(m.cancel){queue=queue.filter(q=>q.id!==m.id);jobs.get(m.id)?.abort();return;}
 if(m.priority){const rank=new Map(m.priority.map((id,i)=>[id,i]));queue.sort((a,b)=>(rank.get(a.id)??Infinity)-(rank.get(b.id)??Infinity));return;}
 queue.push(m);drain();
};
