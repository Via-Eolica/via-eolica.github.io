/* Via Eolica - JICA historical water, 18 full-resolution GeoJSON overlays.
   Each layer loads only when selected. The original GeoPackage is unchanged. */
(function () {
"use strict";
const GROUPS = [
 {name:"Хидрография", items:[
 ["H_BgRiver","Реки",69356,"line","#1789c7"],
 ["H_BgRiver_LRS","Реки – LRS",562,"line","#67b7dc"],
 ["H_BgLake","Езера",6039,"fill","#53a5cf"],
 ["H_BgDanube","Дунав",1,"fill","#09619d"],
 ["H_BgIsland","Дунавски острови",127,"fill","#bba865"],
 ["H_BgChannel","Канали",16339,"line","#39adb2"]]},
 {name:"Водосбори и басейни",items:[
 ["H_BgCatchment","Водосбори",1162,"fill","#b1a6dd"],
 ["H_BgRiverBasin","Речни басейни",119,"fill","#816fc2"],
 ["H_BgRBD","Басейнови райони",4,"fill","#6553a7"],
 ["N_EU_Catchments","Трансгранични водосбори",15,"fill","#b3aacc"],
 ["N_EU_WaterObjects","Трансгранични водни обекти",2725,"fill","#4787be"]]},
 {name:"Водна инфраструктура",items:[
 ["I_Channel_Pipe","Тръбопроводи и канали",2005,"line","#c48835"],
 ["I_Dam","Язовирни стени",157,"fill","#ba7441"],
 ["I_Dikes","Диги",2221,"line","#bd985a"],
 ["I_Pump_Station","Помпени станции",673,"point","#da725a"],
 ["I_Water_Intake","Водовземания",150,"point","#bd4c6a"],
 ["I_Comp_Basin","Изравнителни басейни",400,"point","#b5834e"],
 ["I_Irrigation_System","Напоителни системи",288,"fill","#da993e"]]}
];
const all = GROUPS.flatMap(g=>g.items);
window.veJicaStatsSources=function(){
 return all.filter(cfg=>{
   const cb=document.querySelector('input[data-jica="'+cfg[0]+'"]');
   return cb&&cb.checked;
 }).map(cfg=>({
   id:cfg[0],name:"JICA · "+cfg[1],type:cfg[3],
   attributes:(()=>{
     const keys=new Set();
     const features=cache.get(cfg[0])?.features||[];
     for(const feature of features.slice(0,100)){
       for(const key of Object.keys(feature.properties||{}))keys.add(key);
     }
     return [...keys].sort((a,b)=>a.localeCompare(b,"bg"));
   })(),
   fetchData:()=>fetchLayer(cfg[0])
 }));
};
const cache = new Map(), pending = new Map();
let busy = 0;
const icon = (color) => '<span aria-hidden="true" style="display:inline-block;width:12px;height:12px;border-radius:3px;background:'+color+';margin-right:6px;vertical-align:middle"></span>';
function getMap() {
 try { if (typeof map !== "undefined" && map && map.addSource) return map; } catch(_){}
 return window.map && window.map.addSource ? window.map : null;
}
function layerIds(id){return [ "ve-jica-"+id+"-fill","ve-jica-"+id+"-outline","ve-jica-"+id+"-line","ve-jica-"+id+"-circle" ]; }
function urlFor(id){return "jica/"+id+".geojson.gz";}
async function fetchLayer(id) {
 if(cache.has(id)) return cache.get(id);
 if(pending.has(id)) return pending.get(id);
 const job=(async()=>{
   const response=await fetch(urlFor(id));
   if(!response.ok) throw Error("HTTP "+response.status+" за "+id);
   if(!window.DecompressionStream) throw Error("Браузърът не поддържа DecompressionStream");
   const stream=response.body.pipeThrough(new DecompressionStream("gzip"));
   const text=await new Response(stream).text();
   const data=JSON.parse(text);
   if(data.type!=="FeatureCollection"||!Array.isArray(data.features)) throw Error("Невалиден GeoJSON: "+id);
   cache.set(id,data);
   return data;
 })();
 pending.set(id,job);
 try {return await job;} finally {pending.delete(id);}
}
function show(m, cfg, geo) {
 const [id,label,expected,type,color]=cfg, sid="ve-jica-"+id;
 if(!m.getSource(sid))m.addSource(sid,{type:"geojson",data:geo,attribution:"JICA — исторически водни данни"});
 const before=(m.getStyle().layers||[]).find(l=>l.type==="symbol");
 const beforeId=before?before.id:undefined;
 if(type==="fill"){
   if(!m.getLayer(sid+"-fill")) m.addLayer({id:sid+"-fill",type:"fill",source:sid,
     paint:{"fill-color":color,"fill-opacity":0.19}},beforeId);
   if(!m.getLayer(sid+"-outline")) m.addLayer({id:sid+"-outline",type:"line",source:sid,
     paint:{"line-color":color,"line-opacity":0.86,"line-width":1.1}},beforeId);
 }else if(type==="line"){
   if(!m.getLayer(sid+"-line"))m.addLayer({id:sid+"-line",type:"line",source:sid,
     paint:{"line-color":color,"line-opacity":0.88,"line-width":1.4}},beforeId);
 }else{
   if(!m.getLayer(sid+"-circle"))m.addLayer({id:sid+"-circle",type:"circle",source:sid,
     paint:{"circle-color":color,"circle-radius":4.5,"circle-stroke-color":"#fff","circle-stroke-width":1}},beforeId);
 }
 for(const lid of layerIds(id)) if(m.getLayer(lid))m.setLayoutProperty(lid,"visibility","visible");
}
function hide(m,id){for(const lid of layerIds(id))if(m.getLayer(lid))m.setLayoutProperty(lid,"visibility","none");}
function popup(m){
 const container=document.createElement("div");
 container.style.cssText="font-size:13px;max-height:250px;overflow:auto;min-width:170px";
 return container;
}
function init(){
 const m=getMap(); if(!m){setTimeout(init,500);return;}
 const panel=document.getElementById("panel")||document.getElementById("jicaPanelHost");
 if(!panel){setTimeout(init,500);return;}
 if(document.getElementById("veJicaPanel"))return;
 const root=document.createElement("section");root.id="veJicaPanel";
 root.style.cssText="font:13px system-ui,sans-serif;line-height:1.45;max-height:48vh;overflow-y:auto;margin:8px 0;padding:9px;border:1px solid #93b3c9;border-radius:8px;background:rgba(255,255,255,.94);color:#16334d";
 const heading=document.createElement("details");heading.open=!!document.getElementById("jicaPanelHost");
 const summary=document.createElement("summary");summary.style.cssText="font-weight:700;cursor:pointer";
 summary.textContent="JICA · Водни слоеве (18)";
 heading.append(summary);
 const message=document.createElement("div");message.style.cssText="font-size:11px;color:#596c7a;margin:5px 0";
 message.textContent="Исторически данни · EPSG:4326 за картата · без опростяване. Включвай слоевете поотделно.";
 heading.append(message);
 const status=document.createElement("div"); status.setAttribute("role","status"); status.style.cssText="font-size:11px;margin:6px 0;color:#315d77";
 heading.append(status);
 const statusMsg=(msg)=>{status.textContent=msg;};
 for(const g of GROUPS){
   const details=document.createElement("details");details.style.margin="6px 0";
   const title=document.createElement("summary");title.textContent=g.name;title.style.cssText="font-weight:600;cursor:pointer";
   details.append(title);
   for(const cfg of g.items){
     const [id,label,count,type,color]=cfg;
     const row=document.createElement("label");
     row.style.cssText="display:flex;align-items:center;gap:4px;padding:4px 0;cursor:pointer";
     const cb=document.createElement("input");cb.type="checkbox";cb.dataset.jica=id;cb.style.marginRight="5px";
     const swatch=document.createElement("span");swatch.style.cssText="width:12px;height:12px;border-radius:3px;background:"+color+";flex:none";
     const text=document.createElement("span");text.textContent=label+" ("+count.toLocaleString("bg-BG")+")";
     row.append(cb,swatch,text); details.append(row);
     cb.addEventListener("change",async()=>{
       if(!cb.checked){hide(m,id);statusMsg("");return;}
       cb.disabled=true;busy++;statusMsg("Зареждане: "+label+"…");
       try{
         const data=await fetchLayer(id);
         if(data.features.length!==count)throw Error(id+": "+data.features.length+" обекта вместо "+count);
         if(cb.checked)show(m,cfg,data);
         statusMsg("Зареден слой: "+label+" ("+count+" обекта).");
       }catch(e){cb.checked=false;statusMsg("Грешка: "+e.message);console.error("JICA",id,e);}
       finally{cb.disabled=false;busy--;}
     });
   }
   heading.append(details);
 }
 root.append(heading);panel.append(root);
 // Re-enable selected layers if the main app swaps basemap style.
 m.on("style.load",()=>{for(const cfg of all){
    const cb=root.querySelector('input[data-jica="'+cfg[0]+'"]');
    if(cb&&cb.checked&&cache.has(cfg[0]))try{show(m,cfg,cache.get(cfg[0]));}catch(e){console.warn(e);}
 }});
 const clicks=all.flatMap(cfg=>layerIds(cfg[0]).map(id=>[id,cfg[1]]));
 m.on("click",e=>{
    if(window.veCadastreOwnsClick?.(e))return;
    let hits=[];
    for(const [id,name] of clicks){
      if(!m.getLayer(id))continue;
      try{const fs=m.queryRenderedFeatures(e.point,{layers:[id]});if(fs.length){hits=fs;break;}}catch(_){}
    }
    if(!hits.length)return;
    const f=hits[0],div=popup(m);
    const heading=document.createElement("strong");heading.textContent=f.layer.id.replace(/^ve-jica-/,"").replace(/-(fill|outline|line|circle)$/,"");
    div.append(heading);
    Object.entries(f.properties||{}).slice(0,20).forEach(([k,v])=>{
      const row=document.createElement("div");row.textContent=k+": "+String(v);div.append(row);
    });
    new maplibregl.Popup({maxWidth:"320px"}).setLngLat(e.lngLat).setDOMContent(div).addTo(m);
 });
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);
else init();
})();

