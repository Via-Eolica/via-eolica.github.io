/* Exact original geometry for MZH physical blocks (2025).
 * FlatGeobuf R-tree returns full, non-generalized source geometries via HTTP Range.
 * PMTiles are intentionally NOT used for statistics.
 */
(function(){
"use strict";
const MANIFEST="data/physical-original-manifest.json";
const version="via-eolica-original-geometry-v1";
let manifestPromise=null,loaded=null,manifestError=null;
let localFile=null,localUrl=null;
window.veSetPhysicalStatsFile=async function(file){
 if(localUrl){URL.revokeObjectURL(localUrl);localUrl=null;}
 localFile=null;
 if(!file)return false;
 // Verified release built from the official 2025 MZH Shapefile.
 // File length prevents accidental selection of a different/unvalidated dataset;
 // it does not replace a full cryptographic checksum.
 const EXPECTED_ORIGINAL_BYTES=1734038888;
 if(file.size!==EXPECTED_ORIGINAL_BYTES)
   throw Error("Неочакван размер на FlatGeobuf. Нужен е провереният файл на МЗХ 2025 ("+
     EXPECTED_ORIGINAL_BYTES+" байта).");
 const bytes=new Uint8Array(await file.slice(0,8).arrayBuffer());
 const magic=[102,103,98,3,102,103,98,1];
 if(bytes.length!==8||magic.some((value,i)=>bytes[i]!==value))
   throw Error("Избраният файл не е FlatGeobuf (.fgb). Използвай оригиналния индексиран файл.");
 localFile=file;
 localUrl=URL.createObjectURL(file);
 return true;
};
window.vePhysicalStatsSourceState=()=>({
 local:!!localFile,ready:!!localFile||!!loaded,
 message:localFile?"Оригинален файл: "+localFile.name:
   loaded?"Публичен източник с оригинални геометрии":
   manifestError?.message||"Оригиналният публичен източник не е достъпен."
});
function manifest(){
 if(!manifestPromise)manifestPromise=fetch(MANIFEST,{cache:"no-store"}).then(async response=>{
   if(!response.ok)throw Error("Манифестът за оригиналните геометрии не е достъпен (HTTP "+response.status+").");
   const m=await response.json();
   if(m.schema!==version||!m.ready||m.attribute!=="USAGEBUL"||m.simplified!==false||
      !Array.isArray(m.files)||!m.files.length)
     throw Error(m.reason||"Пълните оригинални геометрии не са публикувани с проверен HTTP Range/CORS достъп.");
   for(const file of m.files){
     if(!file.url||!/^https:\/\//.test(file.url)||!Array.isArray(file.bbox)||
         file.bbox.length!==4||!file.sha256||!Number.isInteger(file.count))
       throw Error("Невалиден манифест с изходните геометрии.");
   }
   loaded=m;
   return m;
 }).catch(e=>{manifestError=e;throw e;});
 return manifestPromise;
}
window.vePhysicalStatsReady=()=>localFile?Promise.resolve(true):manifest().then(()=>true).catch(()=>false);
manifest().catch(()=>{});
function geojsonReader(){
 return new Promise((resolve,reject)=>{
   const api=window.flatgeobuf?.geojson||window.flatgeobuf;
   if(api?.deserialize)return resolve(api.deserialize);
   const script=document.createElement("script");
   script.src="vendor/flatgeobuf-geojson.min.js";
   script.onload=()=>{
     const decoder=window.flatgeobuf?.geojson||window.flatgeobuf;
     decoder?.deserialize?resolve(decoder.deserialize):
       reject(Error("FlatGeobuf библиотеката не предоставя GeoJSON десериализатор."));
   };
   script.onerror=()=>reject(Error("Неуспешно зареждане на FlatGeobuf библиотеката."));
   document.head.append(script);
 });
}
const overlaps=(a,b)=>a[0]<=b[2]&&b[0]<=a[2]&&a[1]<=b[3]&&b[1]<=a[3];
window.vePhysicalStatsSource=function(){
 if(!document.getElementById("vePhysicalEnabled")?.checked)return null;
 const inputs=[...document.querySelectorAll('#vePhysicalPanel input[data-usagebul]:checked')];
 const selected=new Set(inputs.map(el=>el.dataset.usagebul));
 async function processPolygon(polygon,t,consume,progress){
   const m=localFile?null:await manifest();
   const deserialize=await geojsonReader();
   const bounds=t.bbox(polygon);
   const bbox={minX:bounds[0],minY:bounds[1],maxX:bounds[2],maxY:bounds[3]};
   const files=localFile?[{name:localFile.name,source:localFile.name,url:localUrl}]:
       m.files.filter(f=>overlaps(bounds,f.bbox));
   let analyzed=0,intersected=0;
   if(!selected.size)return {warning:"Не са избрани класове USAGEBUL."};
   for(let j=0;j<files.length;j++){
     const file=files[j];
     progress?.("Оригинални физически блокове: "+(j+1)+"/"+files.length+" файла, "+analyzed+" проверени обекта.");
     const iterator=deserialize(file.url,bbox);
     for await(const feature of iterator){
       analyzed++;
       if(analyzed>60000)
         throw Error("Над 60 000 кандидат-обекта. За този голям обхват е необходим сървърен ГИС анализ.");
       const p=feature.properties||{};
       const usage=String(p.USAGEBUL??"");
       if(!selected.has(usage))continue;
       if(!feature.geometry||!["Polygon","MultiPolygon"].includes(feature.geometry.type))continue;
       let cut;
       try{cut=t.intersect(polygon,feature);}
       catch(e){throw Error("Невалидна оригинална геометрия във "+file.source+": "+e.message);}
       if(!cut)continue;
       const area=t.area(cut);
       if(!(area>0))continue;
       intersected++;
       consume({area,length:0,points:0,props:p,
         featureId:file.name+":"+(feature.id??analyzed),
         featureName:usage,category:usage});
       if(analyzed%300===0)await new Promise(r=>setTimeout(r,0));
     }
   }
   return {warning:"МЗХ 2025: пълни негeнерализирани геометрии (FlatGeobuf, "+(localFile?"локален файл":"публичен файл")+"). Проверени "+
     analyzed+" обекта, пресечени "+intersected+
     ". Площите са изчислени по географски координати чрез Turf; не заменят официални кадастрални площи."};
 }
 return {id:"physical",name:"МЗХ · Физически блокове (оригинална геометрия)",
   available:!!loaded||!!localFile,
   reason:manifestError?.message||"За точния анализ избери локален FlatGeobuf файл или осигури публичен източник.",
   attribute:"USAGEBUL",attributes:["USAGEBUL"],
   method:"FlatGeobuf · оригинална геометрия",
   group:p=>String(p.USAGEBUL??"Неуточнено"),processPolygon,approximate:false};
};
})();
