/* Via Eolica cadastral parcels overlay: activates only after the national
   PMTiles manifest has been published alongside all 28 provincial archives.
   Not currently injected into main map; incomplete data must never be shown
   as a complete national cadastral layer. */
(function () {
"use strict";
const SOURCE_PREFIX="ve-kais-", LINE_PREFIX="ve-kais-line-",
      FILL_PREFIX="ve-kais-fill-";
function mapInstance(){
  try {if(typeof map!=="undefined"&&map&&map.addSource)return map;}catch(_){}
  return window.map&&window.map.addSource?window.map:null;
}
async function initialize(){
 const m=mapInstance();
 if(!m){setTimeout(initialize,300);return;}
 const base=(window.VIA_EOLICA_CADASTRE_BASE_URL||"data/cadastre/").replace(/\/?$/,"/");
 let manifest;
 try {
   const response=await fetch(new URL("manifest.json",new URL(base,document.baseURI)).href);
   if(!response.ok)return;
   manifest=await response.json();
 }catch(_){return;}
 if(manifest.type!=="via-eolica-cadastre"||
    manifest.catalog_count!==5103||
    manifest.provinces?.length!==28 ||
    manifest.provinces.some(p=>!p.file||!p.sha256||!p.input_parcel_count)) {
   console.error("Incomplete cadastral dataset. Refusing to load.");
   return;
 }
 if(document.getElementById("veCadastrePanel"))return;
 const control=document.createElement("section");control.id="veCadastrePanel";
 control.style.cssText="font:13px system-ui,sans-serif;position:fixed;right:12px;top:270px;z-index:9998;background:#fffc;border:1px solid #b6a8a2;padding:10px;border-radius:8px;max-width:320px;box-shadow:0 2px 9px #0002";
 const label=document.createElement("label");label.style.cssText="display:flex;align-items:center;gap:7px;cursor:pointer";
 const checkbox=document.createElement("input");checkbox.type="checkbox";
 const title=document.createElement("strong");title.textContent="Кадастър · поземлени имоти";
 label.append(checkbox,title);
 const caption=document.createElement("div");caption.style.cssText="font-size:11px;color:#666;margin:5px 0";
 caption.textContent="28 областни PMTiles архива · показва границите при приближаване.";
 const status=document.createElement("div");status.setAttribute("role","status");status.style.cssText="font-size:11px;color:#444;margin-top:5px";
 control.append(label,caption,status);document.body.append(control);
 let protocol,configured=false;
 const popupFields=["cadnum","oldident","ekatte","AREA","purptype","usetype"];
 function showPopup(e){
   if(!e.features?.length)return;
   const f=e.features[0],div=document.createElement("div");
   const h=document.createElement("strong");h.textContent="Поземлен имот";div.append(h);
   for(const key of popupFields){
     const value=f.properties?.[key];if(value===undefined||value===null||value==="")continue;
     const item=document.createElement("div");item.textContent=key+": "+String(value);div.append(item);
   }
   new maplibregl.Popup({maxWidth:"330px"}).setLngLat(e.lngLat).setDOMContent(div).addTo(m);
 }
 function attach(){
   if(!window.pmtiles)throw Error("Липсва PMTiles библиотеката.");
   if(!protocol){protocol=new window.pmtiles.Protocol();
      maplibregl.addProtocol("kais",protocol.tile);}
   for(let i=0;i<manifest.provinces.length;i++){
     const p=manifest.provinces[i], id=SOURCE_PREFIX+i,
       line=LINE_PREFIX+i,fill=FILL_PREFIX+i;
     const url=new URL(p.file,new URL(base,document.baseURI)).href;
     if(!m.getSource(id)){
       protocol.add(new window.pmtiles.PMTiles(url));
       m.addSource(id,{type:"vector",url:"kais://"+url,
         attribution:"Кадастрални данни от предоставения архив"});
     }
     if(!m.getLayer(fill)){
       m.addLayer({id:fill,type:"fill",source:id,"source-layer":"cadastral_parcels",
         minzoom:11,paint:{"fill-color":"#E3A06B","fill-opacity":0.035}});
       m.on("click",fill,showPopup);
     }
     if(!m.getLayer(line)){
       m.addLayer({id:line,type:"line",source:id,"source-layer":"cadastral_parcels",
         minzoom:11,paint:{"line-color":"#944E32","line-width":["interpolate",["linear"],["zoom"],11,0.2,15,0.9],"line-opacity":0.85}});
     }
     m.setLayoutProperty(line,"visibility","visible");
     m.setLayoutProperty(fill,"visibility","visible");
   }
   configured=true;
 }
 checkbox.addEventListener("change",()=>{
   if(!checkbox.checked){
     for(let i=0;i<28;i++)for(const id of [LINE_PREFIX+i,FILL_PREFIX+i])
       if(m.getLayer(id))m.setLayoutProperty(id,"visibility","none");
     status.textContent="Слоят е скрит.";return;
   }
   try{attach();status.textContent="Активен. Приближи до 11+ за кадастралните имоти.";}
   catch(e){checkbox.checked=false;status.textContent="Грешка: "+e.message;console.error(e);}
 });
 m.on("style.load",()=>{if(configured&&checkbox.checked)try{attach();}catch(e){status.textContent=e.message;}});
}
function main(){
 if(window.pmtiles){initialize();return;}
 const script=document.createElement("script");script.src="https://unpkg.com/pmtiles@4.3.0/dist/pmtiles.js";
 script.onload=initialize;script.onerror=()=>console.error("PMTiles library unavailable");
 document.head.append(script);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",main);else main();
})();
