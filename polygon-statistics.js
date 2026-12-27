 


(function(){
"use strict";
function init(){
 const measureWrap=document.getElementById("veAreaWrap"),ruler=window.wxRulerGet,toolsMenu=document.getElementById("veToolsMenu");
 if(!measureWrap||typeof ruler!=="function"){setTimeout(init,350);return;}
 if(document.getElementById("vePolygonStatsButton"))return;
  
 const stack=document.createElement("div");stack.id="veMeasureStatsStack";
 measureWrap.parentNode.insertBefore(stack,measureWrap);
 stack.append(measureWrap);
 const trigger=document.createElement("button");trigger.id="vePolygonStatsButton";
 trigger.type="button";trigger.className="pbtn";trigger.style.cssText="width:100%;text-align:left";
 trigger.textContent="▦ Статистика";
 trigger.title="Пресичания на слоеве, полигон или кадастрален обхват · CSV / Excel";
 trigger.setAttribute("aria-haspopup","dialog");
 if(toolsMenu)(toolsMenu.querySelector(".psec")||toolsMenu).append(trigger);else{trigger.className="pill";stack.append(trigger);}
 const overlay=document.createElement("div");overlay.id="veStatsOverlay";overlay.hidden=true;
 overlay.innerHTML='<section id="veStatsDialog" role="dialog" aria-modal="true" aria-labelledby="veStatsHeading">'+
  '<header><strong id="veStatsHeading">Статистика на пресичанията</strong><button id="veStatsClose" type="button" aria-label="Затвори">✕</button></header>'+
  '<div class="ve-stats-boundary"><label for="veStatsBoundary">Основа за анализа</label>'+
  '<select id="veStatsBoundary"><option value="natura">Зона от Натура 2000</option>'+
  '<option value="drawn">Начертан полигон</option><option value="viewshed-zonal">Видимост · административен обхват</option><option value="cadastre-province">Кадастър · област</option><option value="cadastre-municipality">Кадастър · община</option><option value="cadastre-land">Кадастър · землище</option><option value="physical-country">Физически блокове · България</option><option value="physical-province">Физически блокове · област</option><option value="physical-municipality">Физически блокове · община</option><option value="physical-land">Физически блокове · землище</option><option value="layer">Слой със слой</option></select>'+
  '<div id="veStatsZoneControls" hidden>'+
  '<input id="veStatsZoneSearch" type="search" aria-label="Търси зона от Натура 2000" placeholder="Търси по име или код" disabled>'+
  '<select id="veStatsNaturaZone" aria-label="Избери зона от Натура 2000" disabled>'+
  '<option value="">Избери зона</option></select></div>'+
  '<div id="veStatsCadastreControls" hidden class="ve-stats-layer-controls">'+
  '<label for="veStatsCadProvince">Област</label><select id="veStatsCadProvince"></select>'+
  '<label id="veStatsCadMunicipalityLabel" for="veStatsCadMunicipality">Община</label><select id="veStatsCadMunicipality"></select>'+
  '<label id="veStatsCadLandLabel" for="veStatsCadLand">Землище</label><select id="veStatsCadLand"></select>'+
  '<small>Справката включва всички имоти от избрания кадастрален обхват, независимо от видимите слоеве, класовете и мащаба на картата.</small></div>'+
  '<div id="veStatsPhysicalControls" hidden class="ve-stats-layer-controls">'+
   '<label id="veStatsPhysicalProvinceLabel" for="veStatsPhysicalProvince">Област</label><select id="veStatsPhysicalProvince"></select>'+
   '<label id="veStatsPhysicalMunicipalityLabel" for="veStatsPhysicalMunicipality">Община</label><select id="veStatsPhysicalMunicipality"></select>'+
   '<label id="veStatsPhysicalLandLabel" for="veStatsPhysicalLand">Землище</label><select id="veStatsPhysicalLand"></select>'+
   '<small>Справката включва целите физически блокове по ЕКАТТЕ от PHBIDENT, независимо от видимите класове и мащаба на картата.</small></div>'+
   '<div id="veStatsViewshedControls" hidden class="ve-stats-layer-controls"></div>'+
  '<div id="veStatsLayerControls" hidden class="ve-stats-layer-controls">'+
  '<label for="veStatsReference">Референтен слой (A)</label><select id="veStatsReference"></select>'+
  '<label for="veStatsReferenceAttribute">Групиране на слой A</label><select id="veStatsReferenceAttribute"></select>'+
  '<label for="veStatsScope">Обхват</label><select id="veStatsScope"><option value="full">Целият обхват на слой A</option><option value="view">Текущ изглед на картата</option></select>'+
  '<small>Големите масиви и числовите растери изискват ограничен обхват. За текущ изглед геометриите се изрязват до границите му.</small></div></div>'+
  '<div id="veStatsTargetControls" class="ve-stats-boundary"><strong id="veStatsTargetsHeading">Слоеве за пресичане (B)</strong><input id="veStatsLayerSearch" type="search" placeholder="Търси слой" aria-label="Търси слой"><button id="veStatsClearTargets" type="button">Изчисти избора</button></div>'+
  '<div id="veStatsSources"></div>'+
  '<div class="ve-stats-actions"><button id="veStatsGenerate" type="button">Генерирай статистика</button>'+
  '<button id="veStatsCSV" type="button" disabled>Експорт CSV</button>'+
  '<button id="veStatsXLSX" type="button" disabled>Експорт Excel</button></div>'+
  '<div id="veStatsStatus" role="status" aria-live="polite"></div>'+
  '<div id="veStatsResults"></div>'+
  '<p id="veStatsGeometryNote" class="ve-stats-note">Площите са изчислени по географски координати и са ориентировъчни за ГИС анализ, не кадастрално измерване. Границите на Натура 2000 и защитените територии са опростени в използвания източник. Процентите може да надвишават 100% при припокриващи се обекти. Площите от различни слоеве не трябва да се сумират. За физическите блокове се използват пълни оригинални геометрии, автоматично зареждани по територии от GitHub, без локален файл. При слой със слой площите и дължините са суми по двойки, а не уникално обединение. Числовите растери се представят като клетки; WMS изображения без стойности или геометрии не се изчисляват.</p></section>';
 const css=document.createElement("style");css.textContent="#veStatsLayerControls:not([hidden]){display:grid;gap:6px}#veStatsLayerControls[hidden],#veStatsCadastreControls[hidden],#veStatsCadastreControls [hidden],#veStatsPhysicalControls[hidden],#veStatsPhysicalControls [hidden],#veStatsTargetControls[hidden],#veStatsSources[hidden],#veStatsGeometryNote[hidden]{display:none!important}#veStatsCadastreControls:not([hidden]),#veStatsPhysicalControls:not([hidden]){display:grid;gap:6px;min-width:0}#veStatsCadastreControls select,#veStatsPhysicalControls select{width:100%;min-width:0}#veStatsClearTargets{justify-self:start;border:1px solid var(--border,#888);border-radius:6px;padding:4px 8px;background:var(--glass-bg,#fff);color:inherit;cursor:pointer}#veStatsSources .ve-stats-source-row[hidden],#veStatsSources small[hidden]{display:none!important}";document.head.append(css);
 document.body.append(overlay);
 const $=id=>document.getElementById(id);
 const status=$("veStatsStatus"),sources=$("veStatsSources"),results=$("veStatsResults");
 const boundary=$("veStatsBoundary"),zoneSearch=$("veStatsZoneSearch"),zoneSelect=$("veStatsNaturaZone");
 const generate=$("veStatsGenerate"),reference=$("veStatsReference"),refAttr=$("veStatsReferenceAttribute"),scopeChoice=$("veStatsScope");
 const core=()=>window.VeSpatialStatistics;
 const byViewshed=()=>boundary.value==="viewshed-zonal";
 const zonal=window.VeViewshedZonalUI?.mount($("veStatsViewshedControls"),()=>{clearReport();updateGenerate();});
 const tView=(bg,en)=>document.documentElement.lang?.toLowerCase().startsWith("en")?en:bg;
 const zonalStyle=document.createElement("style");zonalStyle.textContent="#veStatsViewshedControls:not([hidden]){display:grid}#veStatsViewshedControls[hidden],#veStatsViewshedControls [hidden]{display:none!important}#veStatsViewshedControls select{width:100%;min-width:0}";document.head.append(zonalStyle);
 let candidates=[],report=null,busy=false,naturaData=null,zones=null;
 const byNatura=()=>boundary.value==="natura",byLayer=()=>boundary.value==="layer",byCadastre=()=>boundary.value.startsWith("cadastre-");
 const cadProvince=$("veStatsCadProvince"),cadMunicipality=$("veStatsCadMunicipality"),cadLand=$("veStatsCadLand");
 const cadLevel=()=>boundary.value.slice("cadastre-".length);
 let cadActive=false,previousTargets=null;
 const cadCandidate=c=>c.id.startsWith("cadastre-");
 function selectedCadScope(){
   if(!byCadastre()||!window.veCadastreScopeReport||!cadProvince.value)return null;
   const level=cadLevel();
   if(level!=="province"&&!cadMunicipality.value||level==="land"&&!cadLand.value)return null;
   return {level,province:cadProvince.value,municipality:cadMunicipality.value,land:cadLand.value};
 }
 function cadOptions(el,entries,prompt){
   const selected=el.value;
   el.replaceChildren(new Option(prompt,""),...entries.map(([value,label])=>{const o=new Option(label,value);o.dataset.vePlace="";return o;}));
   if(entries.some(([v])=>v===selected))el.value=selected;
 }
 function cadControls(){
   const catalog=window.veCadastreScopeCatalog?.()||[],level=cadLevel();
   const unique=values=>[...new Set(values)].sort((a,b)=>a.localeCompare(b,"bg")).map(x=>[x,x]);
   cadOptions(cadProvince,unique(catalog.map(x=>x.province)),"Избери област");
   cadOptions(cadMunicipality,unique(catalog.filter(x=>x.province===cadProvince.value).map(x=>x.municipality)),"Избери община");
   cadOptions(cadLand,catalog.filter(x=>x.province===cadProvince.value&&x.municipality===cadMunicipality.value).sort((a,b)=>a.land.localeCompare(b.land,"bg")).map(x=>[x.code,x.land+" ("+x.code+")"]),"Избери землище");
   cadMunicipality.hidden=$("veStatsCadMunicipalityLabel").hidden=level==="province";
   cadLand.hidden=$("veStatsCadLandLabel").hidden=level!=="land";
   cadMunicipality.disabled=busy||!cadProvince.value;
   cadLand.disabled=busy||!cadMunicipality.value;
 }
 function cadChanged(){
   clearReport();cadControls();updateGenerate();
   status.textContent=!window.veCadastreScopeCatalog?"Кадастралният индекс още не е зареден. Отвори статистиката отново.":selectedCadScope()?"Избери кадастралните слоеве за справката.":"Избери административния обхват на кадастъра.";
 }
 for(const el of [cadProvince,cadMunicipality,cadLand])el.addEventListener("change",cadChanged);
 const byPhysical=()=>boundary.value.startsWith("physical-"),physicalLevel=()=>boundary.value.slice("physical-".length);
  const physProvince=$("veStatsPhysicalProvince"),physMunicipality=$("veStatsPhysicalMunicipality"),physLand=$("veStatsPhysicalLand");
  let physicalData=null,physicalCatalog=null;
  function selectedPhysicalScope(){
    if(!byPhysical()||!physicalData)return null;
    const level=physicalLevel();
    if(level!=="country"&&!physProvince.value||["municipality","land"].includes(level)&&!physMunicipality.value||level==="land"&&!physLand.value)return null;
    return {level,province:physProvince.value,municipality:physMunicipality.value,land:physLand.value};
  }
  function physicalOptions(el,entries,prompt){
    const selected=el.value;
    el.replaceChildren(new Option(prompt,""),...entries.map(x=>{
      const o=new Option(x.name,x.code);o.dataset.vePlace="";o.dataset.vePlaceEn=x.en||"";return o;
    }));
    if(entries.some(x=>x.code===selected))el.value=selected;
  }
  function physicalControls(){
    const c=physicalCatalog||{provinces:[],municipalities:[],lands:[]},level=physicalLevel(),ordered=xs=>xs.slice().sort((a,b)=>a.name.localeCompare(b.name,"bg"));
    physicalOptions(physProvince,ordered(c.provinces),"Избери област");
    physicalOptions(physMunicipality,ordered(c.municipalities.filter(x=>x.province===physProvince.value)),"Избери община");
    physicalOptions(physLand,ordered(c.lands.filter(x=>x.province===physProvince.value&&x.municipality===physMunicipality.value).map(x=>({code:x.code,name:x.land+" ("+x.code+")",en:x.land_en?x.land_en+" ("+x.code+")":""}))),"Избери землище");
    physProvince.hidden=$("veStatsPhysicalProvinceLabel").hidden=level==="country";
    physMunicipality.hidden=$("veStatsPhysicalMunicipalityLabel").hidden=!["municipality","land"].includes(level);
    physLand.hidden=$("veStatsPhysicalLandLabel").hidden=level!=="land";
    physProvince.disabled=busy||!physicalData;
    physMunicipality.disabled=busy||!physicalData||!physProvince.value;
    physLand.disabled=busy||!physicalData||!physMunicipality.value;
  }
  function physicalChanged(){
    clearReport();physicalControls();updateGenerate();
    status.textContent=selectedPhysicalScope()?"Готово за справка за физическите блокове.":"Избери административния обхват на физическите блокове.";
  }
  for(const el of [physProvince,physMunicipality,physLand])el.addEventListener("change",physicalChanged);
  const selectedReference=()=>candidates.find(c=>c.id===reference.value&&c.available&&c.fetchData);
 const selectedZone=()=>zones?.get(zoneSelect.value);
 const mapRef=()=>{try{return typeof map!=="undefined"&&map&&map.getLayer?map:window.map;}catch(_){return window.map;}};
 const active=(m,id)=>!!m?.getLayer(id)&&m.getLayoutProperty(id,"visibility")!=="none";
 function coords(){
   const p=ruler();
   if(!window.wxAreaMode||!Array.isArray(p)||p.length<3)return null;
   return p.map(x=>[Number(x[0]),Number(x[1])]);
 }
 function fromJson(url){
   return async()=>{
     const r=await fetch(url,{cache:"default"});
     if(!r.ok)throw Error("HTTP "+r.status+" · "+url);
     return r.json();
   };
 }
 function fetchNatura(){
   if(!naturaData){
     naturaData=fromJson(window.wxNatUrl||"natura.json")().then(data=>{
       if(data?.type!=="FeatureCollection"||!Array.isArray(data.features))
         throw Error("Невалиден GeoJSON за Натура 2000.");
       return data;
     }).catch(error=>{naturaData=null;throw error;});
   }
   return naturaData;
 }
 async function loadZones(){
   const data=await fetchNatura();
   const catalog=[];
   for(const feature of data.features){
     const {c:code,b:nameBg,n:nameLatin}=feature?.properties||{};
     if(!code||!["Polygon","MultiPolygon"].includes(feature?.geometry?.type))continue;
     const name=nameBg||nameLatin||code;
     catalog.push({
       code,name,feature,label:name===code?code:name+" ("+code+")",
       search:[nameBg,nameLatin,code].join(" ").toLocaleLowerCase("bg")
     });
   }
   if(!catalog.length)throw Error("Източникът не съдържа зони с полигонални граници.");
   catalog.sort((a,b)=>a.name.localeCompare(b.name,"bg"));
   zones=new Map(catalog.map(zone=>[zone.code,zone]));
 }
 function renderZones(){
   const previous=zoneSelect.value;
   const query=zoneSearch.value.trim().toLocaleLowerCase("bg");
   const matching=[...zones.values()].filter(zone=>zone.search.includes(query));
   zoneSelect.replaceChildren(new Option(matching.length?"Избери зона":"Няма намерени зони",""));
   for(const zone of matching)zoneSelect.add(new Option(zone.label,zone.code));
   zoneSelect.value=matching.some(zone=>zone.code===previous)?previous:"";
 }
 function clearReport(){
   report=null;
   results.replaceChildren();
   $("veStatsCSV").disabled=$("veStatsXLSX").disabled=true;
 }
 function updateGenerate(){
   generate.disabled=busy||!(byViewshed()?zonal?.ready():byPhysical()?selectedPhysicalScope():byCadastre()?selectedCadScope():byLayer()?selectedReference():byNatura()?selectedZone():coords());
 }
 function zoneChanged(){
   clearReport();
   updateGenerate();
   status.textContent=selectedZone()?"Избери слоевете за пресичане.":"Избери зона от Натура 2000.";
 }
 function updateTargetRows(){
   for(const c of candidates){const checkbox=sources.querySelector('input[value="'+c.id+'"]');if(!checkbox)continue;
     const excluded=(byCadastre()&&!cadCandidate(c))||(byNatura()&&c.id==="natura")||(byLayer()&&c.id===reference.value);
     const query=$("veStatsLayerSearch").value.trim().toLocaleLowerCase("bg");
     const hide=excluded||!!query&&!(c.name+" "+(window.veI18n?.translate(c.name)||"")).toLocaleLowerCase("bg").includes(query);
     checkbox.disabled=!c.available||excluded;checkbox.closest(".ve-stats-source-row").hidden=hide;
     const note=sources.querySelector('small[data-source="'+c.id+'"]');if(note)note.hidden=hide;
   }
 }
 function updateReferenceAttribute(){
   const src=selectedReference();
   refAttr.replaceChildren(new Option("Категория (авто)",""));
   for(const key of src?.attributes||[])refAttr.add(new Option(src.attributeLabels?.[key]||key,key));
   refAttr.value=src?.attribute||"";
   if(src?.requiresScope)scopeChoice.value="view";
   updateTargetRows();clearReport();updateGenerate();
 }
 async function changeBoundary(){
   clearReport();
   const useZone=byNatura(),layer=byLayer(),cad=byCadastre(),phys=byPhysical(),vs=byViewshed();
   $("veStatsViewshedControls").hidden=!vs;
   $("veStatsCadastreControls").hidden=!cad;
   $("veStatsPhysicalControls").hidden=!phys;
    $("veStatsTargetControls").hidden=sources.hidden=phys||vs;
    $("veStatsGeometryNote").hidden=cad||phys||vs;
    $("veStatsHeading").textContent=vs?tView("Статистика на видимостта","Visibility statistics"):phys?"Статистика на физическите блокове":cad?"Кадастрална статистика":"Статистика на пресичанията";
   $("veStatsTargetsHeading").textContent=cad?"Кадастрални слоеве":"Слоеве за пресичане (B)";
   const boxes=[...sources.querySelectorAll("input[type=checkbox]")];
   if(cad&&!cadActive){
     previousTargets=new Map(boxes.map(b=>[b.value,b.checked]));
     for(const b of boxes)b.checked=b.value.startsWith("cadastre-");
   }else if(!cad&&cadActive&&previousTargets){
     for(const b of boxes)b.checked=previousTargets.get(b.value)||false;
     previousTargets=null;
   }
   cadActive=cad;
   $("veStatsZoneControls").hidden=!useZone;
   $("veStatsLayerControls").hidden=!layer;
   updateTargetRows();updateGenerate();
   if(vs){zonal?.refresh();status.textContent=zonal?.ready()?tView("Избери слоя и административното ниво.","Choose the layer and administrative level."):tView("Първо изчисли анализ на видимостта.","Calculate a viewshed first.");updateGenerate();return;}
   if(phys){
      physicalControls();
      if(!physicalData){
        status.textContent="Зареждане на проверените обобщения на физическите блокове…";
        try{
          physicalData=await window.vePhysicalScopeData();
          physicalCatalog=window.VePhysicalScopeStatistics.catalog(physicalData.data,physicalData.registry);
        }catch(e){if(byPhysical())status.textContent="Обобщенията на физическите блокове не се заредиха: "+e.message;return;}
      }
      if(byPhysical())physicalChanged();
      return;
    }
    if(cad){cadChanged();return;}
   if(layer){status.textContent="Избери референтен слой и един или повече слоеве за пресичане.";return;}
   if(!useZone){
     status.textContent=coords()?"Избери слоевете за пресичане.":
       "Избери „Площ“ на картата и очертай поне 3 точки.";
     return;
   }
   if(!zones){
     status.textContent="Зареждане на зоните от Натура 2000…";
     try{
       await loadZones();
       renderZones();
       zoneSearch.disabled=zoneSelect.disabled=false;
     }catch(error){
       if(byNatura())status.textContent="Зоните от Натура 2000 не се заредиха: "+error.message;
       return;
     }
   }
   if(byNatura())zoneChanged();
 }
 boundary.addEventListener("change",changeBoundary);
 reference.addEventListener("change",updateReferenceAttribute);refAttr.addEventListener("change",clearReport);scopeChoice.addEventListener("change",clearReport);
 $("veStatsLayerSearch").addEventListener("input",updateTargetRows);
 $("veStatsClearTargets").onclick=()=>{for(const box of sources.querySelectorAll("input[type=checkbox]"))box.checked=false;clearReport();};
 zoneSearch.addEventListener("input",()=>{renderZones();zoneChanged();});
 zoneSelect.addEventListener("change",zoneChanged);
 function discover(){
   const out=[];
   const add=source=>out.push({available:true,...source});
   const unsupported=(name,reason)=>out.push({id:"unsupported-"+out.length,name,available:false,reason});
   const birds=$("veNatBirdsToggle")?.checked??false,habitats=$("veNatHabitatsToggle")?.checked??false;
   const nature={name:"Натура 2000",fetchData:fetchNatura,approximate:true,method:"GeoJSON · опростени граници",
     colorFor:p=>["A","B","C"].includes(p.t)?(window.wxNatColor?.(p)||(["A","C"].includes(p.t)?"#1976d2":"#7cfc00")):null,
      group:p=>({A:"Птици (SPA)",B:"Местообитания (SCI/SAC)",C:"Птици и местообитания"}[p.t]||"Други"),attribute:"t",attributes:["t","c","b","n"]};
   add({...nature,id:"natura",selected:birds||habitats});
   add({...nature,id:"natura-birds",name:"Натура 2000 - птици (SPA)",selected:false,colorFor:()=>"#1976d2",filter:p=>p.t==="A"||p.t==="C"});
   add({...nature,id:"natura-habitats",name:"Натура 2000 - местообитания (SCI/SAC)",selected:false,colorFor:()=>"#7cfc00",filter:p=>p.t==="B"||p.t==="C"});
   add({
     id:"mosv",name:"Приоритетни зони за вятърна енергия",fetchData:fromJson("mosv-priority.geojson"),
     selected:Boolean($("mosvPanel")?.querySelector('input[type="checkbox"]')?.checked),
     group:p=>String(p.Text||p.name||"Приоритетна зона"),attribute:"Text",attributes:["Text","name"],
     attributeLabels:{Text:"Име на зона"}
   });
   add({
     id:"protected",name:"Защитени територии",fetchData:fromJson(window.wxZztUrl||"protected.json"),
     selected:Boolean(window.wxZztOn),approximate:true,method:"GeoJSON · опростени граници",
     colorFor:p=>window.wxZztColor?.(p)||null,
     group:p=>String(p.t||p.cat||p.type||"Защитена територия"),
     attribute:"t",attributes:["t","cat","type","n","i"]
   });
   add({
     id:"soil",name:"Почвена карта",fetchData:fromJson("soil.geojson"),
     selected:Boolean($("soilPanel")?.querySelector('input[type="checkbox"]')?.checked),
     colorFor:p=>window.veSoilLegendColor?.(p)||null,
     group:p=>String(p.FAOSMU||p.soilGroup||p.BG_LEGENDE||"Без код"),
     attribute:"FAOSMU",attributes:["FAOSMU","soilGroup","BG_LEGENDE","TEXTURE"]
   });
   for(const cfg of (window.veGeologicalStatsSources?.()||[]))add(cfg);
   for(const cfg of (window.veJicaStatsSources?.({includeHidden:true})||[])){
     add({id:"ve-jica-"+cfg.id,name:cfg.name,fetchData:cfg.fetchData,selected:!!cfg.selected,colorFor:cfg.colorFor,
       group:p=>String(p.type||p.KIND||p.CLASS||cfg.name),attributes:cfg.attributes?.length?cfg.attributes:["type","KIND","CLASS","NAME","CODE"]});
   }
   const physical=window.vePhysicalStatsSource?.({includeHidden:true,allClasses:true});
   if(physical)out.push({...physical,colorFor:p=>window.vePhysicalLegendColor?.(p)||null});
   else unsupported("МЗХ · Физически блокове","Оригиналните геометрии все още не са достъпни за статистика.");
   for(const cfg of (window.VeStatisticsSources?.sources()||[]))add(cfg.id.startsWith("flh-")?{...cfg,colorFor:p=>window.veFLHLegendColor?.(p)||null}:cfg);
   for(const cfg of (window.veRegionalCadastreStatsSources?.()||[]))add(cfg);
   const viewshed=window.veViewshedStatsSource?.();if(viewshed)add(viewshed);
   else unsupported("Анализ на видимостта - резултат","Първо изчисли видимостта на картата.");
   unsupported("Кадастър - INSPIRE WMS","Няма проверен пълен векторен източник за пространствено пресичане; WMS показва изображения.");
   unsupported("Топографски WMS и картографски подложки","Растерните изображения не съдържат векторни геометрии или числови стойности за пресичане.");
   return out;
 }
 function show(requested){
   if(busy)return;
   clearReport();
   candidates=discover();sources.replaceChildren();$("veStatsLayerSearch").value="";cadActive=false;previousTargets=null;
   const refs=candidates.filter(c=>c.available&&c.fetchData);
   reference.replaceChildren(...refs.map(c=>new Option(c.name,c.id)));
   reference.value=refs.some(c=>c.id==="natura")?"natura":(refs[0]?.id||"");scopeChoice.value="full";
   candidates.forEach(c=>{
     const label=document.createElement("label");label.className="ve-stats-source";
     const checkbox=document.createElement("input");checkbox.type="checkbox";
     checkbox.value=c.id;checkbox.checked=c.available&&c.selected!==false;checkbox.disabled=!c.available;checkbox.addEventListener("change",clearReport);
     const span=document.createElement("span");span.textContent=c.name+(c.approximate?" - приблизително":c.available?"":" - няма достъпен източник");
     label.append(checkbox,span);
     const row=document.createElement("div");row.className="ve-stats-source-row";row.append(label);
     if(c.available&&c.attributes?.length){
       const attr=document.createElement("select");attr.className="ve-stats-attribute";
       attr.setAttribute("aria-label","Групиране по атрибут за "+c.name);
       const automatic=document.createElement("option");automatic.value="";
       automatic.textContent="Категория (авто)";attr.append(automatic);
       for(const key of c.attributes){
         attr.add(new Option(c.attributeLabels?.[key]||key,key));
       }
       attr.value=c.attribute||"";
       c.attribute=attr.value;
       attr.addEventListener("change",()=>{c.attribute=attr.value;clearReport();});
       row.append(attr);
     }
     sources.append(row);
     if(!c.available){const note=document.createElement("small");note.textContent=c.reason;note.dataset.source=c.id;sources.append(note);}
   });
   boundary.value=requested==="viewshed-zonal"?requested:coords()?"drawn":((byCadastre()||byPhysical()||byViewshed())?boundary.value:"natura");
   overlay.hidden=false;
   updateReferenceAttribute();changeBoundary();
 }
 trigger.addEventListener("click",e=>{
   e.stopPropagation();
   if(toolsMenu)toolsMenu.hidden=true;document.getElementById("veToolsButton")?.setAttribute("aria-expanded","false");
   const menu=document.getElementById("veMeasureMenu");
   if(menu)menu.hidden=true;
   const rulerButton=document.getElementById("rulerbtn");
   if(rulerButton)rulerButton.setAttribute("aria-expanded","false");
   show();
 });
 window.veOpenViewshedStatistics=()=>{if(busy)return false;show("viewshed-zonal");return true;};
 window.addEventListener("ve-viewshed-result",()=>{if(byViewshed()&&!busy){clearReport();zonal?.refresh();updateGenerate();}});
 new MutationObserver(()=>{if(report?.mode==="viewshed-zonal"&&!busy&&!overlay.hidden)present(report);}).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
 function close(){if(!busy)overlay.hidden=true;}
 $("veStatsClose").onclick=close;
 overlay.addEventListener("click",e=>{if(e.target===overlay)close();});
 document.addEventListener("keydown",e=>{if(e.key==="Escape"&&!overlay.hidden)close();});
 const load=(url,globalName)=>new Promise((resolve,reject)=>{
   if(window[globalName])return resolve(window[globalName]);
   const script=document.createElement("script");script.src=url;
   script.onload=()=>window[globalName]?resolve(window[globalName]):reject(Error(globalName+" не е наличен."));
   script.onerror=()=>reject(Error("Библиотеката за геоанализ/експорт не се зареди."));document.head.append(script);
 });
 const turfLib=()=>load("vendor/turf.min.js","turf");
 const excelLib=()=>load("vendor/xlsx.full.min.js","XLSX");
 const bbox=geometry=>{
   if(!geometry)return null;
   let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
   function visit(a){
     if(!a)return;
     if(typeof a[0]==="number"){
       minX=Math.min(minX,a[0]);maxX=Math.max(maxX,a[0]);
       minY=Math.min(minY,a[1]);maxY=Math.max(maxY,a[1]);
     }else if(Array.isArray(a))a.forEach(visit);
   }
   if(geometry.type==="GeometryCollection")
     (geometry.geometries||[]).forEach(g=>{const bounds=bbox(g);if(bounds){
       minX=Math.min(minX,bounds[0]);minY=Math.min(minY,bounds[1]);
       maxX=Math.max(maxX,bounds[2]);maxY=Math.max(maxY,bounds[3]);}});
   else visit(geometry.coordinates);
   return Number.isFinite(minX)?[minX,minY,maxX,maxY]:null;
 };
 const overlaps=(a,b)=>a&&b&&a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1];
 function identify(f,index){
   const p=f.properties||{};
   for(const k of ["cadnum","c","i","ID","id","OBJECTID","FID","fid","BLOCK_ID","ident","IDENT","code"]){
     if(p[k]!=null&&String(p[k]).trim())return String(p[k]);
   }
   return f.id!=null?String(f.id):String(index+1);
 }
 function featureName(f){
   const p=f.properties||{};
   for(const k of ["b","NAME","name","n","Text","NAME_LAT","BG_LEGENDE","USAGEBUL"]){
     if(p[k])return String(p[k]);
   }
   return "";
 }
 const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
 async function analyze(selected,polygon,t,fullZone){
   const limits=bbox(polygon.geometry),totalArea=t.area(polygon);
   if(!(totalArea>0))throw Error("Границата за анализ трябва да има положителна площ.");
   let vertices=0;
   t.coordEach(polygon,()=>{vertices++;},true);
   const summary=[],details=[],warnings=[];let completedSources=0;
   for(let pos=0;pos<selected.length;pos++){
     const src=selected[pos];status.textContent="Зареждане и пресичане: "+src.name+" ("+(pos+1)+"/"+selected.length+")…";
     const aggregates=new Map(),localDetails=[];let failures=0;
     const attribute=src.attribute||"Категория";
     const colors=window.VeStatisticsCharts?.makeColorResolver(src,mapRef());
     const method=src.method||(src.approximate?"Приблизително":"GeoJSON");
     const accept=(p,hit,featureId,featureLabel)=>{
       const category=src.attribute&&p[src.attribute]!=null&&String(p[src.attribute]).trim()?
         String(p[src.attribute]):String(src.group?.(p)||"Неуточнена");
       if(!aggregates.has(category))
         aggregates.set(category,{layer:src.name,attribute,
           category,count:0,area_m2:0,length_m:0,points:0,method});
       const row=aggregates.get(category);
       row.count++;row.area_m2+=hit.area;row.length_m+=hit.length;row.points+=hit.points;
       window.VeStatisticsCharts?.mergeColor(row,colors?.(p));
       localDetails.push({layer:src.name,attribute,category,
         feature_id:featureId,feature_name:featureLabel||"",
         intersection_m2:hit.area,intersection_dka:hit.area/1000,intersection_ha:hit.area/10000,
         intersection_length_m:hit.length,points_inside:hit.points,
         percent_of_polygon_area:hit.area/totalArea*100,
         method});
     };
     if(src.processPolygon){
       try{
         const diagnostic=await src.processPolygon(polygon,t,
           f=>accept(f.props,{area:f.area,length:f.length,points:f.points},f.featureId,f.featureName),
           message=>{status.textContent=message;},{fullZone});
         if(diagnostic?.warning)warnings.push(diagnostic.warning);
       }catch(e){warnings.push(src.name+": "+e.message);continue;}
     }else{
       let geo;
       try{geo=await src.fetchData({bbox:limits,t,progress:message=>{status.textContent=message;}});}catch(e){warnings.push(src.name+": "+e.message);continue;}
       if(geo?.warning)warnings.push(src.name+": "+geo.warning);
       if(geo?.type!=="FeatureCollection"||!Array.isArray(geo.features)){
         warnings.push(src.name+": невалиден GeoJSON.");continue;
       }
       for(let i=0;i<geo.features.length;i++){
         const f=geo.features[i],g=f?.geometry;
         if(i%500===0)await tick();
         if(!g||(src.filter&&!src.filter(f.properties||{})))continue;
         if(!overlaps(limits,bbox(g)))continue;
         let hit;
         try{hit=core().intersect(f,polygon,t);}catch(e){failures++;continue;}
         if(!hit||hit.touch&&src.grid)continue;
         accept(f.properties||{},hit,identify(f,i),featureName(f));
       }
     }
     completedSources++;
     for(const detail of localDetails)details.push(detail);
     summary.push(...aggregates.values());
     if(failures)warnings.push(src.name+": "+failures+" геометрии не можаха да се обработят.");
     if(!aggregates.size)summary.push({layer:src.name,attribute,
       category:failures?"Няма потвърдено пресичане":"Няма пресичане",count:0,area_m2:0,length_m:0,points:0,method});
   }
   if(!completedSources)throw Error("Няма успешно обработен слой: "+warnings.join(" | "));
   return {summary,details,warnings,polygon_m2:totalArea,vertices,generated:new Date().toISOString()};
 }
 function category(src,p){
   return src.attribute&&p?.[src.attribute]!=null&&String(p[src.attribute]).trim()?String(p[src.attribute]):String(src.group?.(p||{})||"Неуточнена");
 }
 function labelMethod(src){return src.method||(src.approximate?"Приблизително":"GeoJSON");}
 function viewBounds(){
   const b=mapRef()?.getBounds?.();
   if(!b)throw Error("Няма достъпен текущ изглед на картата.");
   const box=[b.getWest(),b.getSouth(),b.getEast(),b.getNorth()];
   if(!box.every(Number.isFinite)||box[0]>=box[2]||box[1]>=box[3])throw Error("Невалиден обхват.");
   return box;
 }
 async function analyzeLayers(src,selected,t,scope){
   const C=core(),warnings=[],summary=[],details=[],areas=new Map();
   if(!C)throw Error("Липсва библиотеката за пресичане на слоеве.");
   if(src.requiresScope&&!scope)throw Error("За избрания референтен слой използвай текущия изглед.");
   const get=async(c,bbox)=>{status.textContent="Зареждане: "+c.name;const geo=await c.fetchData({bbox,t,progress:msg=>status.textContent=msg});
     if(geo.warning)warnings.push(c.name+": "+geo.warning);
     const p=await C.prepare(geo,{filter:c.filter,scope,filterBounds:bbox,t});
     if(p.invalid)warnings.push(c.name+": "+p.invalid+" невалидни или необработени геометрии.");
     return p.items;
   };
   const A=await get(src,scope);
   for(const a of A){const k=category(src,a.f.properties);a.area=C.area(a.f,t);a.category=k;areas.set(k,(areas.get(k)||0)+a.area);}
   const extent=C.extent(A);let completed=0,allCandidates=0;
   for(const target of selected){
     const rows=new Map(),local=[];let B=[];
     const colors=window.VeStatisticsCharts?.makeColorResolver(target,mapRef());
     try{
       if(extent)B=await get(target,extent);
       const method=labelMethod(src)+" / "+labelMethod(target);
       const diag=await C.pairs(A,B,t,{progress:(i,n,k)=>status.textContent="Пресичане: "+target.name+" · "+i+"/"+n+" · "+k,
         consume(a,b,h){
           if(h.touch&&(src.grid||target.grid))return;
           const ka=a.category,kb=category(target,b.f.properties),key=JSON.stringify([ka,kb]),aa=areas.get(ka)||0;
           if(!rows.has(key))rows.set(key,{reference:src.name,reference_attribute:src.attribute||"Категория",reference_category:ka,
             layer:target.name,attribute:target.attribute||"Категория",category:kb,count:0,area_m2:0,length_m:0,points:0,touches:0,reference_area_m2:aa,method});
           const row=rows.get(key);row.count++;row.area_m2+=h.area;row.length_m+=h.length;row.points+=h.points;if(h.touch)row.touches++;
           window.VeStatisticsCharts?.mergeColor(row,colors?.(b.f.properties||{}));
           const fa=a.area;
           if(details.length+local.length>=200000)throw Error("Над 200 000 общо пресичания. Намали обхвата или броя на слоевете.");
           local.push({reference:src.name,reference_attribute:row.reference_attribute,reference_category:ka,reference_id:identify(a.f,a.index),reference_name:featureName(a.f),
             layer:target.name,attribute:row.attribute,category:kb,feature_id:identify(b.f,b.index),feature_name:featureName(b.f),
             intersection_m2:h.area,intersection_dka:h.area/1000,intersection_ha:h.area/10000,intersection_length_m:h.length,points:h.points,touch_only:h.touch,
             percent_of_reference_feature:fa>0?h.area/fa*100:null,method});
         }});
       allCandidates+=diag.candidates;if(diag.failures)warnings.push(target.name+": "+diag.failures+" двойки с необработена геометрия.");
       if(!rows.size)rows.set("",{reference:src.name,reference_attribute:src.attribute||"Категория",reference_category:"",layer:target.name,attribute:target.attribute||"Категория",
         category:diag.failures?"Няма потвърдено пресичане":"Няма пресичане",count:0,area_m2:0,length_m:0,points:0,touches:0,reference_area_m2:[...areas.values()].reduce((a,b)=>a+b,0),method});
       completed++;for(const row of rows.values())summary.push(row);for(const d of local)details.push(d);
     }catch(e){warnings.push(target.name+": "+e.message);}
   }
   if(!completed)throw Error("Няма успешно обработен слой: "+warnings.join(" | "));
   return {mode:"layers",reference:src.name,referenceAttribute:src.attribute||"Категория",referenceCount:A.length,scope,summary,details,warnings,candidates:allCandidates,generated:new Date().toISOString()};
 }
 const fmt=x=>x==null?"-":Number(x).toLocaleString("bg-BG",{maximumFractionDigits:2});
 function present(r){
   results.replaceChildren();
   const heading=document.createElement("p");
   const layerMode=r.mode==="layers",cad=r.mode==="cadastre-scope";
   if(r.mode==="viewshed-zonal"){window.VeViewshedZonalUI.render(results,r);return;}
   if(r.mode==="physical-scope"){
      const scopeTitle=document.createElement("strong"),place=document.createElement("span");
      const label={country:"Държава",province:"Област",municipality:"Община",land:"Землище"}[r.scope.level],suffix=r.scope.land?" ("+r.scope.land+")":"";
      scopeTitle.textContent=label+": ";place.dataset.vePlace="";place.dataset.vePlaceEn=r.scope_name_en?r.scope_name_en+suffix:"";place.textContent=r.scope_name+suffix;
      heading.append(scopeTitle,place,document.createTextNode(" · "+fmt(r.block_count)+" физически блока · "+fmt(r.land_count)+" землища · "+fmt(r.area_m2/1000)+" дка"));
      results.append(heading);
      const note=document.createElement("p");note.className="ve-stats-note";
      note.textContent="Площите са сферични площи на целите оригинални блокове, отнесени към землището по първите пет цифри на PHBIDENT. Блоковете не се изрязват по административните граници. Това не е геометрична площ на административната територия.";
      results.append(note);
      const source=document.createElement("p");source.className="ve-stats-note";
      source.append(document.createTextNode("Източници: "));
      for(const [text,href] of [["МЗХ · физически блокове 2025","https://shape.mzh.government.bg/00_BG/2025/FINAL_KAM_2025/FB_Physical_blocks/"],["НСИ · ЕКАТТЕ 2025",r.registry_source],["Наредба № 105",window.VePhysicalScopeStatistics.LAW]]){
        const a=document.createElement("a");a.textContent=text;a.href=href;a.target="_blank";a.rel="noopener noreferrer";source.append(a,document.createTextNode(" · "));
      }
      source.append(document.createTextNode("В оригиналния национален DBF полето EKATTE е некоректно; използва се префиксът на PHBIDENT."));
      results.append(source);
      if(!r.block_count){const empty=document.createElement("p");empty.textContent="Няма физически блокове в избрания обхват.";results.append(empty);return;}
      try{window.VeStatisticsCharts?.render(results,r);}catch(e){console.warn("Statistics charts:",e);}
      const table=document.createElement("table"),head=document.createElement("thead"),h=document.createElement("tr"),body=document.createElement("tbody");
      for(const label of ["Начин на ползване","Брой физически блокове","Площ (дка)","Дял от площта (%)","Дял от броя (%)"]){const th=document.createElement("th");th.textContent=label;h.append(th);}
      head.append(h);table.append(head);
      for(const row of r.summary){const tr=document.createElement("tr");
        for(const v of [row.category,fmt(row.count),fmt(row.area_m2/1000),fmt(r.area_m2>0?row.area_m2/r.area_m2*100:null),fmt(row.count/r.block_count*100)]){
          const td=document.createElement("td");td.textContent=String(v);tr.append(td);
        }body.append(tr);
      }
      table.append(body);results.append(table);return;
    }
    if(cad){
      const scopeTitle=document.createElement("strong"),place=document.createElement("span");
     const label={province:"Област",municipality:"Община",land:"Землище"}[r.scope.level];
     scopeTitle.textContent=label+": ";place.dataset.vePlace="";place.textContent=r.scope_name+(r.scope.land?" ("+r.scope.land+")":"");
     heading.append(scopeTitle,place,document.createTextNode(" · "+fmt(r.parcel_count)+" имота · "+fmt(r.land_count)+" землища · "+fmt(r.area_m2/1000)+" дка"));
     results.append(heading);
     const note=document.createElement("p");note.className="ve-stats-note";
     note.textContent="Площите са суми на записаните площи на имотите (AREA) в кадастралния източник, а не геометрична площ на административната територия. Не сумирай площите от различните кадастрални слоеве.";
     results.append(note);
     if(r.missing_area_count){const warning=document.createElement("p");warning.className="ve-stats-note";warning.textContent=fmt(r.missing_area_count)+" имота без положителна записана площ са включени в броя, но не и в сумите и процентите по площ.";results.append(warning);}
     try{window.VeStatisticsCharts?.render(results,r);}catch(e){console.warn("Statistics charts:",e);}
     const table=document.createElement("table"),head=document.createElement("thead"),h=document.createElement("tr"),body=document.createElement("tbody");
     for(const label of ["Слой","Клас","Код","Брой имоти","Площ (дка)","Дял от площта (%)","Дял от броя (%)","Без положителна площ"]){const th=document.createElement("th");th.textContent=label;h.append(th);}
     head.append(h);table.append(head);
     for(const row of r.summary){const tr=document.createElement("tr");
       for(const v of [row.layer,row.category,row.class_code,fmt(row.count),fmt(row.area_m2/1000),fmt(r.area_m2>0?row.area_m2/r.area_m2*100:null),fmt(row.count/r.parcel_count*100),fmt(row.missing_area)]){
         const td=document.createElement("td");td.textContent=String(v);tr.append(td);
       }body.append(tr);
     }
     table.append(body);results.append(table);return;
   }
   heading.textContent=layerMode?r.reference+" · "+fmt(r.referenceCount)+" референтни обекта · "+r.details.length+" пресечени двойки · "+(r.scope?"Текущ изглед на картата":"Целият обхват на слой A"):
     (r.zone?"Натура 2000 · "+r.zone.label+" · ":"Площ на полигона: ")+fmt(r.polygon_m2)+" m² · "+r.summary.length+" реда обобщение · "+r.details.length+" пресечени обекта.";
   results.append(heading);
   try{window.VeStatisticsCharts?.render(results,r);}catch(e){console.warn("Statistics charts:",e);}
   const table=document.createElement("table"),thead=document.createElement("thead"),tr=document.createElement("tr");
   for(const label of layerMode?["Слой A","Атрибут A","Стойност A","Слой B","Атрибут B","Стойност B","Пресечени двойки","Площ (дка)","Дял от A (%)","Дължина (м)","Точки","Само допиране","Метод"]:["Слой","Атрибут","Стойност","Пресичания","Площ (дка)",
      r.zone?"Дял от зоната (%)":"Дял (%)","Дължина (м)","Точки","Метод"]){
     const th=document.createElement("th");th.textContent=label;tr.append(th);
   }thead.append(tr);table.append(thead);
   const body=document.createElement("tbody");
   for(const row of r.summary.slice(0,200)){
     const tr=document.createElement("tr");
     for(const value of layerMode?[row.reference,row.reference_attribute,row.reference_category,row.layer,row.attribute,row.category,row.count,fmt(row.area_m2/1000),fmt(row.reference_area_m2>0?row.area_m2/row.reference_area_m2*100:null),fmt(row.length_m),row.points,row.touches,row.method]:
       [row.layer,row.attribute,row.category,row.count,fmt(row.area_m2/1000),fmt(row.area_m2/r.polygon_m2*100),fmt(row.length_m),row.points,row.method]){
       const td=document.createElement("td");td.textContent=String(value);tr.append(td);
     }body.append(tr);
   }table.append(body);results.append(table);
   if(r.summary.length>200){const p=document.createElement("p");p.textContent="Показани са първите 200 реда. Експортът съдържа всички.";results.append(p);}
   if(r.warnings.length){const p=document.createElement("p");p.textContent="Ограничения: "+r.warnings.join(" | ");results.append(p);}
 }
 generate.onclick=async()=>{
   if(busy)return;
   const zone=byNatura()?selectedZone():null,layerMode=byLayer(),cadScope=selectedCadScope(),physicalScope=selectedPhysicalScope(),vs=byViewshed();
   const p=boundary.value==="drawn"?coords():null;
   const ref=layerMode?{...selectedReference(),attribute:refAttr.value}:null;
   if(!zone&&!p&&!ref?.id&&!cadScope&&!physicalScope&&!(vs&&zonal?.ready())){updateGenerate();return;}
   const checked=new Set([...sources.querySelectorAll('input:checked:not(:disabled)')].map(x=>x.value));
   const chosen=candidates.filter(c=>c.available&&checked.has(c.id)).map(c=>({...c}));
   if(!chosen.length&&!physicalScope&&!vs){status.textContent="Избери поне един слой за анализ.";return;}
   busy=true;if(vs)zonal?.setBusy(true);
   boundary.disabled=zoneSearch.disabled=zoneSelect.disabled=reference.disabled=refAttr.disabled=scopeChoice.disabled=cadProvince.disabled=cadMunicipality.disabled=cadLand.disabled=physProvince.disabled=physMunicipality.disabled=physLand.disabled=true;
   updateGenerate();
   clearReport();
   try{
     if(vs){
        report=await zonal.run(await turfLib(),message=>status.textContent=message);
      }else if(physicalScope){
        status.textContent="Зареждане на проверените обобщения на физическите блокове…";
        report=await window.vePhysicalScopeReport(physicalScope);
      }else if(cadScope){
        status.textContent="Зареждане на проверените кадастрални обобщения…";
       report=await window.veCadastreScopeReport(cadScope,chosen.map(c=>c.id));
     }else{
     const t=await turfLib();
     if(layerMode)report=await analyzeLayers(ref,chosen,t,scopeChoice.value==="view"?viewBounds():null);
     else{
       const polygon=zone?zone.feature:t.polygon([[...p,p[0]]]);
       report={...await analyze(chosen,polygon,t,!!zone),zone};
     }}
     present(report);
     status.textContent=vs?tView("Готово: ","Complete: ")+report.rows.length+tView(" административни единици."," administrative units."):physicalScope?"Готово: "+fmt(report.block_count)+" физически блока в избрания обхват.":cadScope?"Готово: "+fmt(report.parcel_count)+" имота в кадастралния обхват.":"Готово: "+report.details.length+" пресичания. Отчетът е за състоянието при генерирането.";
     $("veStatsCSV").disabled=$("veStatsXLSX").disabled=!!physicalScope&&!report.block_count;
   }catch(e){status.textContent=vs&&e.name==="AbortError"?tView("Справката е прекъсната.","Report cancelled."):tView("Анализът не успя: ","Analysis failed: ")+e.message;if(e.name!=="AbortError")console.error(e);}
   finally{
     busy=false;if(vs)zonal?.setBusy(false);
     boundary.disabled=reference.disabled=refAttr.disabled=scopeChoice.disabled=cadProvince.disabled=false;
     if(byCadastre())cadControls();
      if(byPhysical())physicalControls();
     zoneSearch.disabled=zoneSelect.disabled=!zones;
     updateGenerate();
   }
 };
 function csvValue(v){
   if(typeof v==="number")return Number.isFinite(v)?String(v):"";
   let s=String(v??"");if(/^[=+@-]/.test(s))s="'"+s;
   return '"'+s.replace(/"/g,'""')+'"';
 }
 function download(data,type,ext){
   const a=document.createElement("a");const blob=new Blob([data],{type});
   const url=URL.createObjectURL(blob);a.href=url;
   a.download=(report?.mode==="viewshed-zonal"?"Via_Eolica_viewshed_zonal_":report?.mode==="physical-scope"?"Via_Eolica_physical_statistics_":report?.mode==="cadastre-scope"?"Via_Eolica_cadastre_statistics_":"Via_Eolica_polygon_statistics_")+new Date().toISOString().slice(0,10)+"."+ext;
   document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
 }
 const uiText=v=>window.veI18n?.translate(v)??v;
 function summaryRows(r){
   if(r.mode==="viewshed-zonal")return window.VeViewshedZonalUI.exportRows(r);
    if(r.mode==="physical-scope")return r.summary.map(x=>({
      scope_level:r.scope.level,province_code:r.scope.province,province:r.scope.province_name,municipality_code:r.scope.municipality,municipality:r.scope.municipality_name,ekatte:r.scope.land,cadastral_area:r.scope.land_name,
      scope_name_en:r.scope_name_en,usagebul:x.category,category:uiText(x.category),blocks:x.count,area_m2:x.area_m2,area_dka:x.area_m2/1000,area_ha:x.area_m2/10000,
      percent_of_area:r.area_m2>0?x.area_m2/r.area_m2*100:null,percent_of_blocks:x.count/r.block_count*100,total_scope_blocks:r.block_count,total_scope_area_m2:r.area_m2,
      method:uiText(r.method),source_commit:r.source_commit,registry_source:r.registry_source,registry_sha256:r.registry_sha256,national_raw_ekatte_mismatch_count:r.raw_ekatte_mismatch_count,national_unmapped_blocks:r.unmapped,generated_utc:r.generated
    }));
   if(r.mode==="cadastre-scope")return r.summary.map(x=>({
     scope_level:r.scope.level,province:r.scope.province,municipality:r.scope.municipality||"",cadastral_area:r.scope.landName||"",ekatte:r.scope.land||"",
     layer:uiText(x.layer),class_code:x.class_code,category:uiText(x.category),parcels:x.count,area_m2:x.area_m2,area_dka:x.area_m2/1000,area_ha:x.area_m2/10000,
     percent_of_recorded_area:r.area_m2>0?x.area_m2/r.area_m2*100:null,percent_of_parcels:x.count/r.parcel_count*100,
     parcels_without_positive_area:x.missing_area,total_scope_parcels:r.parcel_count,total_scope_recorded_area_m2:r.area_m2,total_scope_missing_area:r.missing_area_count,
     method:uiText(r.method),dataset_commit:r.dataset_commit,generated_utc:r.generated
   }));
   if(r.mode==="layers")return r.summary.map(x=>({
   reference_layer:uiText(x.reference),reference_attribute:uiText(x.reference_attribute),reference_value:x.reference_category,
   layer:uiText(x.layer),attribute:uiText(x.attribute),attribute_value:x.category,intersected_pairs:x.count,
   area_m2:x.area_m2,area_dka:x.area_m2/1000,area_ha:x.area_m2/10000,reference_area_m2:x.reference_area_m2,
   percent_of_reference_area:x.reference_area_m2>0?x.area_m2/x.reference_area_m2*100:null,length_m:x.length_m,points:x.points,touch_only_pairs:x.touches,
   method:uiText(x.method),scope_bbox:r.scope?.join(",")||"full_reference_extent",warnings:r.warnings.join(" | "),generated_utc:r.generated
 }));return r.summary.map(x=>({
   layer:uiText(x.layer),attribute:uiText(x.attribute),attribute_value:x.category,intersections_or_fragments:x.count,
   method:uiText(x.method),
   area_m2:x.area_m2,area_dka:x.area_m2/1000,area_ha:x.area_m2/10000,
   percent_of_polygon_area:x.area_m2/r.polygon_m2*100,
   length_m:x.length_m,points_inside:x.points,
   polygon_m2:r.polygon_m2,warnings:r.warnings.join(" | "),generated_utc:r.generated,
   ...(r.zone?{natura_zone_code:r.zone.code,natura_zone_name:r.zone.name}:{})
 }));}
 $("veStatsCSV").onclick=()=>{
   if(!report)return;
   const rows=summaryRows(report),keys=Object.keys(rows[0]||{layer:"",category:"",intersected_features:0,area_m2:0,area_dka:0,area_ha:0,length_m:0,points_inside:0,polygon_m2:0,generated_utc:""});
   const lines=[keys.map(csvValue).join(";"),...rows.map(row=>keys.map(k=>csvValue(row[k])).join(";"))];
   download("\uFEFF"+lines.join("\r\n"),"text/csv;charset=utf-8","csv");
 };
 $("veStatsXLSX").onclick=async()=>{
   const current=report;
   if(!current)return;
   $("veStatsXLSX").disabled=true;
   try{
     const X=await excelLib(),book=X.utils.book_new();
     X.utils.book_append_sheet(book,X.utils.json_to_sheet(summaryRows(current)),uiText("Обобщение"));
     if(!["cadastre-scope","physical-scope","viewshed-zonal"].includes(current.mode))X.utils.book_append_sheet(book,X.utils.json_to_sheet(current.details.map(x=>({...x,layer:uiText(x.layer),attribute:uiText(x.attribute),method:uiText(x.method)}))),uiText("Пресичания"));
     if(current.mode==="viewshed-zonal"){
       X.utils.book_append_sheet(book,X.utils.json_to_sheet(window.VeViewshedZonalUI.exportBands(current)),tView("Брой видими ВГ","Visible turbine count"));
       X.utils.book_append_sheet(book,X.utils.json_to_sheet(current.classes.map(c=>({scope_code:c.scope,category:uiText(c.category),visible_area_m2:c.visible_m2,visible_features:c.count,legend_color:c.color}))),tView("Класове","Classes"));
       X.utils.book_append_sheet(book,X.utils.aoa_to_sheet([[tView("Методика","Method"),window.VeViewshedZonalUI.method(current.source)],["Radius (km)",current.metadata.radius],["Cell (m)",current.metadata.cell],["Source revision",current.revision],["Generated UTC",current.generated]]),uiText("Методика"));
     }else if(current.mode==="physical-scope")X.utils.book_append_sheet(book,X.utils.aoa_to_sheet([
        ["Поле","Стойност"],["Обхват",current.scope.level],["Област",current.scope.province_name],["Община",current.scope.municipality_name],["Землище",current.scope.land_name],["ЕКАТТЕ",current.scope.land||""],["Брой физически блокове",current.block_count],["Площ (м²)",current.area_m2],
        ["Метод",current.method],["Ревизия на данните",current.source_commit],["НСИ · ЕКАТТЕ 2025",current.registry_source],["Наредба № 105",window.VePhysicalScopeStatistics.LAW],["Дата UTC",current.generated]
      ].map(row=>row.map(uiText))),uiText("Методика"));
      else if(current.mode==="cadastre-scope")X.utils.book_append_sheet(book,X.utils.aoa_to_sheet([
       ["Поле","Стойност"],["Обхват",current.scope.level],["Област",current.scope.province],["Община",current.scope.municipality||""],["Землище",current.scope.landName||""],["ЕКАТТЕ",current.scope.land||""],
       ["Брой имоти",current.parcel_count],["Площ (м²)",current.area_m2],["Без положителна площ",current.missing_area_count],
       ["Метод",current.method],["Ревизия на кадастралните данни",current.dataset_commit],["Дата UTC",current.generated]
     ].map(row=>row.map(uiText))),uiText("Методика"));
     else if(current.mode==="layers")X.utils.book_append_sheet(book,X.utils.aoa_to_sheet([
       ["Поле","Стойност"],["Референтен слой (A)",uiText(current.reference)],["Референтни обекти",current.referenceCount],
       ["Обхват",current.scope?.join(",")||"Целият обхват на слой A"],["Дата UTC",current.generated],
       ["Метод","Пресичания по двойки геометрии: площ, дължина, точки и допирания. Площите са суми на двойки, не уникална обединена площ; припокриванията могат да надвишат 100%."],
       ["Ограничения",current.warnings.join(" | ")]
     ].map(row=>row.map(uiText))),uiText("Методика"));
     else X.utils.book_append_sheet(book,X.utils.aoa_to_sheet([
       ["Поле","Стойност"],["Граница за анализа",current.zone?"Натура 2000 · "+current.zone.label:"Начертан полигон"],
       [current.zone?"Площ на зоната (m²)":"Площ на полигона (m²)",current.polygon_m2],
       ["Върхове",current.vertices],["Дата UTC",current.generated],
       ["Метод","Пресичане на GeoJSON геометрии. Физическите блокове са с оригинални GeoJSONSeq геометрии. Площите са сферични, а дължините са геодезични."],
       ["Ограничения",current.warnings.join(" | ")],
       ["Забележка","Натура 2000 и защитените територии могат да са опростени. Припокриванията могат да надвишат 100%. Физическите блокове използват оригинални геометрии, разделени по територии и автоматично зареждани от GitHub. WMS не се изчисляват."]
     ].map(row=>row.map(uiText))),uiText("Методика"));
     X.writeFile(book,(current.mode==="viewshed-zonal"?"Via_Eolica_viewshed_zonal_":current.mode==="physical-scope"?"Via_Eolica_physical_statistics_":current.mode==="cadastre-scope"?"Via_Eolica_cadastre_statistics_":"Via_Eolica_polygon_statistics_")+new Date().toISOString().slice(0,10)+".xlsx");
   }catch(e){status.textContent="Експортът към Excel не успя: "+e.message;}
   finally{$("veStatsXLSX").disabled=busy||!report||report.mode==="physical-scope"&&!report.block_count;}
 };
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();


