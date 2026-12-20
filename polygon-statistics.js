/* Via Eolica: polygon overlay statistics. GeoJSON intersections are calculated
   from complete selected source files, never from clipped screen pixels.
   Physical blocks use indexed original FlatGeobuf; WMS remains unsupported. */
(function(){
"use strict";
const NATURA_SCOPES={
 all:{label:"Всички типове зони",types:["A","B","C"]},
 birds:{label:"Зони за птиците",types:["A","C"]},
 habitats:{label:"Зони за местообитанията",types:["B","C"]}
};
function init(){
 const measureWrap=document.getElementById("veAreaWrap"),ruler=window.wxRulerGet;
 if(!measureWrap||typeof ruler!=="function"){setTimeout(init,350);return;}
 if(document.getElementById("vePolygonStatsButton"))return;
 // A separate pill immediately BELOW the measurement tools, never in their menu.
 const stack=document.createElement("div");stack.id="veMeasureStatsStack";
 measureWrap.parentNode.insertBefore(stack,measureWrap);
 stack.append(measureWrap);
 const trigger=document.createElement("button");trigger.id="vePolygonStatsButton";
 trigger.type="button";trigger.className="pill";
 trigger.textContent="▦ Статистика";
 trigger.title="Статистика на пресичанията по начертания полигон · CSV / Excel";
 trigger.setAttribute("aria-haspopup","dialog");
 stack.append(trigger);
 const overlay=document.createElement("div");overlay.id="veStatsOverlay";overlay.hidden=true;
 overlay.innerHTML='<section id="veStatsDialog" role="dialog" aria-modal="true" aria-labelledby="veStatsHeading">'+
  '<header><strong id="veStatsHeading">Статистика по полигон</strong><button id="veStatsClose" type="button" aria-label="Затвори">✕</button></header>'+
  '<p>Избери слоевете, които искаш да пресечеш с очертания полигон.</p>'+
  '<div id="veStatsSources"></div>'+
  '<div class="ve-stats-actions"><button id="veStatsGenerate" type="button">Генерирай статистика</button>'+
  '<button id="veStatsCSV" type="button" disabled>Експорт CSV</button>'+
  '<button id="veStatsXLSX" type="button" disabled>Експорт Excel</button></div>'+
  '<div id="veStatsStatus" role="status" aria-live="polite"></div>'+
  '<div id="veStatsResults"></div>'+
  '<p class="ve-stats-note">Площите са изчислени по географски координати и са ориентировъчни за ГИС анализ, не кадастрално измерване. Границите на Натура 2000 и защитените територии са опростени в използвания източник. Процентите може да надвишават 100% при припокриващи се обекти. Площите от различни слоеве не трябва да се сумират. За физическите блокове се използват пълни оригинални геометрии, автоматично зареждани по територии от GitHub, без локален файл. За WMS растери пълен пространствен анализ не се извършва.</p></section>';
 document.body.append(overlay);
 const $=id=>document.getElementById(id);
 const status=$("veStatsStatus"),sources=$("veStatsSources"),results=$("veStatsResults");
 let candidates=[],report=null,busy=false;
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
 function discover(){
   const m=mapRef(),out=[];
   const add=source=>out.push({available:true,...source});
   const unsupported=(name,reason)=>out.push({id:"unsupported-"+out.length,name,available:false,reason});
   const birds=$("veNatBirdsToggle")?.checked??Boolean(window.wxNatOn);
   const habitats=$("veNatHabitatsToggle")?.checked??Boolean(window.wxNatOn);
   add({
     id:"natura",name:"Натура 2000",fetchData:fromJson(window.wxNatUrl||"natura.json"),
     selected:birds||habitats,naturaScope:birds===habitats?"all":birds?"birds":"habitats",
     approximate:true,method:"GeoJSON · опростени граници",
     defaultAttribute:"Зона",attributes:["c","b","t","n"],
     attributeLabels:{c:"Код на зона",b:"Име на зона",t:"Тип (A/B/C)",n:"Име на латиница"},
     group:p=>{
       const name=p.b||p.n;
       return name&&p.c?name+" ("+p.c+")":name||p.c||"Неуточнена зона";
     }
   });
   add({
     id:"mosv",name:"Приоритетни зони за вятърна енергия",fetchData:fromJson("mosv-priority.geojson"),
     selected:Boolean($("mosvPanel")?.querySelector('input[type="checkbox"]')?.checked),
     group:p=>String(p.Text||p.name||"Приоритетна зона"),attribute:"Text",attributes:["Text","name"],
     attributeLabels:{Text:"Име на зона"}
   });
   add({
     id:"protected",name:"Защитени територии",fetchData:fromJson(window.wxZztUrl||"protected.json"),
     selected:Boolean(window.wxZztOn),approximate:true,method:"GeoJSON · опростени граници",
     group:p=>String(p.t||p.cat||p.type||"Защитена територия"),
     attribute:"t",attributes:["t","cat","type","n","i"]
   });
   add({
     id:"soil",name:"Почвена карта",fetchData:fromJson("soil.geojson"),
     selected:Boolean($("soilPanel")?.querySelector('input[type="checkbox"]')?.checked),
     group:p=>String(p.FAOSMU||p.soilGroup||p.BG_LEGENDE||"Без код"),
     attribute:"FAOSMU",attributes:["FAOSMU","soilGroup","BG_LEGENDE","TEXTURE"]
   });
   for(const cfg of (window.veJicaStatsSources?.()||[])){
     const prefix="ve-jica-"+cfg.id;
     if(["-fill","-line","-circle"].some(s=>active(m,prefix+s))){
       add({
         id:prefix,name:cfg.name,fetchData:cfg.fetchData,
         group:p=>String(p.type||p.KIND||p.CLASS||cfg.name),
         attributes:cfg.attributes?.length?cfg.attributes:["type","KIND","CLASS","NAME","CODE"]
       });
     }
   }
   if($("vePhysicalEnabled")?.checked){
     const physical=window.vePhysicalStatsSource?.();
     if(physical)out.push(physical);
     else unsupported("МЗХ · Физически блокове","Оригиналните геометрии все още не са достъпни за статистика.");
   }
   if($("veGridPanelToggle")?.checked)
     unsupported("ЕП и ЕР мрежа","Данните се зареждат по текущ изглед; пълната геометрия не е достъпна за този анализ.");
   const topo=[...document.querySelectorAll('input[data-topo]:checked')];
   if(topo.length)unsupported("Топографски WMS","Растерните изображения не съдържат векторни геометрии за пресичане.");
   return out;
 }
 async function show(){
   const p=coords();
   if(!p){status.textContent="Избери „Площ“ и очертай поне 3 точки.";return;}
   report=null;results.replaceChildren();$("veStatsCSV").disabled=$("veStatsXLSX").disabled=true;
   // Only verified original geometry is used; never approximate via visual PMTiles.
   if($("vePhysicalEnabled")?.checked&&window.vePhysicalStatsReady)
     await window.vePhysicalStatsReady();
   candidates=discover();sources.replaceChildren();
   candidates.forEach(c=>{
     const label=document.createElement("label");label.className="ve-stats-source";
     const checkbox=document.createElement("input");checkbox.type="checkbox";
     checkbox.value=c.id;checkbox.checked=c.available&&c.selected!==false;checkbox.disabled=!c.available;
     const span=document.createElement("span");span.textContent=c.name+(c.approximate?" — приблизително":c.available?"":" — няма достъпен източник");
     label.append(checkbox,span);
     const row=document.createElement("div");row.className="ve-stats-source-row";row.append(label);
     if(c.naturaScope){
       row.classList.add("ve-stats-source-row-natura");
       const scope=document.createElement("select");scope.className="ve-stats-attribute";
       scope.id="veStatsNaturaScope";scope.setAttribute("aria-label","Типове зони от Натура 2000");
       for(const [key,option] of Object.entries(NATURA_SCOPES))
         scope.add(new Option(option.label,key));
       scope.value=c.naturaScope;
       scope.addEventListener("change",()=>{c.naturaScope=scope.value;});
       row.append(scope);
     }
     if(c.available&&c.attributes?.length){
       const attr=document.createElement("select");attr.className="ve-stats-attribute";
       attr.setAttribute("aria-label","Групиране по атрибут за "+c.name);
       const automatic=document.createElement("option");automatic.value="";
       automatic.textContent=c.defaultAttribute?"Зона (име и код)":"Категория (авто)";attr.append(automatic);
       for(const key of c.attributes){
         attr.add(new Option(c.attributeLabels?.[key]||key,key));
       }
       attr.value=c.attribute||"";
       c.attribute=attr.value;
       attr.addEventListener("change",()=>{c.attribute=attr.value;});
       row.append(attr);
     }
     sources.append(row);
     if(!c.available){const note=document.createElement("small");note.textContent=c.reason;sources.append(note);}
   });
   status.textContent="Полигон: "+p.length+" върха. Избери слоевете и генерирай анализа.";
   overlay.hidden=false;
 }
 trigger.addEventListener("click",e=>{
   e.stopPropagation();
   const menu=document.getElementById("veMeasureMenu");
   if(menu)menu.hidden=true;
   const rulerButton=document.getElementById("rulerbtn");
   if(rulerButton)rulerButton.setAttribute("aria-expanded","false");
   show();
 });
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
 function measureLine(g,poly,t){
   let total=0;
   const lines=g.type==="LineString"?[g.coordinates]:g.type==="MultiLineString"?g.coordinates:[];
   const borders=t.polygonToLine(poly);
   for(const coords of lines)for(let i=1;i<coords.length;i++){
     const a=coords[i-1],b=coords[i];
     if(a[0]===b[0]&&a[1]===b[1])continue;
     let hits=[];
     try{hits=t.lineIntersect(t.lineString([a,b]),borders).features.map(f=>f.geometry.coordinates);}catch(_){}
     const fractions=[0,1];
     for(const pt of hits){
       const dx=b[0]-a[0],dy=b[1]-a[1];
       const v=Math.abs(dx)>=Math.abs(dy)?(pt[0]-a[0])/(dx||1):(pt[1]-a[1])/(dy||1);
       if(v>0&&v<1)fractions.push(v);
     }
     fractions.sort((x,y)=>x-y);
     const unique=fractions.filter((v,j)=>j===0||Math.abs(v-fractions[j-1])>1e-9);
     const interpolate=v=>[a[0]+(b[0]-a[0])*v,a[1]+(b[1]-a[1])*v];
     for(let j=1;j<unique.length;j++){
       const l=unique[j-1],r=unique[j],mid=interpolate((l+r)/2);
       if(t.booleanPointInPolygon(t.point(mid),poly))
         total+=t.distance(t.point(interpolate(l)),t.point(interpolate(r)),{units:"kilometers"})*1000;
     }
   }
   return total;
 }
 function intersect(f,poly,t){
   const geom=f.geometry;if(!geom)return null;
   if(geom.type==="Point")return t.booleanPointInPolygon(f,poly)?{points:1,area:0,length:0}:null;
   if(geom.type==="MultiPoint"){
     const count=geom.coordinates.filter(c=>t.booleanPointInPolygon(t.point(c),poly)).length;
     return count?{points:count,area:0,length:0}:null;
   }
   if(geom.type==="LineString"||geom.type==="MultiLineString"){
     const length=measureLine(geom,poly,t);
     return length>0.001?{points:0,area:0,length}:null;
   }
   if(geom.type==="Polygon"||geom.type==="MultiPolygon"){
     const result=t.intersect(poly,f);
     const area=result?t.area(result):0;
     return area>0.001?{points:0,area,length:0}:null;
   }
   return null;
 }
 function identify(f,index){
   const p=f.properties||{};
   for(const k of ["c","i","ID","id","OBJECTID","FID","fid","BLOCK_ID","ident","IDENT","code"]){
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
 async function analyze(selected,polygon,t){
   const pts=polygon.geometry.coordinates[0],limits=bbox(polygon.geometry),totalArea=t.area(polygon);
   const summary=[],details=[],warnings=[];let completedSources=0;
   for(let pos=0;pos<selected.length;pos++){
     const src=selected[pos];status.textContent="Зареждане и пресичане: "+src.name+" ("+(pos+1)+"/"+selected.length+")…";
     const aggregates=new Map(),localDetails=[];let failures=0;
     const attribute=src.attribute||src.defaultAttribute||"Категория";
     const method=src.method||(src.approximate?"Приблизително":"GeoJSON");
     const naturaTypes=NATURA_SCOPES[src.naturaScope]?.types;
     const accept=(p,hit,featureId,featureLabel)=>{
       const category=src.attribute&&p[src.attribute]!=null&&String(p[src.attribute]).trim()?
         String(p[src.attribute]):String(src.group?.(p)||"Неуточнена");
       if(!aggregates.has(category))
         aggregates.set(category,{layer:src.name,attribute,
           category,count:0,area_m2:0,length_m:0,points:0,method});
       const row=aggregates.get(category);
       row.count++;row.area_m2+=hit.area;row.length_m+=hit.length;row.points+=hit.points;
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
           message=>{status.textContent=message;});
         if(diagnostic?.warning)warnings.push(diagnostic.warning);
       }catch(e){warnings.push(src.name+": "+e.message);continue;}
     }else{
       let geo;
       try{geo=await src.fetchData();}catch(e){warnings.push(src.name+": "+e.message);continue;}
       if(geo?.type!=="FeatureCollection"||!Array.isArray(geo.features)){
         warnings.push(src.name+": невалиден GeoJSON.");continue;
       }
       for(let i=0;i<geo.features.length;i++){
         const f=geo.features[i],g=f?.geometry;
         if(i%500===0)await tick();
         if(!g||(naturaTypes&&!naturaTypes.includes(f.properties?.t)))continue;
         if(!overlaps(limits,bbox(g)))continue;
         let hit;
         try{hit=intersect(f,polygon,t);}catch(e){failures++;continue;}
         if(!hit)continue;
         accept(f.properties||{},hit,identify(f,i),featureName(f));
       }
     }
     completedSources++;details.push(...localDetails);
     summary.push(...aggregates.values());
     if(failures)warnings.push(src.name+": "+failures+" геометрии не можаха да се обработят.");
     if(!aggregates.size)summary.push({layer:src.name,attribute,
       category:"Няма пресичане",count:0,area_m2:0,length_m:0,points:0,method});
   }
   if(!completedSources)throw Error("Няма успешно обработен слой: "+warnings.join(" | "));
   return {summary,details,warnings,polygon_m2:totalArea,vertices:pts.length-1,generated:new Date().toISOString()};
 }
 const fmt=x=>Number(x).toLocaleString("bg-BG",{maximumFractionDigits:2});
 function present(r){
   results.replaceChildren();
   const heading=document.createElement("p");heading.textContent="Площ на полигона: "+fmt(r.polygon_m2)+" m² · "+r.summary.length+" реда обобщение · "+r.details.length+" пресечени обекта.";
   results.append(heading);
   const table=document.createElement("table"),thead=document.createElement("thead"),tr=document.createElement("tr");
   for(const label of ["Слой","Атрибут","Стойност","Пресичания","Площ (дка)","Дял (%)","Дължина (м)","Точки","Метод"]){
     const th=document.createElement("th");th.textContent=label;tr.append(th);
   }thead.append(tr);table.append(thead);
   const body=document.createElement("tbody");
   for(const row of r.summary.slice(0,200)){
     const tr=document.createElement("tr");
     for(const value of [row.layer,row.attribute,row.category,row.count,fmt(row.area_m2/1000),fmt(row.area_m2/r.polygon_m2*100),fmt(row.length_m),row.points,row.method]){
       const td=document.createElement("td");td.textContent=String(value);tr.append(td);
     }body.append(tr);
   }table.append(body);results.append(table);
   if(r.summary.length>200){const p=document.createElement("p");p.textContent="Показани са първите 200 реда. Експортът съдържа всички.";results.append(p);}
   if(r.warnings.length){const p=document.createElement("p");p.textContent="Ограничения: "+r.warnings.join(" | ");results.append(p);}
 }
 $("veStatsGenerate").onclick=async()=>{
   if(busy)return;
   const p=coords();if(!p){status.textContent="Нужен е полигон с поне 3 точки в режим „Площ“.";return;}
   const checked=new Set([...sources.querySelectorAll('input:checked')].map(x=>x.value));
   const chosen=candidates.filter(c=>c.available&&checked.has(c.id)).map(c=>({...c}));
   if(!chosen.length){status.textContent="Избери поне един слой за анализ.";return;}
   busy=true;report=null;$("veStatsGenerate").disabled=true;
   $("veStatsCSV").disabled=$("veStatsXLSX").disabled=true;results.replaceChildren();
   try{
     const t=await turfLib();
     const polygon=t.polygon([[...p,p[0]]]);
     report=await analyze(chosen,polygon,t);
     present(report);
     status.textContent="Готово: "+report.details.length+" пресичания. Отчетът е за състоянието при генерирането.";
     $("veStatsCSV").disabled=$("veStatsXLSX").disabled=false;
   }catch(e){status.textContent="Анализът не успя: "+e.message;console.error(e);}
   finally{busy=false;$("veStatsGenerate").disabled=false;}
 };
 function csvValue(v){
   if(typeof v==="number")return Number.isFinite(v)?String(v):"";
   let s=String(v??"");if(/^[=+@-]/.test(s))s="'"+s;
   return '"'+s.replace(/"/g,'""')+'"';
 }
 function download(data,type,ext){
   const a=document.createElement("a");const blob=new Blob([data],{type});
   const url=URL.createObjectURL(blob);a.href=url;
   a.download="Via_Eolica_polygon_statistics_"+new Date().toISOString().slice(0,10)+"."+ext;
   document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
 }
 function summaryRows(r){return r.summary.map(x=>({
   layer:x.layer,attribute:x.attribute,attribute_value:x.category,intersections_or_fragments:x.count,
   method:x.method,
   area_m2:x.area_m2,area_dka:x.area_m2/1000,area_ha:x.area_m2/10000,
   percent_of_polygon_area:x.area_m2/r.polygon_m2*100,
   length_m:x.length_m,points_inside:x.points,
   polygon_m2:r.polygon_m2,generated_utc:r.generated
 }));}
 $("veStatsCSV").onclick=()=>{
   if(!report)return;
   const rows=summaryRows(report),keys=Object.keys(rows[0]||{layer:"",category:"",intersected_features:0,area_m2:0,area_dka:0,area_ha:0,length_m:0,points_inside:0,polygon_m2:0,generated_utc:""});
   const lines=[keys.map(csvValue).join(";"),...rows.map(row=>keys.map(k=>csvValue(row[k])).join(";"))];
   download("\uFEFF"+lines.join("\r\n"),"text/csv;charset=utf-8","csv");
 };
 $("veStatsXLSX").onclick=async()=>{
   if(!report)return;
   $("veStatsXLSX").disabled=true;
   try{
     const X=await excelLib(),book=X.utils.book_new();
     X.utils.book_append_sheet(book,X.utils.json_to_sheet(summaryRows(report)),"Обобщение");
     X.utils.book_append_sheet(book,X.utils.json_to_sheet(report.details),"Пресичания");
     X.utils.book_append_sheet(book,X.utils.aoa_to_sheet([
       ["Поле","Стойност"],["Площ на полигона (m²)",report.polygon_m2],
       ["Върхове",report.vertices],["Дата UTC",report.generated],
       ["Метод","Пълна геометрия FlatGeobuf (при физически блокове), или налична GeoJSON; сферични площи и геодезични дължини"],
       ["Ограничения",report.warnings.join(" | ")],
       ["Забележка","Натура 2000 и защитените територии могат да са опростени. Припокриванията могат да надвишат 100%. Физическите блокове използват оригинални геометрии, разделени по територии и автоматично зареждани от GitHub. WMS не се изчисляват."]
     ]),"Методика");
     X.writeFile(book,"Via_Eolica_polygon_statistics_"+new Date().toISOString().slice(0,10)+".xlsx");
   }catch(e){status.textContent="Експортът към Excel не успя: "+e.message;}
   finally{$("veStatsXLSX").disabled=false;}
 };
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
