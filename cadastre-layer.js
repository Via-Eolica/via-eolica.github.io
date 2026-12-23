/* AGKK INSPIRE cadastral parcels. WMS imagery plus an official, exact-point
   GetFeatureInfo query; no private registry records or invented attributes. */
(function(root){
"use strict";
const ENDPOINT="https://inspire.cadastre.bg/arcgis/services/Cadastral_Parcel/MapServer/WmsServer",ID="via-cadastre";
const lat=(y,n)=>Math.atan(Math.sinh(Math.PI*(1-2*y/n)))*180/Math.PI;
const present=v=>v!==undefined&&v!==null&&!["","null","none","undefined","nan","<null>"].includes(String(v).trim().toLowerCase());
function featureInfoURL(lng,phi,zoom){
 // Query at the centre of an odd-sized, CRS:84 image. In contrast to
 // interpreting a Mercator tile row as a latitude, this places I/J exactly
 // on the selected geographic coordinate even near tile boundaries.
 const z=Math.max(15,Math.min(21,Math.floor(zoom))),span=360/2**z,dy=span*Math.cos(phi*Math.PI/180);
 const params=new URLSearchParams({SERVICE:"WMS",VERSION:"1.3.0",REQUEST:"GetFeatureInfo",CRS:"CRS:84",
  BBOX:[lng-span/2,phi-dy/2,lng+span/2,phi+dy/2].join(","),WIDTH:"257",HEIGHT:"257",LAYERS:"0",QUERY_LAYERS:"0",
  STYLES:"default",FORMAT:"image/png32",TRANSPARENT:"TRUE",INFO_FORMAT:"application/geo+json",I:"128",J:"128",FEATURE_COUNT:"5"});
 return ENDPOINT+"?"+params.toString();
}
function dateLabel(value){
 const str=String(value),m=str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}):(\d{2})\s*(AM|PM))?$/i);
 if(!m||Number(m[1])>12||Number(m[2])>31)return str;
 const d=m[2].padStart(2,"0")+"."+m[1].padStart(2,"0")+"."+m[3];
 if(!m[4])return d;
 const hour=(Number(m[4])%12)+(m[7].toUpperCase()==="PM"?12:0);
 return d+" "+String(hour).padStart(2,"0")+":"+m[5]+":"+m[6];
}
function parcelMetadata(p={}){
 const first=(...keys)=>keys.map(k=>p[k]).find(present),identifier=first("nationalCadastralReference","inspireId_localId","label");
 const rows=[],technical=[];
 const add=(arr,label,v,format=String)=>{if(present(v))arr.push({label,value:format(v)});};
 const a=first("areaValue"),u=first("areaValue_uom");
 if(present(a)){
  const value=Number(a),unit=String(u||"");
  if(Number.isFinite(value)&&/^(m2|m²|sqm)$/i.test(unit)){
   add(rows,"Площ",value,v=>v.toLocaleString("bg-BG",{maximumFractionDigits:2})+" м² · "+(v/10000).toLocaleString("bg-BG",{maximumFractionDigits:4})+" ха");
  }else add(rows,"Площ",a,v=>String(v)+(unit?" "+unit:""));
 }
 add(rows,"Валиден от",first("validFrom"),dateLabel);
 add(rows,"Валиден до",first("validTo"),dateLabel);
 add(rows,"Начало на версията",first("beginLifespanVersion"),dateLabel);
 add(rows,"Край на версията",first("endLifespanVersion"),dateLabel);
 add(rows,"Административна единица (код)",first("administrativeUnit"));
 add(rows,"Основна имотна единица",first("basicPropertyUnit"));
 add(rows,"Кадастрално зониране",first("zoning"));
 add(technical,"INSPIRE локален идентификатор",first("inspireId_localId"));
 add(technical,"INSPIRE пространство от имена",first("inspireId_namespace"));
 add(technical,"INSPIRE версия",first("inspireId_versionId"));
 add(technical,"Уникален служебен идентификатор",first("Unique identifier","ArcGIS for INSPIRE identifier, used in references to the object/feature"));
 add(technical,"Етикет",first("label"));
 add(technical,"Тип геометрия",first("Shape"));
 // st_area/st_perimeter may be geographic-coordinate units, not registered
 // parcel area. Void flags are not values, and never decode unknown codes.
 return {identifier:present(identifier)?String(identifier):null,rows,technical};
}
function parseInfo(body){
 if(!body||body.type!=="FeatureCollection"||!Array.isArray(body.features))throw Error("Невалиден отговор от INSPIRE.");
 return body.features.filter(f=>f?.properties&&typeof f.properties==="object").map(f=>parcelMetadata(f.properties));
}
if(typeof module==="object"&&module.exports){module.exports={featureInfoURL,parcelMetadata,parseInfo,dateLabel};return;}
if(!root.maplibregl)return;
root.maplibregl.addProtocol("viacad",async function(req,controller){
 const [z,x,y]=req.url.slice("viacad://".length).split("/").map(Number),n=2**z;
 const w=x/n*360-180,e=(x+1)/n*360-180,s=lat(y+1,n),north=lat(y,n);
 const q=new URLSearchParams({SERVICE:"WMS",VERSION:"1.3.0",REQUEST:"GetMap",CRS:"CRS:84",BBOX:[w,s,e,north].join(","),WIDTH:"256",HEIGHT:"256",LAYERS:"0",STYLES:"default",FORMAT:"image/png32",TRANSPARENT:"TRUE"});
 const res=await fetch(ENDPOINT+"?"+q,{signal:controller.signal});
 if(!res.ok||!(res.headers.get("content-type")||"").startsWith("image/"))throw Error("INSPIRE WMS "+res.status);
 const im=await createImageBitmap(await res.blob()),c=document.createElement("canvas");c.width=c.height=256;
 const ctx=c.getContext("2d");
 for(let j=0;j<256;j++){const a=(north-lat(y+j/256,n))/(north-s)*im.height,b=(north-lat(y+(j+1)/256,n))/(north-s)*im.height;ctx.drawImage(im,0,a,im.width,b-a,0,j,256,1);}
 im.close();const blob=await new Promise(resolve=>c.toBlob(resolve,"image/png"));return {data:await blob.arrayBuffer()};
});
function getMap(){try{return typeof map!=="undefined"&&map?.getStyle?map:root.map;}catch{return root.map;}}
function node(tag,text){const n=document.createElement(tag);if(text)n.textContent=text;return n;}
function init(){
 const m=getMap(),panel=document.getElementById("panel");if(!m||!panel){setTimeout(init,250);return;}
 if(document.getElementById("cadPanel"))return;
 const el=document.createElement("div");el.className="psec";el.id="cadPanel";
 el.innerHTML='<details><summary style="cursor:pointer">КАДАСТЪР · INSPIRE</summary><label><input type="checkbox" id="cadToggle"> Поземлени имоти</label><div>Непрозрачност <input type="range" min="0" max="100" value="100" id="cadOpacity"></div><small id="cadStatus"></small><div><a target="_blank" rel="noopener" href="https://inspireportal.egov.bg/geonetwork/srv/bul/catalog.search#/metadata/dff067ef-3f35-4921-8f3f-040a745550ae">АГКК / INSPIRE</a></div></details>';
 panel.appendChild(el);
 const cb=el.querySelector("#cadToggle"),op=el.querySelector("#cadOpacity"),status=el.querySelector("#cadStatus");
 let active=null,replaying=false;
 function note(){status.textContent=cb.checked?(m.getZoom()<15?"Увеличете картата (zoom 15+)":"Натиснете върху имот за справка."):"";}
 function dismiss(){if(!active)return;const p=active;active=null;p.controller.abort();p.popup.remove();}
 function ensure(){
  if(!m.getSource(ID))m.addSource(ID,{type:"raster",tiles:["viacad://{z}/{x}/{y}"],tileSize:256,minzoom:15,maxzoom:21,bounds:[22,40,29,45],attribution:"АГКК / INSPIRE"});
  if(!m.getLayer(ID))m.addLayer({id:ID,type:"raster",source:ID,minzoom:15,paint:{"raster-opacity":Number(op.value)/100}});
 }
 cb.onchange=()=>{try{if(cb.checked)ensure();else dismiss();if(m.getLayer(ID))m.setLayoutProperty(ID,"visibility",cb.checked?"visible":"none");note();}catch(e){status.textContent="Кадастър: "+e.message;}};
 op.oninput=()=>{if(m.getLayer(ID))m.setPaintProperty(ID,"raster-opacity",Number(op.value)/100);if(Number(op.value)===0)dismiss();};
 m.on("zoomend",()=>{if(m.getZoom()<15)dismiss();note();});
 m.on("style.load",()=>{if(cb.checked)try{ensure();note();}catch(e){status.textContent="Кадастър: "+e.message;}});
 m.on("error",e=>{if(cb.checked&&e.sourceId===ID)status.textContent="Грешка при зареждане на кадастралния слой."});
 function owns(e){
  if(replaying||!cb.checked||Number(op.value)<=0||m.getZoom()<15||!m.getLayer(ID)||m.getLayoutProperty(ID,"visibility")==="none"||root.wxRulerOn||root.wxAreaMode||!e?.lngLat||!e?.point)return false;
  const target=e.originalEvent?.target;if(target?.closest?.(".maplibregl-marker,.maplibregl-popup"))return false;
  if(root.vePickWindTurbine3D?.(e.point))return false;
  const grid=root.veGridFeatureAt?.(e.point);if(grid&&grid.source!=="native")return false;
  const wind=["ve-wind-projects-turbines","ve-wind-projects-turbines-styled","ve-wind-existing-turbines","ve-wind-existing-turbines-styled"].filter(id=>m.getLayer(id)&&m.getLayoutProperty(id,"visibility")!=="none");
  if(wind.length&&m.queryRenderedFeatures(e.point,{layers:wind}).length)return false;
  return true;
 }
 function rows(box,data){
  const table=node("dl");table.style.cssText="margin:5px 0;display:grid;grid-template-columns:auto minmax(0,1fr);column-gap:9px;row-gap:5px";
  for(const row of data){const dt=node("dt",row.label),dd=node("dd",row.value);dt.style.cssText="opacity:.8";dd.style.cssText="margin:0;overflow-wrap:anywhere;font-weight:600";table.append(dt,dd);}
  box.append(table);
 }
 function record(box,p,multiple){
  const card=node(multiple?"details":"section");
  if(multiple){const label=node("summary",p.identifier?"ПИ "+p.identifier:"Поземлен имот");card.append(label);}else{const title=node("div",p.identifier||"Идентификаторът не е предоставен");title.style.cssText="font-weight:700;font-size:15px;margin:4px 0 7px;overflow-wrap:anywhere";card.append(title);}
  rows(card,p.rows);
  if(p.technical.length){const tech=node("details"),sum=node("summary","Служебни INSPIRE атрибути");tech.append(sum);rows(tech,p.technical);card.append(tech);}
  box.append(card);
 }
 function otherAt(e,list){
  if(list?.length)return true;
  try{
   const layers=m.getStyle().layers.filter(l=>/^(ve-physical-|ve-jica-|ve-geol|soil-bg-|mosv-priority-|ve-flh-)/.test(l.id)&&m.getLayoutProperty(l.id,"visibility")!=="none");
   if(layers.some(l=>l.type==="raster"))return true;
   const vector=layers.filter(l=>l.type!=="raster").map(l=>l.id);
   return vector.length>0&&m.queryRenderedFeatures(e.point,{layers:vector}).length>0;
  }catch{return false;}
 }
 function show(e,list){
  if(!owns(e))return false;
  dismiss();
  const controller=new AbortController(),box=node("div");box.className="ve-cadastre-popup";box.style.cssText="max-height:min(45vh,340px);overflow:auto;padding-right:3px;min-width:210px";
  box.append(node("strong","Поземлен имот · АГКК / INSPIRE"));
  const body=node("div","Зареждане на метаданните…");body.setAttribute("role","status");body.style.marginTop="6px";box.append(body);
  const popup=new root.maplibregl.Popup({maxWidth:"340px",closeOnClick:false}).setLngLat(e.lngLat).setDOMContent(box).addTo(m);
  const p={controller,popup};active=p;
  popup.on("close",()=>{if(active===p){controller.abort();active=null;}});
  if(otherAt(e,list)){
   const btn=node("button","Информация от другите слоеве");btn.type="button";btn.style.cssText="margin-top:8px;display:block;cursor:pointer";
   btn.addEventListener("click",()=>{dismiss();if(root.wxRulerOn||root.wxAreaMode)return;replaying=true;try{m.fire("click",{lngLat:e.lngLat,point:m.project(e.lngLat),originalEvent:e.originalEvent});}finally{replaying=false;}});
   box.append(btn);
  }
  const task=setTimeout(()=>controller.abort(),15000);
  (async()=>{
   try{
    const res=await fetch(featureInfoURL(e.lngLat.lng,e.lngLat.lat,m.getZoom()),{signal:controller.signal});
    if(!res.ok)throw Error("HTTP "+res.status);
    const data=parseInfo(await res.json());
    if(active!==p||controller.signal.aborted)return;
    body.replaceChildren();
    if(!data.length){body.textContent="В тази точка INSPIRE не върна поземлен имот.";return;}
    if(data.length>1)body.append(node("div","Услугата върна "+data.length+" имота в точката. Изберете идентификатор."));
    for(const entry of data)record(body,entry,data.length>1);
   }catch(error){if(active===p)body.textContent=controller.signal.aborted?"Справката изтече. Натиснете имота отново.":"Справката от АГКК е недостъпна. Опитайте отново.";}
   finally{clearTimeout(task);}
  })();
  return true;
 }
 root.veCadastreOwnsClick=owns;root.veCadastreHandleClick=show;
 m.on("click",e=>{if(!owns(e))dismiss();});
 note();
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})(typeof window!=="undefined"?window:globalThis);
