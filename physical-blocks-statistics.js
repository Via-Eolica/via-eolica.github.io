 




(function(){
"use strict";
const MANIFEST="data/physical-original-manifest.json";
const VERSION="via-eolica-original-geometry-v1";
const SHARD_VERSION="via-eolica-original-geometry-partitioned-v1";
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
 const u=new URL(p.index_url);
 if(u.origin!=="https://raw.githubusercontent.com"||
    !u.pathname.startsWith("/Via-Eolica/via-eolica.github.io/dataset-physical-2025/"))
   throw Error("Недостоверен адрес на оригиналните геометрии.");
 const indexResponse=await fetch(u.href,{cache:"no-store"});
 if(!indexResponse.ok)throw Error("Географският индекс не може да бъде зареден (HTTP "+indexResponse.status+").");
 const index=await indexResponse.json();
 if(index.schema!==SHARD_VERSION||index.simplified!==false||
    index.attribute!=="USAGEBUL"||index.crs!=="EPSG:4326"||
    index.total_features!==1511442||index.total_features!==p.total_features||
    index.source_original_flatgeobuf_sha256!==p.source_original_flatgeobuf_sha256||
    !Array.isArray(index.files)||!index.files.length)
   throw Error("Непълен или непроверен географски индекс.");
 let sum=0;
 for(const file of index.files){
   if(!/^g\d{4}_\d{4}\.geojsonl\.gz$/.test(file.name)||
      !Number.isInteger(file.count)||file.count<1||
      !Number.isInteger(file.bytes)||file.bytes<1||file.bytes>90*1024*1024||
      !Array.isArray(file.bbox)||file.bbox.length!==4||
      !file.bbox.every(Number.isFinite)||!(/^[a-f0-9]{64}$/).test(file.sha256))
     throw Error("Невалиден индекс на оригиналните геометрии.");
   file.url=new URL(file.name,u).href;
   sum+=file.count;
 }
 if(sum!==index.total_features)throw Error("Непълен брой оригинални обекти.");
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

async function fetchFeatures(file,signal){
 if(typeof DecompressionStream!=="function")
   throw Error("Този браузър не поддържа gzip декомпресия. Използвай актуален браузър.");
 const response=await fetch(file.url,{cache:"force-cache",signal});
 if(!response.ok)throw Error("Не може да се зареди територията "+file.name+": HTTP "+response.status);
 const compressed=await response.arrayBuffer();
 if(compressed.byteLength!==file.bytes)
   throw Error("Непълен териториален файл "+file.name+": размерът не съвпада.");
 if(!crypto?.subtle?.digest)throw Error("Не е налична проверка SHA-256 в браузъра.");
 const digest=await crypto.subtle.digest("SHA-256",compressed);
 const sum=[...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,"0")).join("");
 if(sum!==file.sha256)
   throw Error("Неуспешна проверка SHA-256 на оригиналните геометрии: "+file.name);
 const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip"));
 const text=await new Response(stream).text();
 const lines=text.trimEnd().split("\n");
 if(lines.length!==file.count)throw Error("Непълен териториален файл "+file.name+
    " ("+lines.length+" вместо "+file.count+" обекта).");
 return lines;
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
     for(let j=0;j<shards.length;j++){
       if(signal?.aborted)throw new DOMException("Aborted","AbortError");
       const shard=shards[j];progress?.({phase:"loading",done:j,total:shards.length});
       const lines=await fetchFeatures(shard,signal);
       for(let i=0;i<lines.length;i++){
         if(i%300===0){await new Promise(r=>setTimeout(r,0));if(signal?.aborted)throw new DOMException("Aborted","AbortError");}
         const f=JSON.parse(lines[i]);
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
   for(let j=0;j<shards.length;j++){
     const shard=shards[j];progress?.("МЗХ - оригинални геометрии: "+(j+1)+"/"+shards.length);
     const lines=await fetchFeatures(shard);
     for(let i=0;i<lines.length;i++){
       if(i%300===0)await new Promise(r=>setTimeout(r,0));
       const f=JSON.parse(lines[i]);if(!f.geometry||filterByUsage&&!selected.has(String(f.properties?.USAGEBUL??"")))continue;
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
   for(let j=0;j<shards.length;j++){
     const shard=shards[j];
      
     const region=fullZone?t.intersect(polygon,t.bboxPolygon(shard.bbox)):polygon;
     if(!region)continue;
     const regionBox=fullZone?t.bbox(region):bbox;
     progress?.("МЗХ · оригинални геометрии: "+(j+1)+"/"+shards.length+
        " територии; проверени "+analyzed+" обекта.");
     const lines=await fetchFeatures(shard);
     fetched++;
     for(let i=0;i<lines.length;i++){
       analyzed++;
       if(!fullZone&&analyzed>60000)throw Error("Над 60 000 кандидат-обекта. Намали обхвата на полигона.");
       if(analyzed%300===0)await new Promise(r=>setTimeout(r,0));
       const feature=JSON.parse(lines[i]);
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

