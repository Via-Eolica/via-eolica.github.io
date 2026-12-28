 




(function(){
"use strict";
const MANIFEST="data/physical-original-manifest.json";
const VERSION="via-eolica-original-geometry-v1";
const SHARD_VERSION="via-eolica-original-geometry-admin-v1";
let promise=null,loaded=null,lastError=null;

function boxesOverlap(a,b){
 return a[0]<=b[2]&&b[0]<=a[2]&&a[1]<=b[3]&&b[1]<=a[3];
}
async function loadManifest(){
 const response=await fetch(MANIFEST,{cache:"no-store"});
 if(!response.ok)throw Error("Не е достъпен манифестът за оригиналните геометрии.");
 const p=await response.json();
 if(p.schema!==VERSION||p.ready!==true||p.simplified!==false||p.attribute!=="USAGEBUL")
   throw Error(p.reason||"Пълните оригинални геометрии все още не са публикувани.");
 if(p.method!=="partitioned-geojsonl-gzip"||!p.index_url)
   throw Error("Неподдържан формат на източника за точните статистики.");
 const u=new URL(p.index_url),commit=p.dataset_commit;
 if(!/^[a-f0-9]{40}$/.test(commit)||u.href!=="https://raw.githubusercontent.com/Via-Eolica/via-eolica.github.io/"+commit+"/manifest.json"||
    !/^[a-f0-9]{64}$/.test(p.index_sha256)||!Number.isSafeInteger(p.index_bytes))
   throw Error("Недостоверен адрес на оригиналните геометрии.");
 const indexResponse=await fetch(u.href,{cache:"force-cache"});
 if(!indexResponse.ok)throw Error("Географският индекс не може да бъде зареден (HTTP "+indexResponse.status+").");
 const indexBytes=await indexResponse.arrayBuffer();
 if(indexBytes.byteLength!==p.index_bytes||await sha256(indexBytes)!==p.index_sha256)
   throw Error("Контролната сума на административния индекс не съвпада.");
 const index=JSON.parse(new TextDecoder().decode(indexBytes));
 if(index.schema!==SHARD_VERSION||index.simplified!==false||index.source_ekatte_preserved!==true||
    index.attribute!=="USAGEBUL"||index.crs!=="EPSG:4326"||
    index.total_features!==1511442||index.total_features!==p.total_features||
    index.source_original_flatgeobuf_sha256!==p.source_original_flatgeobuf_sha256||
    index.province_count!==28||index.municipality_count!==265||index.land_count!==4618||
    !Array.isArray(index.files)||!index.files.length)
   throw Error("Непълен или непроверен географски индекс.");
 let sum=0;const paths=new Set(),lands=new Set();
 for(const file of index.files){
   if(!/^[A-Z]{3}$/.test(file.province)||!new RegExp("^"+file.province+"\\d{2}$").test(file.municipality)||
      !/^\d{5}$/.test(file.ekatte)||!new RegExp("^parts/"+file.province+"/"+file.municipality+"/"+file.ekatte+"/p\\d{4}\\.geojsonl\\.gz$").test(file.name)||
      paths.has(file.name)||!Number.isInteger(file.count)||file.count<1||
      !Number.isInteger(file.bytes)||file.bytes<1||file.bytes>90*1024*1024||
      !Number.isSafeInteger(file.raw_bytes)||file.raw_bytes<1||
      !Array.isArray(file.bbox)||file.bbox.length!==4||
      !file.bbox.every(Number.isFinite)||file.bbox[0]>file.bbox[2]||file.bbox[1]>file.bbox[3]||
      !(/^[a-f0-9]{64}$/).test(file.sha256)||!(/^[a-f0-9]{64}$/).test(file.source_lines_sha256))
     throw Error("Невалиден индекс на оригиналните геометрии.");
   paths.add(file.name);lands.add(file.ekatte);
   file.url=new URL(file.name,u).href;sum+=file.count;
 }
 if(sum!==index.total_features||lands.size!==index.land_count)throw Error("Непълен брой оригинални обекти.");
 loaded=index;
 lastError=null;
 return index;
}
function manifest(){
 if(!promise)promise=loadManifest().catch(e=>{lastError=e;promise=null;throw e;});
 return promise;
}
window.vePhysicalStatsReady=()=>manifest().then(()=>true).catch(()=>false);
window.vePhysicalStatsSourceState=()=>({
 ready:!!loaded,
 message:loaded?"Проверени пълни геометрии: "+loaded.total_features+" блока":
   lastError?.message||"Зареждане на оригиналните геометрии."
});
manifest().catch(()=>{});

async function sha256(bytes){
 if(!crypto?.subtle?.digest)throw Error("Не е налична проверка SHA-256 в браузъра.");
 return [...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(n=>n.toString(16).padStart(2,"0")).join("");
}
async function fetchFeatures(file,signal){
 if(typeof DecompressionStream!=="function")
   throw Error("Този браузър не поддържа gzip декомпресия. Използвай актуален браузър.");
 const response=await fetch(file.url,{cache:"force-cache",signal});
 if(!response.ok)throw Error("Не може да се зареди територията "+file.name+": HTTP "+response.status);
 const compressed=await response.arrayBuffer();
 if(compressed.byteLength!==file.bytes||await sha256(compressed)!==file.sha256)
   throw Error("Непълен или повреден териториален файл "+file.name+".");
 const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip"));
 const raw=await new Response(stream).arrayBuffer();
 if(raw.byteLength!==file.raw_bytes||await sha256(raw)!==file.source_lines_sha256)
   throw Error("Несъвпадение на оригиналните записи: "+file.name);
 const lines=new TextDecoder().decode(raw).trimEnd().split("\n");
 if(lines.length!==file.count)throw Error("Непълен териториален файл "+file.name+
    " ("+lines.length+" вместо "+file.count+" обекта).");
 return lines;
}
window.vePhysicalOriginalIndex=manifest;
window.vePhysicalOriginalRead=fetchFeatures;
// The raw source reader remains byte-for-byte verifiable; every operational feature
// is corrected on parsing, so analysis/export never consumes the incorrect EKATTE.
function corrected(line,shard){return window.VePhysicalDetail.correctFeature(JSON.parse(line),shard.ekatte);}
// Bounded prefetch: use the same intact originals, without a nationwide download.
async function* originalBatches(files,signal){
 for(let j=0;j<files.length;j+=4){
   if(signal?.aborted)throw new DOMException("Aborted","AbortError");
   const batch=files.slice(j,j+4);
   const lines=await Promise.all(batch.map(file=>fetchFeatures(file,signal)));
   for(let i=0;i<batch.length;i++)yield {shard:batch[i],lines:lines[i],j:j+i};
 }
}
// Zonal visibility reads each original shard once, independently of map filters.
window.vePhysicalZonalSource=async()=>{
 const {data,registry}=await window.vePhysicalScopeData(),index=await manifest();
 const lands=Object.entries(data.lands).map(([code,record])=>{
   const l=registry.lands[code],m=registry.municipalities[l?.municipality],p=registry.provinces[l?.province];
   if(!l||!m||!p)throw Error("Неустановена административна принадлежност: "+code);
   return {code,land:l.name,landEn:l.en,municipality:m.name,municipalityEn:m.en,province:p.name,provinceEn:p.en,municipalityKey:l.municipality,provinceKey:l.province,n:record.n,a:record.a};
 });
 return {id:"physical",basis:"geometry",revision:data.source_commit,lands,code:f=>String(f.properties?.PHBIDENT||"").trim().match(/^(\d{5})-\d+$/)?.[1],
   category:p=>({label:String(p.USAGEBUL??"Неуточнено"),color:window.vePhysicalLegendColor?.(p)||null}),
   async scan({bbox,t,signal,progress,consume}){
     const shards=index.files.filter(f=>boxesOverlap(bbox,f.bbox));
     for await(const {shard,lines,j} of originalBatches(shards,signal)){
       if(signal?.aborted)throw new DOMException("Aborted","AbortError");
       progress?.({phase:"loading",done:j,total:shards.length});
       for(let i=0;i<lines.length;i++){
         if(i%300===0){await new Promise(r=>setTimeout(r,0));if(signal?.aborted)throw new DOMException("Aborted","AbortError");}
         const f=corrected(lines[i],shard);
         if(!f.geometry||!["Polygon","MultiPolygon"].includes(f.geometry.type))throw Error("Невалидна геометрия на физически блок: "+shard.name);
         const b=t.bbox(f);if(boxesOverlap(b,bbox))await consume(f,b);
       }
       progress?.({phase:"loading",done:j+1,total:shards.length});
     }
   }
 };
};
window.vePhysicalStatsSource=function({includeHidden=false,allClasses=false}={}){
 const enabled=document.getElementById("vePhysicalEnabled");
 if(!enabled?.checked&&!includeHidden)return null;
 const inputs=[...document.querySelectorAll('#vePhysicalPanel input[data-usagebul]')];
 const selected=new Set(inputs.filter(el=>el.checked).map(el=>el.dataset.usagebul));
 const filterByUsage=inputs.length>0&&!allClasses;
 async function fetchData({bbox,t,progress}={}){
   if(!Array.isArray(bbox)||bbox.length!==4||!bbox.every(Number.isFinite))throw Error("За физическите блокове избери ограничение до текущия изглед.");
   const index=await manifest(),shards=index.files.filter(f=>boxesOverlap(bbox,f.bbox));
   if(shards.reduce((sum,f)=>sum+f.count,0)>60000)throw Error("Над 60 000 кандидат-обекта. Намали текущия изглед.");
   const features=[];
   for await(const {shard,lines,j} of originalBatches(shards)){
     progress?.("МЗХ - оригинални геометрии: "+(j+1)+"/"+shards.length);
     for(let i=0;i<lines.length;i++){
       if(i%300===0)await new Promise(r=>setTimeout(r,0));
       const f=corrected(lines[i],shard);if(!f.geometry||filterByUsage&&!selected.has(String(f.properties?.USAGEBUL??"")))continue;
       if(boxesOverlap(bbox,t.bbox(f)))features.push({...f,id:shard.name+":"+(f.id??i)});
     }
   }
   return {type:"FeatureCollection",features};
 }
 async function processPolygon(polygon,t,consume,progress,{fullZone=false}={}){
   const index=await manifest();
   const bbox=t.bbox(polygon);
   const shards=index.files.filter(f=>boxesOverlap(bbox,f.bbox));
   let fetched=0,analyzed=0,intersected=0;
   if(filterByUsage&&!selected.size)return {warning:"Не са избрани класове USAGEBUL."};
   for await(const {shard,lines,j} of originalBatches(shards)){
     const region=fullZone?t.intersect(polygon,t.bboxPolygon(shard.bbox)):polygon;
     if(!region)continue;
     const regionBox=fullZone?t.bbox(region):bbox;
     progress?.("МЗХ · оригинални геометрии: "+(j+1)+"/"+shards.length+
        " територии; проверени "+analyzed+" обекта.");
     fetched++;
     for(let i=0;i<lines.length;i++){
       analyzed++;
       if(!fullZone&&analyzed>60000)throw Error("Над 60 000 кандидат-обекта. Намали обхвата на полигона.");
       if(analyzed%300===0)await new Promise(r=>setTimeout(r,0));
       const feature=corrected(lines[i],shard);
       const props=feature.properties||{};
       if(filterByUsage&&!selected.has(String(props.USAGEBUL??"")))continue;
       if(!feature.geometry||!["Polygon","MultiPolygon"].includes(feature.geometry.type))continue;
       if(!boxesOverlap(regionBox,t.bbox(feature)))continue;
       let cut;
       try{cut=t.intersect(region,feature);}
       catch(e){throw Error("Проблем с оригинална геометрия в "+shard.name+": "+e.message);}
       if(!cut)continue;
       const area=t.area(cut);
       if(!(area>0))continue;
       intersected++;
       consume({area,length:0,points:0,props,
         featureId:shard.name+":"+(feature.id??i),
         featureName:String(props.USAGEBUL??""),category:String(props.USAGEBUL??"")});
     }
   }
   return {warning:"МЗХ 2025: пълни геометрии от "+fetched+
     " териториални файла; проверени "+analyzed+" обекта, пресечени "+intersected+
     ". Не са използвани визуалните PMTiles. Площите са изчислени чрез Turf и не заменят официални кадастрални измервания."};
 }
 return {id:"physical",name:"МЗХ · Физически блокове (оригинална геометрия)",
   available:!!loaded||includeHidden,selected:Boolean(enabled?.checked),
   reason:lastError?.message||"Зареждане на проверените оригинални геометрии.",
   attribute:"USAGEBUL",attributes:["USAGEBUL"],
   method:"GeoJSONSeq gzip · оригинална геометрия",
   group:p=>String(p.USAGEBUL??"Неуточнено"),
   processPolygon,fetchData,requiresScope:true,approximate:false};
};
})();
