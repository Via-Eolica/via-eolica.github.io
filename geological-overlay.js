/* Via Eolica – MRRB geological hazards; tiles for display, full FGB for statistics. */
(function(){
"use strict";
const base=new URL("data/geological/",document.baseURI);
const url=name=>new URL(name,base).href;
let manifest,fgbPromise,protocolPromise,started=false;
const archives=new Map(),fullGeometry=new Map();
const controls=new Map(), prefix="ve-geology-";
const attribution='<a href="https://gis.mrrb.government.bg/KGR/" target="_blank" rel="noopener">МРРБ · Геоложки опасности, 31.10.2025</a>';
const mk=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
function ref(){try{return typeof map!=="undefined"&&map?.getStyle?map:window.map;}catch(_){return window.map;}}
function script(name,global){
 if(window[global])return Promise.resolve(window[global]);
 return new Promise((ok,fail)=>{const s=mk("script");s.src=name;s.onload=()=>window[global]?ok(window[global]):fail(Error("Липсва "+global));s.onerror=()=>fail(Error("Грешка при зареждане "+name));document.head.append(s);});
}
async function fgb(){if(!fgbPromise)fgbPromise=script("vendor/flatgeobuf-geojson.min.js","flatgeobuf").catch(e=>{fgbPromise=null;throw e;});return fgbPromise;}
async function loadStats(c){
 if(!fullGeometry.has(c.id))fullGeometry.set(c.id,(async()=>{
  const lib=await fgb(),deserialize=lib.deserialize||lib.geojson?.deserialize;
  if(typeof deserialize!=="function")throw Error("Неподдържана библиотека FlatGeobuf.");
  const res=await fetch(url(c.statisticsFile));if(!res.ok)throw Error("HTTP "+res.status);
  const bytes=new Uint8Array(await res.arrayBuffer()),features=[];
  for await(const f of deserialize(bytes))features.push(f);
  if(features.length!==c.spatialCount)throw Error("Непълен брой оригинални геометрии.");
  return {type:"FeatureCollection",features};
 })().catch(e=>{fullGeometry.delete(c.id);throw e;}));
 return fullGeometry.get(c.id);
}
window.veGeologicalStatsSources=()=>manifest?manifest.layers.map(c=>({
 id:prefix+c.id,name:"МРРБ · "+c.name,available:true,selected:!!controls.get(c.id)?.cb.checked,
 attribute:c.hazardField,attributes:c.fields,group:p=>String(p[c.hazardField]??"Неуточнено"),
 method:"FlatGeobuf · пълни геометрии"+(c.repairs.length?" (коригирани дефекти)":""),
 fetchData:()=>loadStats(c)
})):[];

// Use a separate MapLibre protocol name to avoid replacing the existing physical-block/FLH protocol.
async function ensureProtocol(){
 if(!protocolPromise)protocolPromise=script("vendor/pmtiles.js","pmtiles").then(pm=>{
  // Short, unambiguous custom URLs; request bytes directly rather than rewriting nested URLs.
  maplibregl.addProtocol("vegeology",async(req,controller)=>{
   const match=/^vegeology:\/\/([a-z]+)\/(\d+)\/(\d+)\/(\d+)$/.exec(req.url);
   if(!match)throw Error("Invalid geological tile URL: "+req.url);
   const id=match[1];if(!manifest.layers.some(c=>c.id===id))throw Error("Unknown geological archive");
   if(!archives.has(id))archives.set(id,new pm.PMTiles(url(id+".pmtiles")));
   const result=await archives.get(id).getZxy(+match[2],+match[3],+match[4],controller?.signal);
   return {data:result?.data||new ArrayBuffer(0)};
  });
 }).catch(e=>{protocolPromise=null;throw e;});
 return protocolPromise;
}
function order(m){
 const soil=m.getLayer("soil-bg-fill");
 if(!soil)return;
 const ids=m.getStyle().layers.map(l=>l.id);
 const geology=ids.filter(id=>id.startsWith(prefix));
 if(!geology.length)return;
 const index=ids.indexOf("soil-bg-fill");
 if(geology.every((id,i)=>ids[index-geology.length+i]===id))return;
 for(const id of geology)m.moveLayer(id,"soil-bg-fill");
}
function popup(m,e,c){
 if(!e.features?.length)return;
 const box=mk("div"),title=mk("strong",c.name);box.append(title);
 for(const [k,v] of Object.entries(e.features[0].properties||{}))box.append(mk("div",k+": "+String(v)));
 box.append(mk("small","МРРБ · 31.10.2025 · ориентировъчни данни"));
 new maplibregl.Popup({maxWidth:"340px"}).setLngLat(e.lngLat).setDOMContent(box).addTo(m);
}
async function init(){
 if(started)return;
 const m=ref(), panel=document.getElementById("panel"),soil=document.getElementById("soilPanel");
 if(!m||!panel||!soil){setTimeout(init,250);return;}
 started=true;
 try{
  const response=await fetch(url("manifest.json"));if(!response.ok)throw Error("HTTP "+response.status);
  const cfg=await response.json();
  if(cfg.ready!==true||cfg.layers?.length!==9)return; // Require technically validated dataset.
  manifest=cfg;
 }catch(e){console.warn("Geological hazards unavailable:",e);return;}
 const section=mk("div");section.id="veGeologicalPanel";section.className="psec";
 const detail=mk("details"),title=mk("summary","ГЕОЛОЖКИ ОПАСНОСТИ");title.style.cursor="pointer";detail.append(title);
 const note=mk("small","МРРБ · 31.10.2025. Картите имат неопределеност и не заменят инженерно-геоложко проучване.");detail.append(note);
 for(const c of manifest.layers){
  const id=prefix+c.id, row=mk("div");row.style.cssText="margin:8px 0";
  const label=mk("label"),cb=mk("input");cb.type="checkbox";label.append(cb,document.createTextNode(" "+c.name));row.append(label);
  const opacity=mk("input");opacity.type="range";opacity.min="0";opacity.max="100";opacity.value="75";opacity.setAttribute("aria-label","Непрозрачност: "+c.name);
  const opacityLabel=mk("label","Непрозрачност ");opacityLabel.append(opacity);row.append(opacityLabel);
  const legend=mk("div");legend.style.cssText="font-size:11px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px";
  for(const entry of c.legend){const item=mk("span"),sw=mk("span");sw.style.cssText="display:inline-block;width:12px;height:12px;border:1px solid #777;margin-right:5px;background:"+entry.color;item.append(sw,document.createTextNode(entry.label));legend.append(item);}
  row.append(mk("small",c.hazardField+" · "+(c.legendSource==="QML"?"оригинална QGIS легенда":"работна неофициална легенда")),legend);
  const status=mk("small");status.setAttribute("role","status");row.append(status);detail.append(row);
  controls.set(c.id,{cb,opacity,status});let clickBound=false, generation=0;
  let usingFull=false,pendingFull=false,watchdog;
  const color=["match",["get",c.hazardField],...c.legend.flatMap(x=>[x.value,x.color]),"#888888"];
  const anchor=()=>m.getLayer("soil-bg-fill")?"soil-bg-fill":m.getStyle().layers.find(l=>l.type==="symbol")?.id;
  function showLayer(vector){
   if(!m.getLayer(id))m.addLayer({id,type:"fill",source:id,...(vector?{"source-layer":c.id}:{}),paint:{"fill-color":color,"fill-opacity":Number(opacity.value)/100,"fill-outline-color":"#696969"}},anchor());
   if(!clickBound){m.on("click",id,e=>popup(m,e,c));clickBound=true;}
   m.setLayoutProperty(id,"visibility",cb.checked?"visible":"none");order(m);
  }
  async function fallback(){
   if(!cb.checked||usingFull||pendingFull)return;
   pendingFull=true;clearTimeout(watchdog);status.textContent="Зареждане на резервни геометрии…";
   try{
    const geo=await loadStats(c);
    if(!cb.checked)return;
    if(m.getLayer(id))m.removeLayer(id);
    if(m.getSource(id))m.removeSource(id);
    m.addSource(id,{type:"geojson",data:geo,attribution});usingFull=true;showLayer(false);
    status.textContent="";
   }catch(e){status.textContent="Грешка при зареждане: "+e.message;console.warn("Geological fallback",c.id,e);}
   finally{pendingFull=false;}
  }
  async function toggle(){
   const token=++generation;clearTimeout(watchdog);
   if(!cb.checked){if(m.getLayer(id))m.setLayoutProperty(id,"visibility","none");status.textContent="";return;}
   status.textContent="Зареждане…";
   try{
    if(m.getSource(id)){showLayer(!usingFull);status.textContent="";return;}
    usingFull=false;
    // At national zooms below the tile minimum use full geometry so layer can still be displayed.
    if(m.getZoom()<5){await fallback();return;}
    await ensureProtocol();if(token!==generation||!cb.checked)return;
    m.addSource(id,{type:"vector",tiles:["vegeology://"+c.id+"/{z}/{x}/{y}"],minzoom:5,maxzoom:12,bounds:[c.bounds[0],c.bounds[2],c.bounds[1],c.bounds[3]],attribution});
    showLayer(true);
    watchdog=setTimeout(()=>{if(cb.checked&&!usingFull&&(!m.getSource(id)||!m.isSourceLoaded(id)))fallback();},8000);
   }catch(e){console.warn("Geological PMTiles",c.id,e);await fallback();}
  }
  cb.addEventListener("change",toggle);
  opacity.addEventListener("input",()=>{if(m.getLayer(id))m.setPaintProperty(id,"fill-opacity",Number(opacity.value)/100);});
  m.on("style.load",()=>{usingFull=false;if(cb.checked)toggle();});
  m.on("sourcedata",e=>{if(cb.checked&&e.sourceId===id&&m.getSource(id)&&m.isSourceLoaded(id))status.textContent="";});
  m.on("error",e=>{if(cb.checked&&e.sourceId===id&&!usingFull)fallback();});
 }
 // Reference map, not a statistically analyzable vector layer.
 if(manifest.raster?.enabled===true){
  const r=manifest.raster,id=prefix+"risk",label=mk("label"),cb=mk("input");cb.type="checkbox";label.append(cb,document.createTextNode(" Обща карта на геоложкия риск (PDF)"));detail.append(label);
  const opacity=mk("input");opacity.type="range";opacity.min="0";opacity.max="100";opacity.value="50";opacity.setAttribute("aria-label","Непрозрачност на растера");detail.append(opacity);
  const toggle=()=>{if(cb.checked&&!m.getSource(id)){m.addSource(id,{type:"image",url:url(r.image),coordinates:r.coordinates,attribution});m.addLayer({id,type:"raster",source:id,paint:{"raster-opacity":Number(opacity.value)/100}},m.getLayer("soil-bg-fill")?"soil-bg-fill":undefined);}if(m.getLayer(id))m.setLayoutProperty(id,"visibility",cb.checked?"visible":"none");order(m);};
  cb.onchange=toggle;opacity.oninput=()=>{if(m.getLayer(id))m.setPaintProperty(id,"raster-opacity",Number(opacity.value)/100);};m.on("style.load",()=>{if(cb.checked)toggle();});
 }
 const source=mk("a","Източник и ограничения · МРРБ");source.href="https://gis.mrrb.government.bg/KGR/";source.target="_blank";source.rel="noopener";detail.append(source);section.append(detail);soil.after(section);
 let pending=false;
 const schedule=()=>{if(pending)return;pending=true;setTimeout(()=>{pending=false;const s=document.getElementById("soilPanel");if(s&&s.nextElementSibling!==section)s.after(section);try{order(m);}catch(e){console.warn(e);}},100);};
 new MutationObserver(schedule).observe(panel,{childList:true});
 m.on("styledata",schedule);m.on("style.load",schedule);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
