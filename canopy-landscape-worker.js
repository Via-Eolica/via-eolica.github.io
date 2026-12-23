/* Range reads and topology/mesh processing never run in the UI thread. */
"use strict";
importScripts("vendor/geotiff-2.1.3.js","canopy-landscape-core.js?v=3");
const C=self.VECanopyCore,GT=self.GeoTIFF;
const tiffs=new Map(),leafCache=new Map(),jobs=new Map();
let busy=false,queue=[],leafRetryAt=0,fallbackRetryAt=0,fallback=null;
const DLT="https://image.discomap.eea.europa.eu/arcgis/rest/services/GioLandPublic/HRL_DominanteLeafType_2018/ImageServer";
function open(url){
 if(tiffs.has(url)){const p=tiffs.get(url);tiffs.delete(url);tiffs.set(url,p);return p;}
 const p=GT.fromUrl(url,{allowFullFile:false,blockSize:65536,cacheSize:24});
 tiffs.set(url,p);p.catch(()=>{if(tiffs.get(url)===p)tiffs.delete(url);});
 while(tiffs.size>6)tiffs.delete(tiffs.keys().next().value);return p;
}
async function leafGrid(z,x,y,signal){
 const lz=Math.min(15,z),d=2**(z-lz),lx=Math.floor(x/d),ly=Math.floor(y/d),size=128,key=[lz,lx,ly].join("/");
 if(leafCache.has(key))return leafCache.get(key);
 const load=(async()=>{
  let values=null,source="none";
  if(Date.now()>leafRetryAt){
   const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),1600),abort=()=>ctl.abort();
   signal.addEventListener("abort",abort,{once:true});
   try{
    const url=DLT+"/exportImage?"+new URLSearchParams({bbox:C.bounds(lz,lx,ly).join(","),bboxSR:"3857",imageSR:"3857",size:size+","+size,format:"tiff",pixelType:"U8",interpolation:"RSP_NearestNeighbor",adjustAspectRatio:"false",compression:"LZ77",f:"image"});
    const r=await fetch(url,{signal:ctl.signal});if(!r.ok)throw Error("DLT");
    const im=await (await GT.fromArrayBuffer(await r.arrayBuffer())).getImage();
    if(im.getWidth()!==size||im.getHeight()!==size||im.getSamplesPerPixel()!==1)throw Error("DLT size");
    values=await im.readRasters({samples:[0],interleave:true,signal:ctl.signal});source="10m";
   }catch(e){if(!signal.aborted)leafRetryAt=Date.now()+60000;}
   finally{clearTimeout(timer);signal.removeEventListener("abort",abort);}
  }
  if(!values&&!signal.aborted&&Date.now()>fallbackRetryAt){
   try{
    fallback??=GT.fromUrl(new URL("data/dlt2018-bg-100m.tif",self.location.href).href,{allowFullFile:true,blockSize:65536,cacheSize:12});
    const t=await fallback;values=await t.readRasters({bbox:C.bounds(lz,lx,ly),width:size,height:size,samples:[0],interleave:true,resampleMethod:"nearest",fillValue:0,signal});source="100m";
   }catch{fallback=null;if(!signal.aborted)fallbackRetryAt=Date.now()+120000;}
  }
  return {lz,lx,ly,size,values,source};
 })();
 leafCache.set(key,load);while(leafCache.size>18)leafCache.delete(leafCache.keys().next().value);
 const result=await load;if(!result.values)leafCache.delete(key);return result;
}
async function build(job,signal){
 const {z,x,y}=job,[w,s,e,n]=C.bounds(z,x,y),span=e-w,size=job.size,step=span/size;
 const tiff=await open(C.url(z,x,y));
 if(signal.aborted)throw new DOMException("Aborted","AbortError");
 // The centres of these output samples lie exactly at the lattice vertices.
 // Neighbouring tiles have the same CHM sample positions at their borders.
 const values=await tiff.readRasters({bbox:[w-step/2,s-step/2,e+step/2,n+step/2],width:size+1,height:size+1,samples:[0],interleave:true,resampleMethod:"nearest",fillValue:0,signal});
 if(values.length!==(size+1)**2)throw Error("Invalid CHM lattice");
 const grid=Float32Array.from(values,h=>C.valid(h)?h:0);
 let types=new Uint8Array(grid.length),source="none";
 if(grid.some(C.valid)){
  const leaf=await leafGrid(z,x,y,signal);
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
async function drain(){
 if(busy||!queue.length)return;busy=true;
 const {id,job}=queue.shift(),ctl=new AbortController();jobs.set(id,ctl);
 try{const mesh=await build(job,ctl.signal);if(!ctl.signal.aborted)self.postMessage({id,mesh},[mesh.uv.buffer,mesh.full.buffer,mesh.detail.buffer,mesh.colors.buffer,mesh.indices.buffer]);}
 catch(error){if(!ctl.signal.aborted)self.postMessage({id,error:String(error.message||error)});}
 finally{jobs.delete(id);busy=false;drain();}
}
self.onmessage=e=>{
 const m=e.data;if(m.cancel){queue=queue.filter(q=>q.id!==m.id);jobs.get(m.id)?.abort();return;}
 queue.push(m);drain();
};
