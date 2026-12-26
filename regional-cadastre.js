/* Via Eolica: cadastral thematic layers for the Northeast planning region.
 * Source geometry is owner-provided KAIS; display reads the verified, immutable compressed GeoJSONL shards already hosted by Via Eolica.
 * No sharing of private original ZIPs, or address/owner name attributes.
 */
(function(root){
"use strict";
const SOURCE="ve-ne-cadastre", OVERVIEW=SOURCE+"-overview", MIN_ZOOM=9, DETAIL_ZOOM=12, MAX_FEATURES=125000;
const PROVINCES={"Варна":158,"Добрич":215,"Шумен":149,"Търговище":190};
const COLORS={
 territory:{
  "1":"#a93700","2":"#b2b2b2","3":"#fdebb2","4":"#74b276",
  "5":"#98dbf2","6":"#888888","7":"#4e4e4e","8":"#a93700","9":"#fdebb2","10":"#74b276"
 },
 ownership:{
  "друг неуточнен":"#ffffff","няма данни":"#ffffff","държавна публична":"#036fff",
  "държавна частна":"#98dbf3","общинска публична":"#ff0200","общинска частна":"#fe7f81",
  "частна":"#fed282","кооперативна":"#feff01","обществени организации":"#fc6002",
  "чужди физически и юридически лица":"#ff01c4","религиозни организации":"#a4ff76",
  "съсобственост":"#a63800","изключителна държавна":"#024da7",
  "изключителна държавна собственост":"#024da7",
  "стопанисвано от държавата":"#c1d2ff","стопанисвани от държавата":"#c1d2ff",
  "стопанисвана от държавата по чл. 14а от звсгзгф":"#c1d2ff",
  "стопанисвано от общината":"#ffbebf","стопанисвани от общината":"#ffbebf"
 }
};
const THEMES=[
 {id:"territory",title:"Вид територия",key:"purp",field:"purpcode",description:"Цветовете са извлечени от предоставената легенда КВС. Защитената територия без аналог е сива; нарушената е съпоставена с тъмносивия клас. Защитените подвидове запазват цвета на основния вид."},
 {id:"purpose",title:"Предназначение (НТП)",key:"use",field:"usecode",description:"Производни нюанси от цветовете на вида територия, според най-често срещания в данните вид за всеки НТП код. Не е отделна оригинална легенда МРРБ."},
 {id:"ownership",title:"Вид собственост",key:"prop",field:"propcode",description:"Цветовете са извлечени от предоставената легенда КВС. Категории без еднозначен аналог са сиви."}
];
const collator=new Intl.Collator("bg");
const unique=a=>[...new Set(a)].sort(collator.compare);
function validateManifest(m){
 if(!m||m.schema!=="via-eolica-regional-cadastre-shards-v1"||!m.ready||m.crs!=="EPSG:4326"||m.archive_count!==712||m.expected_archives!==712||m.successful_archives!==712||!Array.isArray(m.settlements)||m.settlements.length!==712||m.errors?.length)throw Error("Непълен или непроверен кадастър за СИ район.");
 let count=0,partCount=0,bytes=0; const groups={},codes=new Set(),paths=new Set();
 if(!/^[a-f0-9]{40}$/.test(m.dataset_commit)||m.data_base!==`https://raw.githubusercontent.com/Via-Eolica/via-eolica.github.io/${m.dataset_commit}/`)throw Error("Невалиден източник на кадастрални данни.");
 for(const x of m.settlements){
   if(!/^\d{5}$/.test(x.code)||codes.has(x.code)||!PROVINCES[x.province]||!x.municipality||!x.land||!Number.isInteger(x.count)||x.count<=0||!Array.isArray(x.bbox)||x.bbox.length!==4||!x.bbox.every(Number.isFinite)||x.bbox[0]>x.bbox[2]||x.bbox[1]>x.bbox[3])throw Error("Невалиден запис в кадастралния индекс.");
   if(!Array.isArray(x.parts)||!x.parts.length)throw Error("Липсват файлове за "+x.code);
   let subtotal=0;
   for(const p of x.parts){
    if(!new RegExp("^parts/k_"+x.code+"_\\d{4}\\.geojsonl\\.gz$").test(p.path)||paths.has(p.path)||!Number.isInteger(p.count)||p.count<=0||!Number.isInteger(p.bytes)||p.bytes<=0||!/^[a-f0-9]{64}$/.test(p.sha256)||!Array.isArray(p.bbox)||p.bbox.length!==4||!p.bbox.every(Number.isFinite)||p.bbox[0]>p.bbox[2]||p.bbox[1]>p.bbox[3])throw Error("Невалиден кадастрален файл: "+x.code);
    paths.add(p.path);subtotal+=p.count;partCount++;bytes+=p.bytes;
   }
   if(subtotal!==x.count)throw Error("Несъответствие на кадастралните файлове: "+x.code);
   codes.add(x.code);groups[x.province]=(groups[x.province]||0)+1;count+=x.count;
 }
 for(const [p,n] of Object.entries(PROVINCES))if(groups[p]!==n)throw Error("Непълен обхват: "+p);
 if(count!==m.parcel_count||count!==1454509||partCount!==m.part_count||partCount!==972||bytes!==m.bytes)throw Error("Несъответствие на броя имоти.");
 if(!m.classification||!["purp","use","prop"].every(k=>Array.isArray(m.classification[k])&&m.classification[k].length&&m.classification[k].reduce((n,x)=>n+x.count,0)===count))throw Error("Липсва класификация.");
 return m;
}
function selection(rows,scope){return rows.filter(r=>(!scope.province||r.province===scope.province)&&(!scope.municipality||r.municipality===scope.municipality)&&(!scope.land||r.code===scope.land));}
function intersect(a,b){return a[0]<=b[2]&&b[0]<=a[2]&&a[1]<=b[3]&&b[1]<=a[3];}
function extent(rows){return rows.reduce((a,x)=>[Math.min(a[0],x.bbox[0]),Math.min(a[1],x.bbox[1]),Math.max(a[2],x.bbox[2]),Math.max(a[3],x.bbox[3])],[Infinity,Infinity,-Infinity,-Infinity]);}
function geometryBBox(geometry){
 const b=[Infinity,Infinity,-Infinity,-Infinity];
 function visit(c){if(!Array.isArray(c)||!c.length)return;if(typeof c[0]==="number"){const x=c[0],y=c[1];b[0]=Math.min(b[0],x);b[1]=Math.min(b[1],y);b[2]=Math.max(b[2],x);b[3]=Math.max(b[3],y);}else for(const item of c)visit(item);}
 visit(geometry?.coordinates);return b;
}
const permitted=["cadnum","oldident","ekatte","AREA","PERIM","purpcode","purptype","usecode","usetype","propcode","proptype","cattype"];
function normalizeFeature(f,code){
 if(!f.geometry||!["Polygon","MultiPolygon"].includes(f.geometry.type)||String(f.properties?.ekatte??"").padStart(5,"0")!==code||!f.properties?.cadnum)throw Error("Невалиден имот в землище "+code);
 const geomBox=geometryBBox(f.geometry);
 if(!geomBox.every(Number.isFinite)||geomBox[0]<19||geomBox[1]<40||geomBox[2]>30||geomBox[3]>45)throw Error("Невалидна геометрия: "+code);
 const properties={scope_ekatte:code};for(const k of permitted)if(f.properties[k]!==null&&f.properties[k]!==undefined)properties[k]=f.properties[k];
 return {feature:{type:"Feature",geometry:f.geometry,properties},bbox:geomBox};
}
async function decodePart(bytes,part,code){
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
 if(digest!==part.sha256||bytes.byteLength!==part.bytes)throw Error("Несъответствие на контролна сума: "+part.path);
 const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
 const raw=await new Response(stream).text();
 const features=raw.split("\n").filter(x=>x.trim()).map(x=>normalizeFeature(JSON.parse(x),code));
 if(features.length!==part.count)throw Error("Несъответствие на брой имоти: "+part.path);
 return features;
}
function purposeColor(code,group){
 if(!code)return "#8b8b8b";
 // Same base hue as the dominant source territory category, with derived shades.
 // The shade is a visualization convention, not a purported KVS classification.
 let hash=0;for(const c of code)hash=(Math.imul(31,hash)+c.charCodeAt(0))>>>0;
 const base=COLORS.territory[group]||"#888888";
 const shade=((hash%17)-8)/22;
 return "#"+[1,3,5].map(i=>{const x=parseInt(base.slice(i,i+2),16),v=shade<0?x*(1+shade):x+(255-x)*shade;return Math.round(v).toString(16).padStart(2,"0");}).join("");
}
function palette(theme,entries){
 const byCode=new Map();
 for(const item of entries){
  const code=String(item.code??"");const prior=byCode.get(code);
  if(!prior||prior.count<item.count)byCode.set(code,item);
 }
 return [...byCode.entries()].sort((a,b)=>a[1].label.localeCompare(b[1].label,"bg")).map(([code,item])=>{
   const label=item.label||"Няма стойност",norm=label.toLocaleLowerCase("bg").trim();
   const color=theme.id==="purpose"?purposeColor(code,item.palette_group):theme.id==="territory"?(COLORS.territory[code]||"#999999"):(COLORS.ownership[norm]||"#999999");
   return {code,label,color,group:item.palette_group??null};
 });
}
function layerFilter(codes,scopeCodes,field){
 return ["all",["in",["get","scope_ekatte"],["literal",scopeCodes]],["in",["to-string",["coalesce",["get",field],""]],["literal",codes]]];
}
function themeColor(field,values){return ["match",["to-string",["coalesce",["get",field],""]],...values.flatMap(x=>[x.code,x.color]),"#999999"];}
if(typeof module==="object"&&module.exports){module.exports={validateManifest,selection,intersect,extent,palette,themeColor,layerFilter,THEMES,MIN_ZOOM,normalizeFeature,decodePart,geometryBBox};return;}
const blank=()=>({type:"FeatureCollection",features:[]});
function loadPMTiles(){
 if(root.pmtiles?.Protocol)return Promise.resolve(root.pmtiles);
 return new Promise((resolve,reject)=>{
  const script=node("script");script.src=new URL("vendor/pmtiles.js",document.baseURI).href;
  script.onload=()=>root.pmtiles?.Protocol?resolve(root.pmtiles):reject(Error("Липсва PMTiles библиотеката."));
  script.onerror=()=>reject(Error("PMTiles библиотеката не се зарежда."));document.head.append(script);
 });
}
function node(tag,text){const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;}
function mapInstance(){try{return typeof map!=="undefined"&&map?.getStyle?map:root.map;}catch{return root.map;}}
async function initialize(){
 const m=mapInstance(),host=document.getElementById("panel");if(!m||!host){setTimeout(initialize,300);return;}
 if(document.getElementById("veRegionalCadastrePanel"))return;
 const section=node("section");section.className="psec";section.id="veRegionalCadastrePanel";
 const details=node("details");details.append(node("summary","КАДАСТЪР · СИ РАЙОН"));
 const status=node("div","Проверка на кадастралните данни…");status.setAttribute("role","status");details.append(status);section.append(details);host.append(section);
 const base=new URL(String(root.VIA_EOLICA_NE_CADASTRE_BASE||"data/cadastre-ne/").replace(/\/?$/,"/"),document.baseURI);
 let manifest;try{const r=await fetch(new URL("manifest.json",base));if(!r.ok)throw Error("HTTP "+r.status);manifest=validateManifest(await r.json());}catch(e){status.textContent="Регионалният кадастър не е наличен: "+e.message;return;}
 const rows=manifest.settlements,byCode=new Map(rows.map(r=>[r.code,r]));
 const states=[];let serial=0,popup=null,busy=false,replay=false,queued=false,abort=null,mode="overview",protocol=null,overviewReady=false,overviewError=null;
 const bbox=()=>{const b=m.getBounds();return [b.getWest(),b.getSouth(),b.getEast(),b.getNorth()];};
 const selected=s=>selection(rows,{province:s.province.value,municipality:s.municipality.value,land:s.land.value});
 const currentCodes=s=>selected(s).map(x=>x.code);
 function setOptions(el,opts,first,keep=true){
  const old=el.value;el.replaceChildren();let def=node("option",first);def.value="";el.append(def);
  for(const [value,name] of opts){const option=node("option",name);option.value=value;el.append(option);}
  if(keep&&opts.some(([v])=>v===old))el.value=old;
 }
 function labelled(container,label,element){
  const l=node("label");l.style.cssText="display:flex;flex-direction:column;gap:3px;margin:6px 0";l.append(node("span",label),element);container.append(l);
 }
 const headerText=node("div",manifest.parcel_count.toLocaleString("bg-BG")+" имота · 712 архива · Варна, Добрич, Шумен, Търговище");
 const credit=node("a","Източник: АГКК / КАИС — Отворени данни");credit.href="https://kais.cadastre.bg/bg/OpenData";credit.target="_blank";credit.rel="noopener noreferrer";credit.style.cssText="font-size:11px;display:block";details.insertBefore(credit,status);
 headerText.style.cssText="font-size:11px;margin:5px 0";details.insertBefore(headerText,status);
 const labelToggle=node("input");labelToggle.type="checkbox";labelToggle.checked=true;
 const labelControl=node("label");labelControl.style.cssText="display:flex;align-items:center;gap:6px;margin:6px 0";labelControl.append(labelToggle,node("span","Идентификатори на имотите"));details.insertBefore(labelControl,status);
 labelToggle.onchange=()=>apply();
 for(const theme of THEMES){
  const t=node("details");t.className="ve-ne-theme";t.style.cssText="border-top:1px solid #8885;margin:6px 0;padding-top:5px";t.append(node("summary",theme.title));
  const l=node("label"),enabled=node("input");enabled.type="checkbox";l.append(enabled,node("span"," Покажи "+theme.title.toLowerCase()));t.append(l);
  const scopeProvince=node("select"),scopeMunicipality=node("select"),scopeLand=node("select");
  for(const select of [scopeProvince,scopeMunicipality,scopeLand])select.style.cssText="width:100%;max-width:100%;";
  setOptions(scopeProvince,unique(rows.map(x=>x.province)).map(p=>[p,p]),"Всички 4 области",false);
  labelled(t,"Област",scopeProvince);labelled(t,"Община",scopeMunicipality);labelled(t,"Землище",scopeLand);
  let s={theme,enabled,province:scopeProvince,municipality:scopeMunicipality,land:scopeLand,classes:new Map(),colors:palette(theme,manifest.classification[theme.key]),opacity:node("input"),note:node("small")};states.push(s);
  function municipalityOpts(){const pool=scopeProvince.value?rows.filter(x=>x.province===scopeProvince.value):[];setOptions(scopeMunicipality,unique(pool.map(x=>x.municipality)).map(x=>[x,x]),"Всички общини");scopeMunicipality.disabled=!scopeProvince.value;landOpts();}
  function landOpts(){const pool=scopeProvince.value&&scopeMunicipality.value?rows.filter(x=>x.province===scopeProvince.value&&x.municipality===scopeMunicipality.value):[];setOptions(scopeLand,pool.slice().sort((a,b)=>collator.compare(a.land,b.land)).map(x=>[x.code,`${x.land} (${x.code})`]),"Всички землища");scopeLand.disabled=!scopeMunicipality.value;}
  municipalityOpts();
  const fit=node("button","Приближи до избрания обхват");fit.type="button";fit.onclick=()=>{const items=selected(s);if(items.length){const a=extent(items);m.fitBounds([[a[0],a[1]],[a[2],a[3]]],{padding:40,maxZoom:16});}};t.append(fit);
  s.opacity.type="range";s.opacity.min="0";s.opacity.max="100";s.opacity.value="60";labelled(t,"Непрозрачност",s.opacity);
  const legends=node("details");legends.append(node("summary","Легенда и филтри"));const desc=node("small",theme.description);desc.style.display="block";legends.append(desc);
  if(theme.id!=="purpose"){const url=theme.id==="territory"?"https://gis.mrrb.government.bg/mrr_libs/tlibs/mrrb_images/kvs_vidt_legend.png":"https://gis.mrrb.government.bg/mrr_libs/tlibs/mrrb_images/kvs_vids_legend.png";const a=node("a","Оригинална легенда на МРРБ");a.href=url;a.target="_blank";a.rel="noopener noreferrer";legends.append(a);}
  const buttons=node("div");for(const [title,checked] of [["Всички",true],["Нито един",false]]){const b=node("button",title);b.type="button";b.onclick=()=>{s.classes.forEach(x=>{x.checked=checked;});apply();refresh();};buttons.append(b);}
  legends.append(buttons);const search=node("input");search.type="search";search.placeholder="Търси клас или код";search.style.width="100%";legends.append(search);const list=node("div");list.style.cssText="max-height:230px;overflow:auto";
  for(const x of s.colors){const row=node("label");row.dataset.search=(x.label+" "+x.code).toLocaleLowerCase("bg");row.style.cssText="display:flex;align-items:flex-start;gap:5px;margin:3px 0";const cb=node("input");cb.type="checkbox";cb.checked=true;cb.onchange=()=>{apply();refresh();};s.classes.set(x.code,cb);const sw=node("span");sw.style.cssText="display:inline-block;width:12px;height:12px;border:1px solid #888;background:"+x.color+";flex:none";row.append(cb,sw,node("span",x.label+(x.code?" ("+x.code+")":"")));list.append(row);}
  search.oninput=()=>{const q=search.value.toLocaleLowerCase("bg").trim();for(const row of list.children)row.style.display=row.dataset.search.includes(q)?"flex":"none";};legends.append(list);t.append(legends,s.note);details.append(t);
  enabled.onchange=()=>{apply();refresh();}; scopeProvince.onchange=()=>{municipalityOpts();apply();refresh();};scopeMunicipality.onchange=()=>{landOpts();apply();refresh();};scopeLand.onchange=()=>{apply();refresh();};
  s.opacity.oninput=apply;s.opacity.onchange=refresh;
 }
 const fillId=(s,kind="detail")=>(kind==="overview"?OVERVIEW:SOURCE)+"-"+s.theme.id;
 const lineId=(s,kind="detail")=>fillId(s,kind)+"-line";
 const labelId=kind=>(kind==="overview"?OVERVIEW:SOURCE)+"-labels";
 const enabledStates=()=>states.filter(s=>s.enabled.checked&&Number(s.opacity.value)>0&&[...s.classes.values()].some(x=>x.checked));
 function layerOptions(kind){return kind==="overview"?{source:OVERVIEW,"source-layer":"parcels",minzoom:MIN_ZOOM}:{source:SOURCE,minzoom:DETAIL_ZOOM};}
 function ensure(){
  if(!m.getSource(SOURCE))m.addSource(SOURCE,{type:"geojson",data:blank(),buffer:64,maxzoom:18,tolerance:0.1,attribution:"АГКК / КАИС — Отворени данни; Via Eolica"});
  if(overviewReady&&!m.getSource(OVERVIEW)){
   const url=new URL("data/cadastre-ne/overview.pmtiles",document.baseURI).href;
   if(!protocol){
    protocol=new root.pmtiles.Protocol();
    protocol.add(new root.pmtiles.PMTiles(url));
    root.maplibregl.addProtocol("nepmtiles",(request,abortController)=>protocol.tile({...request,url:request.url.replace(/^nepmtiles:/,"pmtiles:")},abortController));
   }
   m.addSource(OVERVIEW,{type:"vector",url:"nepmtiles://"+url,attribution:"АГКК / КАИС — Отворени данни; Via Eolica (обзорни векторни плочки)"});
  }
  const style=m.getStyle(), anchor=(style.layers||[]).find(l=>l.id.startsWith("wxnat-")||l.id.startsWith("ve-wind-")||l.type==="symbol")?.id;
  const font=(style.layers||[]).map(l=>l.layout?.["text-font"]).find(a=>Array.isArray(a)&&a.length&&a.every(x=>typeof x==="string"));
  for(const kind of ["overview","detail"]){
   if(kind==="overview"&&!m.getSource(OVERVIEW))continue;
   const opts=layerOptions(kind);
   for(const s of states){
    const id=fillId(s,kind),line=lineId(s,kind);
    if(!m.getLayer(id))m.addLayer({id,type:"fill",...opts,layout:{visibility:"none"},paint:{"fill-color":themeColor(s.theme.field,s.colors),"fill-opacity":0}},anchor);
    if(!m.getLayer(line))m.addLayer({id:line,type:"line",...opts,layout:{visibility:"none"},paint:{"line-color":"#56483f","line-width":["interpolate",["linear"],["zoom"],9,0.10,12,0.2,17,0.7],"line-opacity":0.55}},anchor);
   }
   if(!m.getLayer(labelId(kind)))m.addLayer({id:labelId(kind),type:"symbol",...opts,layout:{visibility:"none","text-field":["to-string",["coalesce",["get","cadnum"],""]],"text-size":["interpolate",["linear"],["zoom"],9,9,12,10,16,12,19,14],"text-padding":2,"text-allow-overlap":false,"text-ignore-placement":false,"text-max-width":16,"symbol-sort-key":["-",["to-number",["get","AREA"],0]],"text-font":font||["Noto Sans Regular"]},paint:{"text-color":"#242424","text-halo-color":"#ffffff","text-halo-width":1.1}},anchor);
  }
  apply();
 }
 function apply(){
  const activeFilters=[];
  for(const s of states){
   const classes=[...s.classes].filter(([,v])=>v.checked).map(([code])=>code),codes=currentCodes(s);
   const filter=layerFilter(classes,codes,s.theme.field),visible=s.enabled.checked&&Number(s.opacity.value)>0&&classes.length>0;
   if(visible)activeFilters.push(filter);
   for(const kind of ["overview","detail"]){
    if(!m.getLayer(fillId(s,kind)))continue;
    for(const id of [fillId(s,kind),lineId(s,kind)]){m.setFilter(id,filter);m.setLayoutProperty(id,"visibility",visible&&mode===kind?"visible":"none");}
    m.setPaintProperty(fillId(s,kind),"fill-opacity",Number(s.opacity.value)/100);
    m.setPaintProperty(lineId(s,kind),"line-opacity",Math.min(.6,Number(s.opacity.value)/100));
   }
   s.note.textContent=visible?selected(s).reduce((a,b)=>a+b.count,0).toLocaleString("bg-BG")+" имота в обхвата":"";
  }
  for(const kind of ["overview","detail"]){
   const id=labelId(kind);if(!m.getLayer(id))continue;
   m.setFilter(id,activeFilters.length?["any",...activeFilters]:["==",["get","scope_ekatte"],"__none__"]);
   m.setLayoutProperty(id,"visibility",mode===kind&&labelToggle.checked&&activeFilters.length?"visible":"none");
  }
 }
 function update(data){if(m.getSource(SOURCE))m.getSource(SOURCE).setData({type:"FeatureCollection",features:data});}
 const partCache=new Map();let cachedBytes=0;
 async function fetchPart(part,signal){
  let last;
  for(let attempt=0;attempt<4;attempt++){
   if(signal.aborted)throw new DOMException("Aborted","AbortError");
   try{
    const url=new URL(part.path,manifest.data_base);
    if(attempt)url.searchParams.set("ve_retry",part.sha256.slice(0,12));
    const response=await fetch(url,{signal,cache:attempt?"no-store":"default"});
    if(response.ok)return await response.arrayBuffer();
    if(response.status!==429&&response.status<500)throw Object.assign(Error("HTTP "+response.status+": "+part.path),{permanent:true});
    last=Error("HTTP "+response.status+": "+part.path);
   }catch(e){if(signal.aborted||e.name==="AbortError"||e.permanent)throw e;last=e;}
   if(attempt<3)await new Promise((resolve,reject)=>{const stopped=()=>{clearTimeout(timer);reject(new DOMException("Aborted","AbortError"));};const timer=setTimeout(()=>{signal.removeEventListener("abort",stopped);resolve();},750*2**attempt);signal.addEventListener("abort",stopped,{once:true});});
  }
  throw last||Error("Неуспешно зареждане на "+part.path);
 }
 async function readOne(part,code,b,token,signal){
  let items=partCache.get(part.path)?.items;
  if(items){const entry=partCache.get(part.path);partCache.delete(part.path);partCache.set(part.path,entry);}
  else{
   items=await decodePart(await fetchPart(part,signal),part,code);
   if(token!==serial)return [];
   partCache.set(part.path,{items,bytes:part.bytes});cachedBytes+=part.bytes;
   while(cachedBytes>16*1024*1024&&partCache.size>1){const oldest=partCache.keys().next().value;cachedBytes-=partCache.get(oldest).bytes;partCache.delete(oldest);}
  }
  return items.filter(x=>intersect(x.bbox,b)).map(x=>x.feature);
 }
 async function refresh(){
  const token=++serial;if(busy){queued=true;abort?.abort();return;}busy=true;queued=false;abort=new AbortController();
  try{
   try{ensure();}catch(e){if(!m.getSource(SOURCE)&&!m.isStyleLoaded()){status.textContent="Зареждане на картата…";return;}throw e;}
   const active=enabledStates();mode=overviewReady?"overview":"detail";apply();
   if(!active.length){update([]);status.textContent="";return;}
   if(m.getZoom()<MIN_ZOOM){update([]);status.textContent="Приближете картата до мащаб около 5 km.";return;}
   if(m.getZoom()<DETAIL_ZOOM){
    mode="overview";apply();update([]);status.textContent=overviewReady?"Обзорен кадастър · идентификатори според свободното място.":overviewError?"Обзорният кадастър не се зарежда.":"Зареждане на обзорните плочки…";return;
   }
   const b=bbox(),dx=(b[2]-b[0])*.08,dy=(b[3]-b[1])*.08,padded=[b[0]-dx,b[1]-dy,b[2]+dx,b[3]+dy];
   const set=new Map();for(const s of active){for(const r of selected(s))if(intersect(r.bbox,padded))set.set(r.code,r);}
   if(!set.size){update([]);status.textContent="Няма избрани кадастрални данни в текущия изглед.";return;}
   const entries=[...set.values()].flatMap(r=>r.parts.filter(p=>intersect(p.bbox,padded)).map(p=>({part:p,code:r.code})));
   if(set.size>45||entries.reduce((n,x)=>n+x.part.bytes,0)>38*1024*1024||entries.reduce((n,x)=>n+x.part.count,0)>160000){update([]);status.textContent=overviewReady?"Обзорна геометрия · приближете за оригиналните граници.":"Приближете картата или ограничете обхвата.";return;}
   if(!entries.length){update([]);status.textContent="Няма имоти в текущия изглед.";return;}
   status.textContent="Зареждане на "+set.size+" землища…";const features=[];
   for(let i=0;i<entries.length;i+=5){
    const chunk=await Promise.all(entries.slice(i,i+5).map(r=>readOne(r.part,r.code,padded,token,abort.signal)));
    if(token!==serial)return;
    for(const f of chunk)for(const item of f){features.push(item);if(features.length>MAX_FEATURES){update([]);status.textContent="Обзорна геометрия · увеличете мащаба за оригиналните граници.";return;}}
   }
   if(token===serial){update(features);mode="detail";apply();status.textContent=features.length.toLocaleString("bg-BG")+" имота в текущия изглед."; }
  }catch(e){if(token===serial&&e.name!=="AbortError"){update([]);mode="overview";apply();status.textContent=overviewReady?"Обзорна геометрия · подробните граници временно не са достъпни. Приближете или опитайте отново.":"Грешка при зареждане: "+e.message;console.error(e);}}
  finally{busy=false;if(queued||token!==serial){queued=false;refresh();}}
 }
 function closePopup(){if(popup){popup.remove();popup=null;}}
 function hit(e){
  if(replay||root.wxRulerOn||root.wxAreaMode||!e?.point||!e?.lngLat||m.getZoom()<MIN_ZOOM)return null;
  if(e.originalEvent?.target?.closest?.(".maplibregl-marker,.maplibregl-popup"))return null;
  if(root.vePickWindTurbine3D?.(e.point))return null;
  const wind=["ve-wind-projects-turbines","ve-wind-projects-turbines-styled","ve-wind-existing-turbines","ve-wind-existing-turbines-styled"].filter(id=>m.getLayer(id)&&m.getLayoutProperty(id,"visibility")!=="none");
  if(wind.length&&m.queryRenderedFeatures(e.point,{layers:wind}).length)return null;
  const grid=root.veGridFeatureAt?.(e.point);if(grid&&grid.source!=="native")return null;
  const layers=enabledStates().map(s=>fillId(s,mode)).filter(id=>m.getLayer(id));
  return layers.length?m.queryRenderedFeatures(e.point,{layers})[0]||null:null;
 }
 const oldOwns=root.veCadastreOwnsClick,oldHandle=root.veCadastreHandleClick;
 root.veCadastreOwnsClick=e=>!replay&&(!!hit(e)||!!oldOwns?.(e));
 root.veCadastreHandleClick=(e,list)=>{
  if(replay)return false;
  const f=hit(e);if(!f)return oldHandle?.(e,list)||false;
  closePopup();const p=f.properties,r=byCode.get(p.scope_ekatte),box=node("div");
  const classLabel=(key,code)=>manifest.classification[key].filter(x=>String(x.code)===String(code??"")).sort((a,b)=>b.count-a.count)[0]?.label;
  box.style.cssText="max-height:45vh;overflow:auto;min-width:220px";
  box.append(node("strong","Поземлен имот · АГКК / КАИС"),node("h4",p.cadnum||"Идентификаторът липсва"));
  for(const [label,value] of [["Област",r?.province],["Община",r?.municipality],["Землище",r?.land],["ЕКАТТЕ",r?.code],["Вид територия",p.purptype||classLabel("purp",p.purpcode)],["Начин на трайно ползване",p.usetype||classLabel("use",p.usecode)],["Вид собственост",p.proptype||classLabel("prop",p.propcode)],["Площ (м²)",p.AREA],["Стар идентификатор",p.oldident],["Категория",p.cattype]]){
   if(value!==undefined&&value!==null&&String(value)!==""){const row=node("div");row.append(node("strong",label+": "),node("span",String(value)));box.append(row);}
  }
  const b=node("button","Информация от другите слоеве");b.type="button";b.onclick=()=>{closePopup();replay=true;try{m.fire("click",{lngLat:e.lngLat,point:m.project(e.lngLat),originalEvent:e.originalEvent});}finally{replay=false;}};box.append(b);
  popup=new root.maplibregl.Popup({maxWidth:"350px",closeOnClick:false}).setLngLat(e.lngLat).setDOMContent(box).addTo(m);return true;
 };
 m.on("moveend",()=>{closePopup();refresh();});
 m.on("style.load",()=>{try{ensure();refresh();}catch(e){status.textContent=e.message;}});
 m.on("idle",()=>{if(!m.getSource(SOURCE)){try{ensure();refresh();}catch(e){status.textContent=e.message;}}});
 m.on("click",e=>{if(!hit(e))closePopup();});
 root.veResetRegionalCadastre=()=>{for(const s of states)s.enabled.checked=false;apply();refresh();};
 try{ensure();status.textContent="";}catch(e){status.textContent="Зареждане на картата…";}
 loadPMTiles().then(()=>{overviewReady=true;try{ensure();refresh();}catch(e){overviewError=e;console.error(e);}}).catch(e=>{overviewError=e;if(m.getZoom()<DETAIL_ZOOM&&enabledStates().length)status.textContent=e.message;});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",initialize);else initialize();
})(typeof window!=="undefined"?window:globalThis);
