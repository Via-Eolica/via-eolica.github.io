/* Via Eolica – MRRB geological hazards; full GeoJSON for display and statistics. */
(function(){
"use strict";
const base=new URL("data/geological/",document.baseURI);
const url=name=>new URL(name,base).href;
let manifest,started=false;
const fullGeometry=new Map();
const controls=new Map(), prefix="ve-geology-";
const attribution='<a href="https://gis.mrrb.government.bg/KGR/" target="_blank" rel="noopener">МРРБ · Геоложки опасности, 31.10.2025</a>';
const mk=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
function ref(){try{return typeof map!=="undefined"&&map?.getStyle?map:window.map;}catch(_){return window.map;}}
async function loadStats(c){
 if(!fullGeometry.has(c.id))fullGeometry.set(c.id,(async()=>{
  const res=await fetch(url(c.displayFile));if(!res.ok)throw Error("HTTP "+res.status);
  const geo=await res.json();
  if(geo.type!=="FeatureCollection"||geo.features?.length!==c.spatialCount)throw Error("Непълен брой оригинални геометрии.");
  return geo;
 })().catch(e=>{fullGeometry.delete(c.id);throw e;}));
 return fullGeometry.get(c.id);
}
window.veGeologicalStatsSources=()=>manifest?manifest.layers.map(c=>({
 id:prefix+c.id,name:"МРРБ · "+c.name,available:true,selected:!!controls.get(c.id)?.cb.checked,
 attribute:c.hazardField,attributes:c.fields,group:p=>String(p[c.hazardField]??"Неуточнено"),
 method:"GeoJSON · пълни геометрии"+(c.repairs.length?" (коригирани дефекти)":""),
 fetchData:()=>loadStats(c)
})):[];

function order(m){
 const soil=m.getLayer("soil-bg-fill");
 if(!soil)return;
 const ids=(m.getStyle()?.layers||[]).map(l=>l.id);
 const geology=ids.filter(id=>id.startsWith(prefix));
 if(!geology.length)return;
 const index=ids.indexOf("soil-bg-fill");
 if(geology.every((id,i)=>ids[index-geology.length+i]===id))return;
 for(const id of geology)m.moveLayer(id,"soil-bg-fill");
}
function popup(m,e,c){
 if(window.veCadastreOwnsClick?.(e))return;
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
  if(cfg.ready!==true||cfg.displayFormat!=="GeoJSON"||cfg.layers?.length!==9||!cfg.layers.every(c=>c.displayFile===c.id+".geojson"))throw Error("Непълен GeoJSON набор."); // Require technically validated dataset.
  manifest=cfg;
 }catch(e){console.warn("Geological hazards unavailable:",e);started=false;setTimeout(init,4000);return;}
 const section=mk("div");section.id="veGeologicalPanel";section.className="psec";
 const detail=mk("details"),title=mk("summary","ГЕОЛОЖКИ ОПАСНОСТИ – 2025");title.style.cursor="pointer";detail.open=true;detail.append(title);
 const note=mk("small","МРРБ · 31.10.2025. Картите имат неопределеност и не заменят инженерно-геоложко проучване.");detail.append(note);
 const actions=mk("div");actions.className="ve-bulk-actions";
 const all=mk("button","Всички"),none=mk("button","Нито един");
 all.type=none.type="button";
 for(const [button,enabled] of [[all,true],[none,false]]){
  button.addEventListener("click",event=>{
   event.preventDefault();event.stopPropagation();
   // Includes each of the nine hazards and the overview risk image.
   for(const input of detail.querySelectorAll('input[type="checkbox"]')){
    if(input.checked!==enabled)input.click();
   }
  });
 }
 actions.append(all,none);detail.append(actions);
 for(const c of manifest.layers){
  const id=prefix+c.id, row=mk("div");row.style.cssText="margin:8px 0";
  const label=mk("label"),cb=mk("input");cb.type="checkbox";label.append(cb,document.createTextNode(" "+c.name));row.append(label);
  const opacity=mk("input");opacity.type="range";opacity.min="0";opacity.max="100";opacity.value="75";opacity.setAttribute("aria-label","Непрозрачност: "+c.name);
  const opacityLabel=mk("label","Непрозрачност ");opacityLabel.append(opacity);row.append(opacityLabel);
  const legend=mk("div");legend.style.cssText="font-size:11px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px";
  for(const entry of c.legend){const item=mk("span"),sw=mk("span");sw.style.cssText="display:inline-block;width:12px;height:12px;border:1px solid #777;margin-right:5px;background:"+entry.color;item.append(sw,document.createTextNode(entry.label));legend.append(item);}
  row.append(mk("small",c.hazardField),legend);
  const status=mk("small");status.setAttribute("role","status");row.append(status);detail.append(row);
  controls.set(c.id,{cb,opacity,status});let clickBound=false,generation=0;
  // MapLibre match branch labels must be integers; MRRB hazard values are decimals.
  // Match thousandths without changing source properties or statistical values.
  const scaled=["round",["*",["to-number",["get",c.hazardField],-999],1000]];
  const color=["match",scaled,...c.legend.flatMap(x=>[Math.round(Number(x.value)*1000),x.color]),"#888888"];
  const anchor=()=>m.getLayer("soil-bg-fill")?"soil-bg-fill":m.getStyle()?.layers?.find(l=>l.type==="symbol")?.id;
  async function toggle(){
   const token=++generation;
   if(!cb.checked){if(m.getLayer(id))m.setLayoutProperty(id,"visibility","none");status.textContent="";return;}
   status.textContent="Зареждане…";
   try{
    if(!m.getSource(id)){
     const geo=await loadStats(c);
     if(token!==generation||!cb.checked)return;
     // A style change may have occurred while the full GeoJSON was downloading.
     // The style.load handler below will retry using the cached geometry.
     if(!m.getStyle()?.layers)return;
     m.addSource(id,{type:"geojson",data:geo,attribution});
    }
    if(!m.getLayer(id)){
     m.addLayer({id,type:"fill",source:id,paint:{"fill-color":color,"fill-opacity":Number(opacity.value)/100,"fill-outline-color":"#696969"}},anchor());
    }
    if(!m.getLayer(id))throw Error("Картният слой не е създаден.");
    if(!clickBound){m.on("click",id,e=>popup(m,e,c));clickBound=true;}
    m.setLayoutProperty(id,"visibility","visible");
    order(m);
    if(m.isSourceLoaded(id))status.textContent="";
   }catch(e){status.textContent="Грешка при зареждане: "+e.message;console.warn("Geological GeoJSON",c.id,e);}
  }
  cb.addEventListener("change",toggle);
  opacity.addEventListener("input",()=>{if(m.getLayer(id))m.setPaintProperty(id,"fill-opacity",Number(opacity.value)/100);});
  m.on("style.load",()=>{if(cb.checked)toggle();});
  m.on("sourcedata",e=>{if(cb.checked&&e.sourceId===id&&m.getSource(id)&&m.isSourceLoaded(id))status.textContent="";});
  m.on("error",e=>{if(cb.checked&&e.sourceId===id)status.textContent="Грешка при зареждане: "+(e.error?.message||"GeoJSON");});
 }
 // Cropped reference map, not a statistically analyzable vector layer.
 if(manifest.raster?.enabled===true&&manifest.raster.clippedToNationalBoundary===true){
  const r=manifest.raster,id=prefix+"risk",row=mk("div"),label=mk("label"),cb=mk("input");cb.type="checkbox";
  row.style.cssText="margin:10px 0";label.append(cb,document.createTextNode(" Обща карта на геоложкия риск – 2025"));row.append(label);
  const opacity=mk("input");opacity.type="range";opacity.min="0";opacity.max="100";opacity.value="70";opacity.setAttribute("aria-label","Непрозрачност на общата карта");
  const opLabel=mk("label","Непрозрачност ");opLabel.append(opacity);row.append(opLabel);
  const legend=mk("div");legend.style.cssText="font-size:11px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px";
  for(const entry of r.legend){
   const item=mk("span"),sw=mk("span");sw.style.cssText="display:inline-block;width:12px;height:12px;border:1px solid #777;margin-right:5px;background:"+entry.color;
   item.append(sw,document.createTextNode(entry.label));legend.append(item);
  }
  row.append(mk("small","Ниво на геоложкия риск"),legend);
  row.append(mk("small","МРРБ · Геологически институт – БАН · М 1:1 300 000. Изрязан растер по границата на България (geoBoundaries, 2019)."));
  const status=mk("small");status.setAttribute("role","status");row.append(status);detail.append(row);
  const anchor=()=>m.getStyle()?.layers?.find(l=>l.id!==id&&l.id.startsWith(prefix))?.id||
    (m.getLayer("soil-bg-fill")?"soil-bg-fill":m.getLayer("bg-danube")?"bg-danube":undefined);
  function toggle(){
   try{
    if(!cb.checked){if(m.getLayer(id))m.setLayoutProperty(id,"visibility","none");status.textContent="";return;}
    status.textContent="Зареждане…";
    // MapLibre 4.7.1 image sources reject the attribution option. Credit is in the legend above.
    if(!m.getSource(id))m.addSource(id,{type:"image",url:url(r.image),coordinates:r.coordinates});
    if(!m.getSource(id))throw Error("Източникът на обзорната карта не е създаден.");
    if(!m.getLayer(id))m.addLayer({id,type:"raster",source:id,paint:{"raster-opacity":Number(opacity.value)/100,"raster-fade-duration":0}},anchor());
    if(!m.getLayer(id))throw Error("Обзорният слой не е създаден.");
    m.setLayoutProperty(id,"visibility","visible");
    order(m);
    if(m.isSourceLoaded(id))status.textContent="";
   }catch(e){status.textContent="Грешка при зареждане: "+e.message;console.warn("Geological reference image",e);}
  }
  cb.addEventListener("change",toggle);
  opacity.addEventListener("input",()=>{if(m.getLayer(id))m.setPaintProperty(id,"raster-opacity",Number(opacity.value)/100);});
  m.on("style.load",()=>{if(cb.checked)toggle();});
  m.on("sourcedata",e=>{if(cb.checked&&e.sourceId===id&&m.getSource(id)&&m.isSourceLoaded(id))status.textContent="";});
  m.on("error",e=>{if(cb.checked&&e.sourceId===id)status.textContent="Грешка при зареждане: "+(e.error?.message||"PNG");});
 }
 const source=mk("a","Източник и ограничения · МРРБ");source.href="https://gis.mrrb.government.bg/KGR/";source.target="_blank";source.rel="noopener";detail.append(source);section.append(detail);soil.after(section);
 let pending=false;
 const schedule=()=>{if(pending)return;pending=true;setTimeout(()=>{pending=false;const s=document.getElementById("soilPanel");if(s&&s.nextElementSibling!==section)s.after(section);try{order(m);}catch(e){console.warn(e);}},100);};
 new MutationObserver(schedule).observe(panel,{childList:true});
 m.on("styledata",schedule);m.on("style.load",schedule);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();

