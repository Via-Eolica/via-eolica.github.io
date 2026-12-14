/* Via Eolica — historical Bulgarian cadastral parcels from B. Yurukov's
 * publicly shared GeoJSON archive. Bbox-indexed small gzip GeoJSONSeq parts
 * are hosted separately on GitHub Raw; no new backend or local file selector.
 * Geometries were rounded UPSTREAM: visualization/search only, NOT accurate
 * cadastral area intersections or authoritative/current property boundaries.
 */
(function(){
"use strict";
const STATE="data/cadastre/yurukov-manifest.json";
const VERSION="via-eolica-yurukov-cadastre-activation-v1";
const INDEX_VERSION="via-eolica-yurukov-cadastre-v1";
const ZOOM=12, MAX_VISIBLE=12, MAX_BYTES=28*1024*1024;
const NAME="veYurukovCadastrePanel";
const HI="ve-yurukov-cadastre-highlight";
function mapRef(){
 try{if(typeof map!=="undefined"&&map&&map.addSource)return map;}catch(_){}
 return window.map?.addSource?window.map:null;
}
const overlap=(a,b)=>a[0]<=b[2]&&b[0]<=a[2]&&a[1]<=b[3]&&b[1]<=a[3];
function bboxFeature(feature){
 let box=[Infinity,Infinity,-Infinity,-Infinity];
 const stack=[feature.geometry?.coordinates];
 while(stack.length){
   const arr=stack.pop();
   if(!Array.isArray(arr)||!arr.length)continue;
   if(typeof arr[0]==="number"){
     box[0]=Math.min(box[0],arr[0]);box[1]=Math.min(box[1],arr[1]);
     box[2]=Math.max(box[2],arr[0]);box[3]=Math.max(box[3],arr[1]);
   }else stack.push(...arr);
 }
 return box;
}
function init(){
 const map=mapRef(),panel=document.getElementById("panel");
 if(!map||!panel){setTimeout(init,400);return;}
 if(document.getElementById(NAME))return;
 const section=document.createElement("section");section.id=NAME;
 const title=document.createElement("strong");title.className="ve-yurukov-title";
 title.textContent="КАДАСТЪР · ИМОТИ (АРХИВ)";
 const label=document.createElement("label");label.className="ve-yurukov-enabled";
 const enabled=document.createElement("input");enabled.id="veYurukovCadastreEnabled";
 enabled.type="checkbox";enabled.disabled=true;
 const labelText=document.createElement("span");labelText.textContent="Поземлени имоти — исторически данни";
 label.append(enabled,labelText);
 const note=document.createElement("p");note.className="ve-yurukov-note";
 note.textContent="Архивът на Боян Юруков (2025). Геометриите са с намалена координатна точност. Само за визуализация и търсене, не за точни площи.";
 const status=document.createElement("div");status.id="veYurukovStatus";
 status.setAttribute("role","status");status.setAttribute("aria-live","polite");
 status.textContent="Проверка на кадастралния архив…";
 const search=document.createElement("div");search.className="ve-yurukov-search";
 const input=document.createElement("input");input.id="veYurukovCadnum";
 input.type="search";input.autocomplete="off";input.placeholder="Кадастрален идентификатор";
 input.setAttribute("aria-label","Търси поземлен имот по кадастрален идентификатор");
 input.disabled=true;
 const go=document.createElement("button");go.type="button";go.textContent="Търси";go.disabled=true;
 search.append(input,go);
 const hint=document.createElement("small");
 hint.textContent="Приближи до мащаб 12+ за автоматично зареждане на границите. Търсенето работи по пълния кадастрален идентификатор.";
 section.append(title,label,note,search,hint,status);
 const anchor=panel.querySelector("#cadPanel")||panel.querySelector("#vePhysicalPanel");
 if(anchor)anchor.insertAdjacentElement("afterend",section);
 else panel.append(section);
 let index=null,active=new Map(),sequence=0,searchBusy=false;
 const setStatus=msg=>{status.textContent=msg;};
 const wanted=()=>enabled.checked&&index&&map.isStyleLoaded()&&map.getZoom()>=ZOOM;

 function removeVisible(){
   for(const [key] of active){
     for(const suffix of ["-fill","-line"]){
       const id="ve-ycad-"+key+suffix;
       if(map.getLayer(id))map.removeLayer(id);
     }
     if(map.getSource("ve-ycad-"+key))map.removeSource("ve-ycad-"+key);
   }
   active.clear();
 }
 function initLayer(file,features){
   const key=file.name.replace(/[^\da-z]/gi,"_");
   const id="ve-ycad-"+key;
   if(map.getSource(id))return;
   const sourceData={type:"FeatureCollection",features};
   map.addSource(id,{type:"geojson",data:sourceData,
     attribution:"Кадастър (архив): Боян Юруков / АГКК, приблизителни GeoJSON граници"});
   const anchor=(map.getStyle().layers||[]).find(x=>x.type==="symbol")?.id;
   map.addLayer({id:id+"-fill",type:"fill",source:id,minzoom:ZOOM,
     paint:{"fill-color":"#dd9962","fill-opacity":0.065}},anchor);
   map.addLayer({id:id+"-line",type:"line",source:id,minzoom:ZOOM,
     paint:{"line-color":"#a45726","line-opacity":0.9,
       "line-width":["interpolate",["linear"],["zoom"],12,0.5,16,1.3]}},anchor);
   map.on("click",id+"-fill",e=>{
     if(!e.features?.length)return;
     const props=e.features[0].properties||{};
     const box=document.createElement("div");
     const h=document.createElement("strong");h.textContent="Поземлен имот (архив 2025)";box.append(h);
     for(const [key,label] of [["cadnum","Идентификатор"],["oldident","Стар идентификатор"],
       ["AREA","Записана площ (m²)"],["purptype","Предназначение"],
       ["usetype","Начин на трайно ползване"],["proptype","Вид собственост"]]){
       if(props[key]===undefined||props[key]===null||props[key]==="")continue;
       const row=document.createElement("div");
       row.textContent=label+": "+String(props[key]);box.append(row);
     }
     const caveat=document.createElement("small");
     caveat.textContent="Исторически и приблизителни граници. Проверете актуалните данни в КАИС.";
     box.append(caveat);
     new maplibregl.Popup({maxWidth:"350px"}).setLngLat(e.lngLat).setDOMContent(box).addTo(map);
   });
   active.set(key,file.name);
 }
 async function loadPart(file){
   if(!index)throw Error("Няма географски индекс.");
   const response=await fetch(file.url,{cache:"force-cache"});
   if(!response.ok)throw Error("Кадастралният файл не е достъпен: HTTP "+response.status);
   const bytes=await response.arrayBuffer();
   if(bytes.byteLength!==file.bytes)throw Error("Непълен кадастрален файл: "+file.name);
   if(!crypto?.subtle?.digest||typeof DecompressionStream!=="function")
     throw Error("Браузърът не поддържа проверена gzip декомпресия.");
   const hash=await crypto.subtle.digest("SHA-256",bytes);
   const hex=[...new Uint8Array(hash)].map(n=>n.toString(16).padStart(2,"0")).join("");
   if(hex!==file.sha256)throw Error("Грешка при проверка SHA-256: "+file.name);
   const text=await new Response(new Blob([bytes]).stream().pipeThrough(
     new DecompressionStream("gzip"))).text();
   const lines=text.trimEnd().split("\n");
   if(lines.length!==file.count)throw Error("Грешен брой имоти във "+file.name);
   return lines.map(line=>JSON.parse(line));
 }
 async function refresh(){
   const turn=++sequence;
   if(!wanted()){
     removeVisible();
     if(!index)return;
     if(!enabled.checked)setStatus("Слоят е изключен.");
     else if(map.getZoom()<ZOOM)setStatus("Приближи до мащаб 12+ за кадастралните имоти.");
     return;
   }
   const b=map.getBounds();
   const bounds=[b.getWest(),b.getSouth(),b.getEast(),b.getNorth()];
   const candidates=index.files.filter(f=>overlap(bounds,f.bbox));
   const bytes=candidates.reduce((n,f)=>n+f.bytes,0);
   if(candidates.length>MAX_VISIBLE||bytes>MAX_BYTES){
     removeVisible();
     setStatus("Обхватът е твърде голям ("+candidates.length+
       " файла). Приближи картата, за да заредим имотите.");
     return;
   }
   const next=new Set(candidates.map(f=>f.name));
   for(const [key,name] of active){
     if(!next.has(name)){
       const id="ve-ycad-"+key;
       for(const suffix of ["-fill","-line"]){
         if(map.getLayer(id+suffix))map.removeLayer(id+suffix);
       }
       if(map.getSource(id))map.removeSource(id);
       active.delete(key);
     }
   }
   let loaded=0;
   for(const f of candidates){
     if(turn!==sequence||!wanted())return;
     const key=f.name.replace(/[^\da-z]/gi,"_");
     if(active.has(key)){loaded++;continue;}
     setStatus("Зареждане на историческия кадастър "+(loaded+1)+"/"+
       candidates.length+" територии…");
     try{
       const features=await loadPart(f);
       if(turn!==sequence||!wanted())return;
       initLayer(f,features);
     }catch(e){setStatus("Грешка при зареждане: "+e.message);console.error(e);return;}
     loaded++;
   }
   if(turn===sequence){
     setStatus(candidates.length?
       "Показани "+loaded+" териториални файла · исторически граници, неофициална точност.":
       "Няма кадастрални данни в този обхват.");
   }
 }
 let debounce;
 function queue(){
   clearTimeout(debounce);
   debounce=setTimeout(refresh,250);
 }
 async function findParcel(){
   if(searchBusy||!index)return;
   const id=input.value.trim();
   const match=/^(\d{5})\./.exec(id);
   if(!match){setStatus("Въведи пълен идентификатор, например 12345.678.9.");return;}
   const parts=index.files.filter(f=>f.ekatte===match[1]);
   if(!parts.length){setStatus("Не е намерено землище "+match[1]+" в архива.");return;}
   if(parts.length>150){setStatus("Твърде много части за тази територия. Приближи картата.");return;}
   searchBusy=true;go.disabled=true;
   try{
     let feature=null;
     for(let i=0;i<parts.length;i++){
       setStatus("Търсене на имот "+id+": "+(i+1)+"/"+parts.length+" файла…");
       const list=await loadPart(parts[i]);
       feature=list.find(x=>String(x.properties?.cadnum||"")===id);
       if(feature)break;
     }
     if(!feature){setStatus("Имотът не е намерен в историческия архив.");return;}
     const bbox=bboxFeature(feature);
     if(!bbox.every(Number.isFinite))throw Error("Невалидна геометрия на имота.");
     if(!map.getSource(HI))map.addSource(HI,{type:"geojson",data:feature});
     else map.getSource(HI).setData(feature);
     if(!map.getLayer(HI+"-line")){
       map.addLayer({id:HI+"-line",type:"line",source:HI,
         paint:{"line-color":"#e34f18","line-width":3}});
       map.addLayer({id:HI+"-fill",type:"fill",source:HI,
         paint:{"fill-color":"#e34f18","fill-opacity":0.14}});
     }
     map.fitBounds([[bbox[0],bbox[1]],[bbox[2],bbox[3]]],
       {padding:80,maxZoom:17,duration:700});
     setStatus("Намерен имот "+id+". Историческа, приблизителна граница.");
   }catch(e){setStatus("Неуспешно търсене: "+e.message);console.error(e);}
   finally{searchBusy=false;go.disabled=false;}
 }
 go.addEventListener("click",findParcel);
 input.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();findParcel();}});
 enabled.addEventListener("change",queue);
 map.on("moveend",queue);
 map.on("zoomend",queue);
 map.on("style.load",()=>{active.clear();queue();});
 async function loadIndex(){
   const response=await fetch(STATE,{cache:"no-store"});
   if(!response.ok)throw Error("Липсва манифестът за кадастралния архив.");
   const activation=await response.json();
   if(activation.schema!==VERSION||activation.ready!==true||!
      activation.index_url)throw Error(activation.reason||"Архивът все още се подготвя.");
   const url=new URL(activation.index_url);
   if(url.origin!=="https://raw.githubusercontent.com"||
     !url.pathname.startsWith("/Via-Eolica/via-eolica.github.io/dataset-cadastre-yurukov-2025/"))
     throw Error("Непроверен източник на кадастралните данни.");
   const r=await fetch(url.href,{cache:"no-store"});
   if(!r.ok)throw Error("Не е достъпен националният индекс на имотите.");
   const m=await r.json();
   if(m.schema!==INDEX_VERSION||m.ready!==true||m.parcel_locality_files!==5123||
      m.parcel_features!==activation.parcel_features||
      m.shard_count!==activation.shard_count||
      !Array.isArray(m.files)||m.files.length!==m.shard_count||m.authoritative!==false)
      throw Error("Непълен или непроверен кадастрален индекс.");
   let total=0;
   for(const f of m.files){
     if(!/^p_\d{5}_[a-f0-9]{12}_\d{4}\.geojsonl\.gz$/.test(f.name)||
       !/^\d{5}$/.test(f.ekatte)||
       !Number.isInteger(f.count)||f.count<1||f.count>2500||
       !Number.isInteger(f.bytes)||f.bytes<1||f.bytes>80*1024*1024||
       !Array.isArray(f.bbox)||f.bbox.length!==4||!f.bbox.every(Number.isFinite)||
       !/^[a-f0-9]{64}$/.test(f.sha256))throw Error("Невалидни кадастрални файлове.");
     total+=f.count;
     f.url=new URL(f.name,url).href;
   }
   if(total!==m.parcel_features)throw Error("Невалиден общ брой кадастрални имоти.");
   index=m;
   enabled.disabled=false;input.disabled=false;go.disabled=false;
   setStatus("Налични "+m.parcel_features.toLocaleString("bg-BG")+
     " исторически имота в "+m.parcel_locality_files+" територии.");
 }
 loadIndex().catch(e=>{setStatus("Кадастралният архив не е активен: "+e.message);console.info(e.message);});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);
else init();
})();
