/* Original physical blocks: bounded administrative-shard selection and exact geometry loading. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.VePhysicalDetail=api;})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
const DETAIL_ZOOM=12, MAX_FEATURES=125000, MAX_RAW_BYTES=96*1024*1024, CACHE_RAW_BYTES=32*1024*1024;
const overlaps=(a,b)=>a[0]<=b[2]&&b[0]<=a[2]&&a[1]<=b[3]&&b[1]<=a[3];
const contains=(a,b)=>a&&a[0]<=b[0]&&a[1]<=b[1]&&a[2]>=b[2]&&a[3]>=b[3];
const pad=b=>{const x=(b[2]-b[0])*.08,y=(b[3]-b[1])*.08;return [b[0]-x,b[1]-y,b[2]+x,b[3]+y];};
// Normalize the operational attributes only after the immutable source has been verified.
// EKATTE is a five-character identifier, not a number (leading zeroes matter).
function correctProperties(properties,expected){
 const match=String(properties?.PHBIDENT??"").trim().match(/^(\d{5})-\d+$/);
 if(!match||(expected&&match[1]!==expected))throw Error("Invalid physical block PHBIDENT/EKATTE");
 return {...properties,EKATTE:match[1]};
}
function correctFeature(feature,expected){return {...feature,properties:correctProperties(feature.properties,expected)};}
const matchesScope=(f,s={})=>(!s.province||f.province===s.province)&&(!s.municipality||f.municipality===s.municipality)&&(!s.land||(f.ekatte||f.code)===s.land);
function extent(rows){
 if(!rows.length)return null;
 return rows.reduce((b,r)=>[Math.min(b[0],r.bbox[0]),Math.min(b[1],r.bbox[1]),Math.max(b[2],r.bbox[2]),Math.max(b[3],r.bbox[3])],[Infinity,Infinity,-Infinity,-Infinity]);
}
function scopeCatalog(index,registry){
 if(registry?.schema!=="via-eolica-nsi-ekatte-v1"||registry.year!==2025||!registry.provinces||!registry.municipalities||!registry.lands)throw Error("Invalid EKATTE registry");
 const lands=new Map(),provinces=new Map(),municipalities=new Map();
 for(const f of index.files){
  const land=registry.lands[f.ekatte],municipality=registry.municipalities[f.municipality],province=registry.provinces[f.province];
  if(!land?.name||!municipality?.name||!province?.name||land.province!==f.province||land.municipality!==f.municipality||municipality.province!==f.province)throw Error("Administrative registry/index mismatch: "+f.ekatte);
  if(!provinces.has(f.province))provinces.set(f.province,{code:f.province,name:province.name,en:province.en});
  if(!municipalities.has(f.municipality))municipalities.set(f.municipality,{code:f.municipality,province:f.province,name:municipality.name,en:municipality.en});
  const row=lands.get(f.ekatte)||{code:f.ekatte,province:f.province,municipality:f.municipality,name:land.name,en:land.en,count:0,bbox:[...f.bbox]};
  row.count+=f.count;row.bbox=extent([row,f]);lands.set(f.ekatte,row);
 }
 if(lands.size!==index.land_count||provinces.size!==index.province_count||municipalities.size!==index.municipality_count||[...lands.values()].reduce((n,r)=>n+r.count,0)!==index.total_features)throw Error("Incomplete administrative catalog");
 const order=(a,b)=>a.name.localeCompare(b.name,"bg")||a.code.localeCompare(b.code);
 return {provinces:[...provinces.values()].sort(order),municipalities:[...municipalities.values()].sort(order),lands:[...lands.values()].sort(order)};
}
function scopeSelection(catalog,scope){
 const rows=catalog.lands.filter(r=>matchesScope(r,scope));
 return {codes:scope.province?rows.map(r=>r.code):null,count:rows.reduce((n,r)=>n+r.count,0),bbox:extent(rows)};
}
function scopeFilter(codes){
 return codes===null?null:["in",["slice",["to-string",["get","PHBIDENT"]],0,5],["literal",codes]];
}
function select(index,b,scope={}){
 const files=index.files.filter(f=>matchesScope(f,scope)&&overlaps(f.bbox,b));
 const count=files.reduce((n,f)=>n+f.count,0),raw=files.reduce((n,f)=>n+f.raw_bytes,0),bytes=files.reduce((n,f)=>n+f.bytes,0);
 return {files,count,raw,bytes,within:count<=MAX_FEATURES&&raw<=MAX_RAW_BYTES};
}
function featureBox(g){
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 const stack=[g.coordinates];
 while(stack.length){const p=stack.pop();if(!Array.isArray(p)||!p.length)continue;
  if(typeof p[0]==="number"){const x=p[0],y=p[1];if(!Number.isFinite(x)||!Number.isFinite(y))throw Error("Invalid original geometry coordinate");
   minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);
  }else for(let i=0;i<p.length;i++)stack.push(p[i]);
 }
 if(![minX,minY,maxX,maxY].every(Number.isFinite))throw Error("Invalid original geometry bounds");
 return [minX,minY,maxX,maxY];
}
function createLoader(read){
 const cache=new Map();let cacheBytes=0;
 const pause=()=>new Promise(r=>setTimeout(r,0));
 function check(signal){if(signal?.aborted)throw new DOMException("Aborted","AbortError");}
 async function fileFeatures(file,signal){
  check(signal);
  if(cache.has(file.name)){const item=cache.get(file.name);cache.delete(file.name);cache.set(file.name,item);return item.items;}
  const lines=await read(file,signal);check(signal);
  if(lines.length!==file.count)throw Error("Original feature count mismatch");
  const items=[];
  for(let i=0;i<lines.length;i++){
   if(i%300===0){await pause();check(signal);}
   const f=JSON.parse(lines[i]),id=String(f.properties?.PHBIDENT||"").trim();
   if(f.type!=="Feature"||!["Polygon","MultiPolygon"].includes(f.geometry?.type)||!id.startsWith(file.ekatte+"-"))
    throw Error("Invalid original administrative feature "+file.name);
   // Correct EKATTE only; geometry and all other source properties are unchanged.
   items.push({feature:{...correctFeature(f,file.ekatte),id},bbox:featureBox(f.geometry)});
  }
  if(file.raw_bytes<=CACHE_RAW_BYTES){
   while(cache.size&&cacheBytes+file.raw_bytes>CACHE_RAW_BYTES){const [key,item]=cache.entries().next().value;cache.delete(key);cacheBytes-=item.bytes;}
   if(!cache.has(file.name)){cache.set(file.name,{items,bytes:file.raw_bytes});cacheBytes+=file.raw_bytes;}
  }
  return items;
 }
 async function view(selected,bounds,{signal,progress}={}){
  if(!selected.within)throw Error("Administrative detail candidate limit exceeded");
  const features=[],ids=new Set();
  for(let j=0;j<selected.files.length;j+=4){
   check(signal);
   const batch=selected.files.slice(j,j+4);
   const values=await Promise.all(batch.map(file=>fileFeatures(file,signal)));check(signal);
   for(let i=0;i<batch.length;i++){
    for(const entry of values[i])if(overlaps(entry.bbox,bounds)){
     if(ids.has(entry.feature.id))throw Error("Duplicate original physical block "+entry.feature.id);
     ids.add(entry.feature.id);features.push(entry.feature);
    }
    progress?.(batch[i].bytes);
   }
   await pause();
  }
  return {type:"FeatureCollection",features};
 }
 return {view,clear(){cache.clear();cacheBytes=0;}};
}
return {DETAIL_ZOOM,MAX_FEATURES,MAX_RAW_BYTES,overlaps,contains,pad,select,featureBox,createLoader,matchesScope,scopeCatalog,scopeSelection,scopeFilter,correctProperties,correctFeature};
});
