/* Verified cadastral geometry index shared by map and polygon statistics. */
(function(){
"use strict";
const BASE="https://raw.githubusercontent.com/Via-Eolica/via-eolica.github.io/dataset-cadastre-original/";
let pending=null,loaded=null;
const overlap=(a,b)=>a[0]<=b[2]&&b[0]<=a[2]&&a[1]<=b[3]&&b[1]<=a[3];
const sha=s=>typeof s==="string"&&/^[a-f0-9]{64}$/.test(s);
const bounds=b=>Array.isArray(b)&&b.length===4&&b.every(Number.isFinite)&&b[0]<=b[2]&&b[1]<=b[3];
async function load(){
 const response=await fetch(BASE+"manifest.json?v="+Date.now(),{cache:"no-store"});
 if(!response.ok)throw Error("Кадастралните данни не се зареждат (HTTP "+response.status+").");
 const m=await response.json();
 if(m.ready!==true)throw Error("Кадастърът се подготвя: "+Number(m.archive_count||0)+" от 5103 архива.");
 if(m.type!=="via-eolica-cadastre-v2"||m.crs!=="EPSG:4326"||m.archive_count!==5103||m.catalog_count!==5103||
    !Array.isArray(m.files)||!m.files.length||!Array.isArray(m.tiles)||!m.tiles.length||
    !Array.isArray(m.archives)||m.archives.length!==5103)
   throw Error("Кадастралният набор не е пълен или проверен.");
 const codes=new Set(m.archives.map(a=>a.ekatte));
 if(codes.size!==5103||[...codes].some(x=>!/^\d{5}$/.test(x)))throw Error("Дублиран кадастрален архив.");
 let count=0;
 const names=new Set();
 for(const f of m.files){
   if(!/^parts\/k_\d{5}_\d{4}\.geojsonl\.gz$/.test(f.path)||!codes.has(f.ekatte)||names.has(f.path)||
      !Number.isInteger(f.count)||f.count<1||!Number.isInteger(f.bytes)||f.bytes<1||f.bytes>=90*1024*1024||
      !sha(f.sha256)||!bounds(f.bbox))throw Error("Невалиден индекс на кадастралните геометрии.");
   names.add(f.path);count+=f.count;f.url=BASE+f.path+"?v="+f.sha256;
 }
 let tiled=0;
 for(const f of m.tiles){
   if(!/^tiles\/[a-z0-9-]+\.pmtiles$/.test(f.file)||names.has(f.file)||!sha(f.sha256)||!bounds(f.bbox)||
      !Number.isInteger(f.bytes)||f.bytes<1||f.bytes>=90*1024*1024||
      !Number.isInteger(f.input_parcel_count)||f.input_parcel_count<1)throw Error("Невалиден кадастрален архив за картата.");
   names.add(f.file);tiled+=f.input_parcel_count;f.url=BASE+f.file+"?v="+f.sha256;
 }
 const nonempty=m.archives.filter(a=>a.parcel_features!==0);
 const present=new Set(m.files.map(f=>f.ekatte));
 if(count!==m.parcel_features||tiled!==count||present.size!==nonempty.length||nonempty.some(a=>!present.has(a.ekatte)))
   throw Error("Броят на имотите не съвпада с проверения национален индекс.");
 loaded=m;return m;
}
function manifest(){
 if(!pending)pending=load().catch(e=>{pending=null;throw e;});
 return pending;
}
async function features(f){
 if(typeof DecompressionStream!=="function"||!window.crypto?.subtle)
   throw Error("За анализа е нужен актуален браузър с gzip и SHA-256 поддръжка.");
 const response=await fetch(f.url,{cache:"force-cache"});
 if(!response.ok)throw Error("Не се зареждат геометриите за ЕКАТТЕ "+f.ekatte+" (HTTP "+response.status+").");
 const bytes=await response.arrayBuffer();
 if(bytes.byteLength!==f.bytes)throw Error("Непълен кадастрален файл: "+f.name);
 const hash=await crypto.subtle.digest("SHA-256",bytes);
 const checksum=[...new Uint8Array(hash)].map(x=>x.toString(16).padStart(2,"0")).join("");
 if(checksum!==f.sha256)throw Error("Контролната сума на кадастралния файл не съвпада: "+f.name);
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
 const text=await new Response(stream).text(),lines=text.trimEnd().split("\n");
 if(lines.length!==f.count)throw Error("Непълен брой имоти в "+f.name);
 return lines;
}
window.veCadastreData={manifest,features,overlap,get loaded(){return loaded;}};
window.veCadastreStatsReady=()=>manifest().then(()=>true).catch(()=>false);
})();
