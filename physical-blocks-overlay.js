 


(function(){
"use strict";
const ARCHIVE_URL=new window.URL("data/physical_blocks_2025_overview.pmtiles",document.baseURI).href;
const SID="ve-physical-2025",FILL=SID+"-fill",LINE=SID+"-line";
const EXPECTED_SIZE=246595029;
const DETAIL=SID+"-detail",DFILL=DETAIL+"-fill",DLINE=DETAIL+"-line";
const USAGE_PALETTE=[["Земеделски земи",[["Обработваеми земи","#E5C65B"],["Оранжерийни площи","#B3CB69"],["Оризища","#78C2C5"],["Лозови насаждения","#9A80BC"],["Овощни насаждения","#E5A964"],["Други трайни насаждения","#D4B77F"],["Пасища, мери и ливади","#B6D87D"],["Cмесено земеползване","#CDBF87"],["Дворни места","#D9AC8D"]]],["Гори и природни територии",[["Горски територии","#32784D"],["Храсти и затревени територии","#8BB56D"],["Дерета, оврази и промойни","#A38E7C"],["Области с бедна растителност","#D5C6A0"],["Голи и ерозирали терени","#BC9A7E"]]],["Води и водни съоръжения",[["Водни площи и влажни зони","#429DCB"],["Реки и речни корита","#1F78B4"],["Воднотехнически съоръжения","#4EB7C9"]]],["Селища и инфраструктура",[["Застроени площи","#CA7772"],["Транспортна инфраструктура","#7D8695"],["Полски пътища, прокари и просеки","#C2AE93"],["Енергийна и комуникационна инфраструктура","#9F7FA9"],["Зони за спорт и отдих","#7EBB83"],["Гробищни паркове","#8F899E"],["Археологически обекти, паметници, могили","#95735A"]]],["Други и нарушени терени",[["Нарушени терени","#BF6958"],["Площ с друго /неземеделско/ предназначение","#B7B0A5"]]]];
const CATEGORIES=USAGE_PALETTE.flatMap(group=>group[1]);
const COLOR_EXPR=["match",["get","USAGEBUL"],...CATEGORIES.flat(),"#8F9397"];
const ALL_VALUES=new Set(CATEGORIES.map(item=>item[0]));
const legendColors=new Map(CATEGORIES);window.vePhysicalLegendColor=p=>legendColors.get(String(p?.USAGEBUL??""))||"#8F9397";
function getMap(){
 try{if(typeof map!=="undefined"&&map&&map.addSource)return map;}catch(_){}
 return window.map&&window.map.addSource?window.map:null;
}
function start(){
 const m=getMap(), panel=document.getElementById("panel")||document.getElementById("jicaPanelHost");
 if(!m||!panel){setTimeout(start,400);return;}
 if(document.getElementById("vePhysicalPanel"))return;
 const section=document.createElement("section");section.id="vePhysicalPanel";
 section.style.cssText="font:13px system-ui,sans-serif;line-height:1.45;max-height:48vh;overflow-y:auto;margin:8px 0;padding:9px;border:1px solid #8fc0a0;border-radius:8px;background:rgba(255,255,255,.94);color:#163d28";
 const detail=document.createElement("details");detail.open=false;
 const summary=document.createElement("summary");summary.textContent="МЗХ · Физически блокове (2025)";
 summary.style.cssText="font-weight:700;cursor:pointer";
 const label=document.createElement("label");label.style.cssText="display:flex;align-items:center;gap:8px;padding:8px 0;cursor:pointer";
 const checkbox=document.createElement("input");checkbox.type="checkbox";checkbox.id="vePhysicalEnabled";
 const name=document.createElement("span");name.textContent="Покажи физическите блокове";
 label.append(checkbox,name);
 const small=document.createElement("div");small.textContent="Оцветяване и филтриране по USAGEBUL · 26 класа. Изборът на класове се запазва при скриване на слоя.";
 small.style.cssText="font-size:11px;color:#526960;margin-bottom:6px";
 const status=document.createElement("div");status.setAttribute("role","status");status.style.cssText="font-size:11px;color:#375a48;margin:6px 0";
 const scopeBox=document.createElement("div");scopeBox.id="vePhysicalScope";scopeBox.style.cssText="display:grid;gap:5px;margin:6px 0;";
 const scopeProvince=document.createElement("select"),scopeMunicipality=document.createElement("select"),scopeLand=document.createElement("select");
 for(const [select,id,caption] of [[scopeProvince,"vePhysicalProvince","Област"],[scopeMunicipality,"vePhysicalMunicipality","Община"],[scopeLand,"vePhysicalLand","Землище"]]){
   select.id=id;select.disabled=true;select.style.cssText="width:100%;min-width:0;max-width:100%;";
   const row=document.createElement("label"),name=document.createElement("span");name.textContent=caption;row.style.cssText="display:grid;grid-template-columns:72px minmax(0,1fr);align-items:center;gap:5px;font-size:12px";row.append(name,select);scopeBox.append(row);
 }
 const scopeNote=document.createElement("small");scopeNote.id="vePhysicalScopeNote";scopeNote.setAttribute("role","status");scopeNote.textContent="Зареждане на административните обхвати…";
 const scopeRetry=document.createElement("button");scopeRetry.type="button";scopeRetry.textContent="Повтори";scopeRetry.hidden=true;
 const zoomBtn=document.createElement("button");zoomBtn.type="button";zoomBtn.id="vePhysicalFitScope";zoomBtn.textContent="Приближи до избрания обхват";
 zoomBtn.style.cssText="font-size:12px;padding:4px 8px;cursor:pointer;max-width:100%";
 scopeBox.append(scopeNote,scopeRetry,zoomBtn);
 const opacityBox=document.createElement("label");
 opacityBox.style.cssText="display:flex;align-items:center;gap:7px;margin:6px 0;font-size:12px";
 const opacityText=document.createElement("span");opacityText.textContent="Плътност";
 const opacity=document.createElement("input");opacity.type="range";opacity.min="0";opacity.max="100";opacity.value="65";opacity.style.width="115px";
 const opacityValue=document.createElement("span");opacityValue.textContent="65%";
 opacityBox.append(opacityText,opacity,opacityValue);
 opacity.addEventListener("input",()=>{
   opacityValue.textContent=opacity.value+"%";
   for(const id of [FILL,DFILL])if(m.getLayer(id))m.setPaintProperty(id,"fill-opacity",Number(opacity.value)/100);
 });

 const filterHeading=document.createElement("div");
 filterHeading.style.cssText="display:flex;justify-content:space-between;align-items:center;gap:5px;margin:8px 0 3px";
 const heading=document.createElement("strong");heading.textContent="Класове USAGEBUL";
 const count=document.createElement("span");count.id="veUsageCount";count.style.cssText="font-size:11px;color:#536558";
 filterHeading.append(heading,count);
 const actions=document.createElement("div");actions.style.cssText="display:flex;gap:7px;margin-bottom:6px";
 const allBtn=document.createElement("button");allBtn.type="button";allBtn.textContent="Всички";
 const noneBtn=document.createElement("button");noneBtn.type="button";noneBtn.textContent="Нито един";
 for(const b of [allBtn,noneBtn])b.style.cssText="font:12px system-ui,sans-serif;cursor:pointer;padding:3px 8px";
 actions.append(allBtn,noneBtn);

 const groupArea=document.createElement("div");groupArea.id="veUsageGroups";
 groupArea.style.cssText="font-size:12px";
 const classInputs=new Map();
 for(const [sectionName,items] of USAGE_PALETTE){
   const group=document.createElement("details");group.style.cssText="margin:5px 0";
   const head=document.createElement("summary");head.textContent=sectionName;head.style.cssText="font-weight:600;cursor:pointer;margin:4px 0";
   group.append(head);
   for(const [title,color] of items){
     const row=document.createElement("label");row.style.cssText="display:flex;align-items:flex-start;gap:6px;padding:3px 0;cursor:pointer";
     const input=document.createElement("input");input.type="checkbox";input.checked=true;
     input.dataset.usagebul=title;input.style.cssText="margin:1px 2px 0 0;flex:none";
     const swatch=document.createElement("span");swatch.style.cssText="flex:none;width:13px;height:13px;border:1px solid #6f7a7944;border-radius:2px;background:"+color;
     const caption=document.createElement("span");caption.textContent=title;
     row.append(input,swatch,caption);group.append(row);classInputs.set(title,input);
   }
   groupArea.append(group);
 }
 const sectionText=document.createElement("div");sectionText.style.cssText="font-size:11px;color:#526960;margin:5px 0";
 sectionText.textContent="Отметни само класовете, които искаш да виждаш. Цветовете съответстват на оригиналните категории USAGEBUL.";
 detail.append(summary,label,scopeBox,small,opacityBox,filterHeading,actions,groupArea,sectionText,status);
 section.append(detail);
  
 const jica=panel.querySelector("#veJicaPanel");
 if(jica)jica.insertAdjacentElement("afterend",section);
 else panel.append(section);

 let protocol=null,loading=false,errorBound=false,clickBound=false,archive=null,failed=false,generation=0;
 let mode="overview",detailLoading=false,detailError=false,detailAbort=null,detailSerial=0,detailTimer=null,loadedBox=null,detailCount=0,detailFiles=0,detailLoader=null,limited=false;
 let scopeCatalog=null,scopeLoading=false,mapScope={province:"",municipality:"",land:""},selectedScope={codes:null,count:0,bbox:null};
 function setOptions(select,rows,placeholder,withCode=false){
   const old=select.value,first=new Option(placeholder,"");select.replaceChildren(first);
   for(const r of rows){const suffix=withCode?` (${r.code})`:"",o=new Option(r.name+suffix,r.code);o.dataset.vePlace="1";if(r.en)o.dataset.vePlaceEn=r.en+suffix;select.append(o);}
   select.value=rows.some(r=>r.code===old)?old:"";
 }
 setOptions(scopeProvince,[],"Всички 28 области");setOptions(scopeMunicipality,[],"Всички общини");setOptions(scopeLand,[],"Всички землища");
 function landOptions(){const p=scopeProvince.value,c=scopeMunicipality.value;setOptions(scopeLand,p&&c?scopeCatalog.lands.filter(r=>r.province===p&&r.municipality===c):[],"Всички землища",true);scopeLand.disabled=!p||!c;}
 function municipalityOptions(){const p=scopeProvince.value;setOptions(scopeMunicipality,p?scopeCatalog.municipalities.filter(r=>r.province===p):[],"Всички общини");scopeMunicipality.disabled=!p;landOptions();}
 function changeScope(){
   const next={province:scopeProvince.value,municipality:scopeMunicipality.value,land:scopeLand.value};
   const changed=Object.keys(next).some(k=>next[k]!==mapScope[k]);mapScope=next;
   selectedScope=window.VePhysicalDetail.scopeSelection(scopeCatalog,mapScope);
   scopeNote.textContent="Блокове в обхвата: "+selectedScope.count.toLocaleString("bg-BG");
   if(changed){abortDetail();loadedBox=null;detailCount=detailFiles=0;detailError=limited=false;mode="overview";applyFilter();applyVisibility();progress?.cancel();queueDetail();refreshStatus();}
 }
 scopeProvince.onchange=()=>{if(!scopeCatalog)return;scopeMunicipality.value="";scopeLand.value="";municipalityOptions();changeScope();};
 scopeMunicipality.onchange=()=>{if(!scopeCatalog)return;scopeLand.value="";landOptions();changeScope();};
 scopeLand.onchange=()=>{if(scopeCatalog)changeScope();};
 zoomBtn.onclick=()=>{const b=selectedScope.bbox;if(b)m.fitBounds([[b[0],b[1]],[b[2],b[3]]],{padding:40,maxZoom:16});else m.easeTo({center:[25.2,42.6],zoom:8});};
 async function loadScopeCatalog(){
   if(scopeLoading||scopeCatalog)return;scopeLoading=true;scopeRetry.hidden=true;scopeNote.textContent="Зареждане на административните обхвати…";
   try{
     for(let i=0;i<80&&(!window.VePhysicalDetail||!window.vePhysicalOriginalIndex);i++)await new Promise(r=>setTimeout(r,100));
     if(!window.VePhysicalDetail||!window.vePhysicalOriginalIndex)throw Error("Administrative source not ready");
     const [index,registry]=await Promise.all([window.vePhysicalOriginalIndex(),fetch("data/ekatte-2025.json?v=20261227-1",{cache:"force-cache"}).then(r=>{if(!r.ok)throw Error("ЕКАТТЕ: HTTP "+r.status);return r.json();})]);
     scopeCatalog=window.VePhysicalDetail.scopeCatalog(index,registry);
     setOptions(scopeProvince,scopeCatalog.provinces,"Всички 28 области");scopeProvince.disabled=false;municipalityOptions();changeScope();
   }catch(e){scopeCatalog=null;scopeNote.textContent="Административният обхват временно не е достъпен.";scopeRetry.hidden=false;console.error("Physical scope:",e);}
   finally{scopeLoading=false;}
 }
 scopeRetry.onclick=loadScopeCatalog;
 window.vePhysicalMapScopeState=()=>({ready:!!scopeCatalog,...mapScope,count:selectedScope.count,codes:selectedScope.codes,bbox:selectedScope.bbox});
 const blank=()=>({type:"FeatureCollection",features:[]});
 const allLayers=[FILL,LINE,DFILL,DLINE];
 function bounds(){const b=m.getBounds();return [b.getWest(),b.getSouth(),b.getEast(),b.getNorth()];}
 function applyVisibility(){
   for(const id of allLayers)if(m.getLayer(id))m.setLayoutProperty(id,"visibility",checkbox.checked&&((id===DFILL||id===DLINE)===(mode==="detail"))?"visible":"none");
 }
 function overview(){mode="overview";applyVisibility();}
 function abortDetail(){
   detailSerial++;if(detailTimer!==null){clearTimeout(detailTimer);detailTimer=null;}
   detailAbort?.abort();detailAbort=null;detailLoading=false;
 }
 function queueDetail(){
   if(detailTimer!==null)clearTimeout(detailTimer);
   detailTimer=setTimeout(()=>{detailTimer=null;refreshDetail();},120);
 }
 const progress=window.veLayerLoading?.create({id:"physical",map:m,labels:["Физически блокове","Physical blocks"],
   active:()=>checkbox.checked&&chosenValues().length>0&&m.getZoom()>=5,tileSource:()=>mode==="detail"?null:SID,retry:retryPhysical});
 function showStatus(text,visible=false,error=false){
   status.textContent=text;
   if(error){progress?.fail(text,retryPhysical);return;}
   if(!checkbox.checked||!chosenValues().length||m.getZoom()<5){progress?.cancel();return;}
   if(visible){progress?.beginTiles();const p=progress?.snapshot();if(p?.state==="tiles")status.textContent=text+" · "+p.percent+"%";}
   else progress?.check();
 }
 function refreshStatus(){
   if(!checkbox.checked){showStatus("");return;}
   if(failed)return;
   if(!chosenValues().length){showStatus("Няма избрани класове.");return;}
   if(m.getZoom()<5){showStatus("Приближете картата за физическите блокове.");return;}
   if(detailLoading){const p=progress?.snapshot();status.textContent="Оригинални физически блокове…"+(p?.state==="parts"?" · "+p.percent+"%":"");return;}
   if(detailError||limited)return;
   if(mode==="detail"){
     status.textContent="Оригинални геометрии · "+detailCount.toLocaleString("bg-BG")+" блока.";
     progress?.check();return;
   }
   if(loading||!m.getSource(SID)||!m.isSourceLoaded(SID)){showStatus("Зареждане на физическите блокове…",true);return;}
   showStatus("Активен · "+chosenValues().length+" класа.");
 }
 function fail(e){failed=true;showStatus("Неуспешно зареждане на физическите блокове.",true,true);console.error(e);}
 function retryPhysical(){
   if(loading)return;
   if(detailError){detailError=false;limited=false;progress?.cancel();queueDetail();return;}
   abortDetail();failed=false;archive=null;loadedBox=null;overview();
   for(const id of allLayers)if(m.getLayer(id))m.removeLayer(id);
   for(const id of [SID,DETAIL])if(m.getSource(id))m.removeSource(id);
   progress?.beginTiles(true);toggle();
 }
 async function refreshDetail(){
   const core=window.VePhysicalDetail;
   if(!checkbox.checked||!archive||!m.getSource(DETAIL))return;
   if(!chosenValues().length||m.getZoom()<12){
     abortDetail();detailError=false;limited=false;overview();progress?.cancel();
     if(checkbox.checked&&chosenValues().length&&m.getZoom()>=5)progress?.beginTiles();
     refreshStatus();return;
   }
   if(!core||!window.vePhysicalOriginalIndex||!window.vePhysicalOriginalRead){
     detailError=true;overview();status.textContent="Оригиналните геометрии временно не са достъпни.";progress?.fail(status.textContent,retryPhysical);return;
   }
   const b=bounds();
   if(core.contains(loadedBox,b)&&m.getSource(DETAIL)&&!detailError&&!limited){
     abortDetail();mode="detail";applyVisibility();progress?.cancel();refreshStatus();return;
   }
   abortDetail();const token=++detailSerial,controller=new AbortController();detailAbort=controller;
   detailLoading=true;detailError=false;limited=false;overview();status.textContent="Зареждане на оригиналните геометрии…";
   try{
     const index=await window.vePhysicalOriginalIndex();
     if(token!==detailSerial||controller.signal.aborted)return;
     const padded=core.pad(b),selected=core.select(index,padded,mapScope);
     if(!selected.within){
       limited=true;status.textContent="Обзорна геометрия · приближете за оригиналните граници.";progress?.cancel();progress?.beginTiles();return;
     }
     if(!detailLoader)detailLoader=core.createLoader((f,signal)=>window.vePhysicalOriginalRead(f,signal));
     progress?.beginParts(selected.bytes,token);
     const data=await detailLoader.view(selected,padded,{signal:controller.signal,progress:n=>progress?.advanceParts(token,n)});
     if(token!==detailSerial||controller.signal.aborted||!checkbox.checked||m.getZoom()<12||!core.contains(padded,bounds()))return;
     const source=m.getSource(DETAIL);if(!source)return;
     source.setData(data);loadedBox=padded;detailCount=data.features.length;detailFiles=selected.files.length;mode="detail";applyFilter();applyVisibility();progress?.finishParts(token,DETAIL);
   }catch(e){
     if(token!==detailSerial||controller.signal.aborted||e.name==="AbortError")return;
     detailError=true;overview();status.textContent="Обзорна геометрия · оригиналните граници временно не са достъпни.";progress?.fail(status.textContent,retryPhysical);console.error("Physical detail:",e);
   }finally{
     if(token===detailSerial){detailAbort=null;detailLoading=false;refreshStatus();}
   }
 }
 m.on("sourcedata",e=>{if(e.sourceId===SID||e.sourceId===DETAIL)refreshStatus();});
 m.on("idle",refreshStatus);
 m.on("moveend",queueDetail);
 m.on("zoomend",()=>{if(m.getZoom()<12&&mode==="detail"){abortDetail();overview();}queueDetail();refreshStatus();});
 function chosenValues(){return [...classInputs].filter(([,input])=>input.checked).map(([v])=>v);}
 function updateCount(){
   const selected=chosenValues().length;
   count.textContent=selected+" / "+CATEGORIES.length;
   if(!checkbox.checked)return;
   refreshStatus();
 }
 function applyFilter(){
   updateCount();
   const selected=chosenValues();
   const usage=selected.length?
     ["in",["get","USAGEBUL"],["literal",selected]]:
     ["==",["get","USAGEBUL"],"__VE_NO_USAGES_SELECTED__"];
   const administrative=window.VePhysicalDetail?.scopeFilter(selectedScope.codes);
   const expr=administrative?["all",usage,administrative]:usage;
   for(const id of allLayers)if(m.getLayer(id))m.setFilter(id,expr);
 }
 classInputs.forEach(input=>input.addEventListener("change",()=>{applyFilter();queueDetail();}));
 allBtn.addEventListener("click",()=>{
   classInputs.forEach(input=>{input.checked=true;});applyFilter();queueDetail();
 });
 noneBtn.addEventListener("click",()=>{
   classInputs.forEach(input=>{input.checked=false;});applyFilter();queueDetail();
 });
 function onClick(e){
   if(window.veCadastreOwnsClick?.(e))return;
   const f=e.features?.[0];if(!f)return;
   const box=document.createElement("div");
   const title=document.createElement("strong");title.textContent="Физически блок (МЗХ, 2025)";box.append(title);
   const usage=document.createElement("div");usage.textContent="USAGEBUL: "+String(f.properties?.USAGEBUL??"Няма данни");
   usage.style.cssText="font-weight:600;margin:5px 0";box.append(usage);
   const code=String(f.properties?.PHBIDENT??"").match(/^(\d{5})-/)?.[1];
   if(code){const verified=document.createElement("div");verified.textContent="ЕКАТТЕ (PHBIDENT): "+code;box.append(verified);}
   Object.entries(f.properties||{}).slice(0,24).forEach(([k,v])=>{
     const row=document.createElement("div");row.textContent=k+": "+String(v);box.append(row);
   });
   new maplibregl.Popup({maxWidth:"360px"}).setLngLat(e.lngLat).setDOMContent(box).addTo(m);
 }
 function ensure(){
   if(!window.pmtiles)throw Error("Библиотеката PMTiles не е заредена");
   if(!protocol){
     protocol=window.veSharedPMTilesProtocol;
     if(!protocol){protocol=new window.pmtiles.Protocol();maplibregl.addProtocol("pmtiles",protocol.tile);window.veSharedPMTilesProtocol=protocol;}
     protocol.add(archive||new window.pmtiles.PMTiles(ARCHIVE_URL));
   }
   if(!m.getSource(SID))m.addSource(SID,{type:"vector",url:"pmtiles://"+ARCHIVE_URL,
       attribution:"Физически блокове, кампания 2025 · МЗХ"});
   const anchor=(m.getStyle().layers||[]).find(l=>l.type==="symbol");
   if(!m.getLayer(FILL))m.addLayer({id:FILL,type:"fill",source:SID,"source-layer":"physical_blocks",
     minzoom:5,paint:{"fill-color":COLOR_EXPR,"fill-opacity":Number(opacity.value)/100}},anchor?.id);
   if(!m.getLayer(LINE))m.addLayer({id:LINE,type:"line",source:SID,"source-layer":"physical_blocks",
     minzoom:5,paint:{"line-color":"#5D665F","line-width":["interpolate",["linear"],["zoom"],5,0.1,10,0.45,14,0.85],"line-opacity":0.6}},anchor?.id);
   if(!m.getSource(DETAIL)){
     loadedBox=null;detailCount=detailFiles=0;mode="overview";
     m.addSource(DETAIL,{type:"geojson",data:blank(),buffer:64,maxzoom:18,tolerance:0,attribution:"МЗХ · оригинални геометрии, кампания 2025"});
   }
   if(!m.getLayer(DFILL))m.addLayer({id:DFILL,type:"fill",source:DETAIL,minzoom:12,layout:{visibility:"none"},
     paint:{"fill-color":COLOR_EXPR,"fill-opacity":Number(opacity.value)/100}},anchor?.id);
   if(!m.getLayer(DLINE))m.addLayer({id:DLINE,type:"line",source:DETAIL,minzoom:12,layout:{visibility:"none"},
     paint:{"line-color":"#5D665F","line-width":["interpolate",["linear"],["zoom"],5,0.1,10,0.45,14,0.85],"line-opacity":0.6}},anchor?.id);
   if(!clickBound){m.on("click",FILL,onClick);m.on("click",DFILL,onClick);clickBound=true;}
   if(!errorBound){m.on("error",event=>{
     if(checkbox.checked&&(event.sourceId===SID||String(event.error?.message||"").includes(ARCHIVE_URL)))
       fail(event.error);
     if(checkbox.checked&&event.sourceId===DETAIL&&mode==="detail"){
       loadedBox=null;detailError=true;overview();status.textContent="Оригиналните граници временно не са достъпни.";progress?.fail(status.textContent,retryPhysical);
     }
   });errorBound=true;}
   applyFilter();
   applyVisibility();
 }
 async function toggle(){
   if(!checkbox.checked){
     abortDetail();detailError=false;limited=false;applyVisibility();
     generation++;failed=false;showStatus("Слоят е скрит.");return;
   }
   if(loading)return;
   loading=true;failed=false;const token=++generation;progress?.beginTiles(true);showStatus("Зареждане на физическите блокове…",true);
   try{
     if(!archive){
       archive=new window.pmtiles.PMTiles(ARCHIVE_URL);
       const header=await archive.getHeader();
       if(!header||header.tileType!==1||header.minZoom!==5||header.maxZoom!==11||
          header.tileDataOffset+header.tileDataLength!==EXPECTED_SIZE)throw Error("Невалиден обзорен архив с векторни плочки.");
     }
     if(!checkbox.checked||token!==generation)return;
     ensure();queueDetail();
   }catch(e){archive=null;if(checkbox.checked&&token===generation)fail(e);}
   finally{loading=false;if(checkbox.checked&&token!==generation)toggle();else refreshStatus();}
 }
 checkbox.addEventListener("change",toggle);
 m.on("style.load",()=>{if(checkbox.checked&&archive)try{abortDetail();progress?.beginTiles(true);ensure();queueDetail();}catch(e){fail(e);}});
 updateCount();
  
 checkbox.checked=false;
 applyVisibility();
 window.veResetPhysicalBlocks=function(){checkbox.checked=false;abortDetail();detailError=false;limited=false;applyVisibility();generation++;failed=false;showStatus("");};
 window.vePhysicalDetailState=()=>({mode,detailLoading,count:detailCount,files:detailFiles,loadedBox,limited,error:detailError||failed});
 loadScopeCatalog();


}
function loadLib(){
 if(window.pmtiles){start();return;}
 const s=document.createElement("script");s.src="vendor/pmtiles.js";
 s.onload=start;s.onerror=()=>{const p=document.getElementById("panel");if(p)p.insertAdjacentText("beforeend","PMTiles библиотеката не се зарежда.");};
 document.head.append(s);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",loadLib);else loadLib();
})();
