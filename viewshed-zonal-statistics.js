/* Via Eolica – Viewshed intersections by administrative scope. GPL-3.0-or-later. */
(function(root){
"use strict";
const tr=(bg,en)=>document.documentElement.lang?.toLowerCase().startsWith("en")?en:bg;
const fmt=n=>n==null?"—":Number(n).toLocaleString(tr("bg-BG","en-GB"),{maximumFractionDigits:2});
const node=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;};
const nameSource=id=>id==="physical"?tr("Физически блокове (2025)","Physical blocks (2025)"):tr("Кадастър · СИ район","Cadastre · Northeast region");
const levelName=level=>({land:tr("Землище","Cadastral area"),municipality:tr("Община","Municipality"),province:tr("Област","Province")})[level];
const labelMethod=id=>id==="physical"?tr("Дял от геометричната площ на всички ФБ в обхвата","Share of the geometric area of all physical blocks in the scope"):tr("Дял от записаните площи (AREA), пропорционално на геометричното пресичане","Share of recorded parcel areas (AREA), prorated by geometric intersection");
const method=id=>tr(
 "Пресичане на оригинални полигони с изчислените клетки на видимостта. Видима = поне една потвърдено видима ВГ; несигурна = нито една потвърдена видима, но има неизвестни линии на видимост. Анализът е теоретичен, по центровете и размерите на клетките. "+(id==="physical"?"ЕКАТТЕ от PHBIDENT; процент от сумата на целите ФБ в административната единица, пропорционално на геометричното пресичане.":"ЕКАТТЕ на имота; процент от сумата на записаните площи AREA на всички налични имоти, пропорционално на пресечената част. Кадастърът е само за 4-те области на СИ район.")+" Това не е процент от геометричната площ на административната територия.",
 "Original polygons intersected with computed visibility cells. Visible = at least one confirmed visible turbine; uncertain = none confirmed visible but some sight lines unknown. Theoretical analysis at cell centres and cell resolution. "+(id==="physical"?"EKATTE from PHBIDENT; percentage of the total area of whole blocks in the administrative unit, prorated by geometric overlap.":"Parcel EKATTE; percentage of the recorded AREA of all available parcels, prorated by geometric overlap. Cadastre covers only the four Northeast region provinces.")+" This is not a percentage of the geometric administrative boundary area.");
function mount(host,onChange){
 const source=node("select"),level=node("select"),theme=node("select"),themeWrap=node("div"),state=node("small"),note=node("small");
 source.id="veStatsViewshedSource";level.id="veStatsViewshedLevel";theme.id="veStatsViewshedTheme";
 const field=(control,id)=>{const label=node("label");label.htmlFor=control.id;label.append(node("span"));label.firstChild.id=id;return label;};
 const sl=field(source,"veStatsVSLayerLabel"),ll=field(level,"veStatsVSLevelLabel"),tl=field(theme,"veStatsVSThemeLabel");
 themeWrap.append(tl,theme);themeWrap.style.display="grid";themeWrap.style.gap="4px";
 const stop=node("button");stop.id="veStatsViewshedCancel";stop.type="button";stop.hidden=true;
 const progress=node("progress");progress.id="veStatsViewshedProgress";progress.hidden=true;progress.max=1;progress.value=0;progress.style.width="100%";
 host.append(sl,source,ll,level,themeWrap,state,note,progress,stop);
 host.style.cssText="gap:6px;min-width:0";
 const options=(select,items,defaultValue)=>{const old=select.value||defaultValue;select.replaceChildren(...items.map(([v,label])=>new Option(label,v)));if(items.some(x=>x[0]===old))select.value=old;};
 let controller=null,cachedResult=null,cache=new Map();
 function refresh(){
  sl.firstChild.textContent=tr("Слой за пресичане","Intersection layer");ll.firstChild.textContent=tr("Обобщи по","Group by");tl.firstChild.textContent=tr("Класификация на кадастъра","Cadastral classification");
  options(source,[["physical",nameSource("physical")],["cadastre",nameSource("cadastre")]],"physical");
  options(level,[["land",levelName("land")],["municipality",levelName("municipality")],["province",levelName("province")]],"land");
  options(theme,[["purpose",tr("Предназначение (НТП)","Land use (NTP)")],["territory",tr("Вид територия","Territory type")],["ownership",tr("Вид собственост","Ownership type")]],"purpose");
  themeWrap.hidden=source.value!=="cadastre";themeWrap.style.display=themeWrap.hidden?"none":"grid";
  const d=root.veViewshedZonalResult?.();state.textContent=d?tr("Изчислен анализ: ","Calculated viewshed: ")+d.metadata.park+" · "+d.metadata.radius+" km · "+d.extent.cell+" m":tr("Първо изчисли анализ на видимостта.","Calculate a viewshed first.");
  note.textContent=labelMethod(source.value)+". "+tr("Всички административни единици с пресечени клетки в избрания радиус; независимо от мащаба и видимите слоеве.","All administrative units intersecting calculated cells within the selected radius, regardless of map view or visible layers.");
  stop.textContent=tr("Прекъсни справката","Cancel report");
 }
 const change=()=>{refresh();onChange();};source.onchange=level.onchange=theme.onchange=change;
 stop.onclick=()=>controller?.abort();
 new MutationObserver(refresh).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
 refresh();
 return {refresh,ready:()=>!!root.veViewshedZonalResult?.()&&!!root.VeViewshedZonalCore,
  setBusy(value){for(const x of [source,level,theme])x.disabled=value;stop.hidden=progress.hidden=!value;if(value){progress.value=0;progress.max=1;}},
  async run(t,setStatus){
   const d=root.veViewshedZonalResult?.();if(!d)throw Error(tr("Първо изчисли видимостта.","Calculate a viewshed first."));
   const sourceId=source.value,grouping=level.value,classification=theme.value,provider=sourceId==="physical"?root.vePhysicalZonalSource:root.veCadastreZonalSource;
   if(!provider)throw Error(tr("Оригиналният слой още не е зареден; опитай отново.","Original source is not ready yet; retry."));
   controller=new AbortController();const signal=controller.signal;
   try{
    if(cachedResult!==d){cache.clear();cachedResult=d;}
    const cacheKey=sourceId+(sourceId==="cadastre"?":"+classification:"");
    let entry=cache.get(cacheKey);
    if(!entry){
     setStatus(tr("Зареждане на проверените обобщения…","Loading verified scope totals…"));
     const data=await provider(classification);
     const raster=root.VeViewshedZonalCore.raster(d,root.VeViewshedCore,t);
     const landReport=await root.VeViewshedZonalCore.calculate({raster,source:data,level:"land",t,signal,progress:p=>{
      if(p.phase==="loading"){progress.max=Math.max(1,p.total);progress.value=p.done;setStatus(tr("Зареждане и пресичане на оригинални файлове: ","Loading and intersecting original files: ")+p.done+"/"+p.total+" · "+fmt(p.total?p.done/p.total*100:100)+"%");}
      else setStatus(tr("Пресичане на оригинални обекти: ","Intersecting original features: ")+fmt(p.visited)+" · "+fmt(p.intersected)+tr(" в радиуса"," in radius"));
     }});
     entry={data,landReport};cache.set(cacheKey,entry);
    }
    const r=root.VeViewshedZonalCore.regroup(entry.landReport,entry.data,grouping);
    return {...r,mode:"viewshed-zonal",level:grouping,classification,metadata:{...d.metadata,cell:d.extent.cell},details:[],warnings:[],generated:new Date().toISOString()};
   }finally{controller=null;}
  }
 };
}
function place(r){return tr(r.name,r.en||r.name)+(r.ekatte?" ("+r.ekatte+")":"");}
// Keep exact number of visible turbines, not the coarser display palette bins.
function bandLabel(b){return b.uncertain?"≥ "+fmt(b.visible_turbines)+" "+tr("(несигурно)","(uncertain)"):fmt(b.visible_turbines);}
function bandColor(b,max){
 const C=root.VeViewshedCore;
 if(b.uncertain)return C?.UNKNOWN?"rgb("+C.UNKNOWN.join(",")+")":"#999";
 if(!b.visible_turbines)return "#b8bec4";
 const bins=C?.bins(max)||[];
 const color=bins.find(x=>b.visible_turbines>=x.min&&b.visible_turbines<=x.max)?.color;
 return color?"rgb("+color.join(",")+")":"#176b73";
}
function exportBands(report){
 const scopes=new Map(report.rows.map(r=>[r.key,r]));
 return report.bands.slice().sort((a,b)=>a.scope.localeCompare(b.scope)||a.visible_turbines-b.visible_turbines||Number(a.uncertain)-Number(b.uncertain)).map(b=>{
  const r=scopes.get(b.scope),m=report.metadata;
  return {source:report.source,scope_level:report.level,scope_code:r.key,scope_name:r.name,province:r.province,municipality:r.municipality,ekatte:r.ekatte,
   visible_turbines_confirmed:b.visible_turbines,count_is_exact:!b.uncertain,area_geometry_m2:b.area_m2,area_dka:b.area_m2/1000,area_ha:b.area_m2/10000,area_basis_m2:b.basis_m2,
   area_basis:report.basis,percent_of_scope_layer:r.total_area_m2>0?100*b.basis_m2/r.total_area_m2:null,percent_within_radius:r.radius_m2>0?100*b.area_m2/r.radius_m2:null,
   total_scope_layer_m2:r.total_area_m2,scope_radius_geometry_m2:r.radius_m2,wind_farms:m.park,radius_km:m.radius,actual_cell_m:m.cell,turbines_in_scenario:m.n,target:m.target,include_canopy:m.includeCanopy,generated_utc:report.generated};
 });
}
function downloadBands(report){
 const rows=exportBands(report),keys=Object.keys(rows[0]||{visible_turbines_confirmed:0,area_dka:0});
 function csv(v){if(typeof v==="number")return Number.isFinite(v)?String(v):"";let s=String(v??"");if(/^[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';}
 const raw=[keys.map(csv).join(";"),...rows.map(r=>keys.map(k=>csv(r[k])).join(";"))].join("\r\n");
 const url=URL.createObjectURL(new Blob(["\uFEFF"+raw],{type:"text/csv;charset=utf-8"}));
 const a=node("a");a.href=url;a.download="Via_Eolica_visible_turbine_count_"+new Date().toISOString().slice(0,10)+".csv";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function renderBands(host,report){
 const section=node("section");section.id="veStatsViewshedCountSection";section.style.cssText="display:grid;gap:8px;min-width:0;margin:8px 0";
 section.append(node("h3",tr("Площ по брой видими ВГ","Area by number of visible turbines")),
  node("small",tr("Всяка площ се отчита еднократно според броя видими ВГ в изчислителната клетка. ≥ означава потвърден минимум, когато има неизвестни линии на видимост. Извън радиуса не се класифицира като нула.","Each area is counted once by the visible turbine count in the calculation cell. ≥ denotes a confirmed minimum where some sight lines are unknown. Outside the radius is not classified as zero.")));
 const label=node("label",tr("Административна единица","Administrative unit")),select=node("select");select.id="veStatsViewshedCountScope";select.setAttribute("aria-label",label.textContent);label.htmlFor=select.id;
 select.append(new Option(tr("Всички обхванати единици","All covered units"),""));
 for(const r of report.rows){const opt=new Option(place(r),r.key);opt.dataset.vePlace="";opt.dataset.vePlaceEn=r.en?r.en+(r.ekatte?" ("+r.ekatte+")":""):"";select.append(opt);}
 const actions=node("div");actions.style.cssText="display:flex;flex-wrap:wrap;gap:6px;align-items:center";
 const csv=node("button",tr("CSV по брой ВГ","CSV by turbine count"));csv.type="button";csv.id="veStatsViewshedBandsCSV";csv.onclick=()=>downloadBands(report);actions.append(label,select,csv);section.append(actions);
 const scroll=node("div");scroll.style.cssText="overflow:auto;max-height:420px;min-width:0";
 const table=node("table"),thead=node("thead"),trh=node("tr"),body=node("tbody");table.id="veStatsViewshedCountTable";
 for(const title of [tr("Видими ВГ","Visible turbines"),tr("Площ (дка)","Area (daa)"),tr("Дял от слоя (%)","Share of layer (%)"),tr("Дял в радиуса (%)","Share in radius (%)")])trh.append(node("th",title));
 thead.append(trh);table.append(thead,body);scroll.append(table);section.append(scroll);host.append(section);
 function paint(){
  const key=select.value,scopes=key?report.rows.filter(x=>x.key===key):report.rows;
  const radius=scopes.reduce((a,r)=>a+r.radius_m2,0),total=scopes.reduce((a,r)=>a+r.total_area_m2,0),group=new Map();
  for(const band of report.bands){if(key&&band.scope!==key)continue;const code=band.visible_turbines+":"+Number(band.uncertain);let r=group.get(code);if(!r){r={...band,area_m2:0,basis_m2:0};group.set(code,r);}r.area_m2+=band.area_m2;r.basis_m2+=band.basis_m2;}
  const values=[...group.values()].sort((a,b)=>a.visible_turbines-b.visible_turbines||Number(a.uncertain)-Number(b.uncertain));body.replaceChildren();
  for(const b of values){
   const row=node("tr"),cell=node("td"),sw=node("span");
   sw.style.cssText="display:inline-block;width:10px;height:10px;border:1px solid #999;margin-right:5px;border-radius:2px;background:"+bandColor(b,report.metadata.n);
   cell.append(sw,document.createTextNode(bandLabel(b)));row.append(cell);
   const area=node("td",fmt(b.area_m2/1000));
   const bar=node("div");bar.style.cssText="height:4px;margin-top:3px;background:"+bandColor(b,report.metadata.n)+";width:"+(radius>0?100*b.area_m2/radius:0)+"%;min-width:0;border-radius:2px";
   area.append(bar);row.append(area,node("td",fmt(total>0?100*b.basis_m2/total:null)),node("td",fmt(radius>0?100*b.area_m2/radius:null)));
   body.append(row);
  }
  const totalRow=node("tr");for(const v of [tr("Общо в радиуса","Total in radius"),fmt(radius/1000),fmt(total>0?100*values.reduce((a,b)=>a+b.basis_m2,0)/total:null),fmt(radius>0?100:null)])totalRow.append(node("td",v));totalRow.style.fontWeight="bold";body.append(totalRow);
 }
 select.onchange=paint;paint();
 return key=>{select.value=key;paint();section.scrollIntoView({block:"nearest",behavior:"smooth"});};
}
function render(host,report){
 const isCad=report.source==="cadastre",meta=report.metadata;
 const head=node("p",nameSource(report.source)+" · "+levelName(report.level)+" · "+meta.park+" · "+meta.radius+" km · "+meta.cell+" m");
 host.append(head,node("p",method(report.source)));
 if(!report.rows.length){host.append(node("p",tr("Няма обекти от наличния слой, пресичащи изчисления радиус. Това не доказва липса на видимост извън покритието на слоя.","No features in the available layer intersect the calculated radius. This does not establish absence of visibility outside the layer's coverage.")));return;}
 const summary=node("div");summary.style.cssText="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:7px";
 const totals=report.rows.reduce((a,r)=>({visible:a.visible+r.visible_m2,radius:a.radius+r.radius_m2,count:a.count+r.visible_count,unknown:a.unknown+r.unknown_m2}),{visible:0,radius:0,count:0,unknown:0});
 for(const [label,value] of [[tr("Видима площ","Visible area"),fmt(totals.visible/1000)+" "+tr("дка","daa")],[isCad?tr("Видими имоти","Visible parcels"):tr("Видими ФБ","Visible blocks"),fmt(totals.count)],[tr("Площ в радиуса","Area in radius"),fmt(totals.radius/1000)+" "+tr("дка","daa")],[tr("Несигурна площ","Uncertain area"),fmt(totals.unknown/1000)+" "+tr("дка","daa")]]){
  const b=node("div");b.style.cssText="border:1px solid var(--border,#bbb);border-radius:8px;padding:8px";b.append(node("small",label),node("strong",value));b.lastChild.style.display="block";summary.append(b);
 }
 host.append(summary);
 const showCountScope=renderBands(host,report);
 const table=node("table"),thead=node("thead"),trh=node("tr"),body=node("tbody"),dka=tr("дка","daa");
 const labels=[levelName(report.level),tr("Обща площ на слоя","Total layer area")+" ("+dka+")",tr("Площ в радиуса","Area in radius")+" ("+dka+")",tr("Видима площ","Visible area")+" ("+dka+")",tr("Дял от слоя (%)","Share of layer (%)"),tr("Дял в радиуса (%)","Share in radius (%)"),tr("Макс. потвърдени ВГ","Max confirmed turbines"),tr("Без видимост","Not visible")+" ("+dka+")",tr("Несигурна площ","Uncertain area")+" ("+dka+")",isCad?tr("Видими / всички имоти","Visible / all parcels"):tr("Видими / всички ФБ","Visible / all blocks")];
 if(report.level==="land")labels.splice(1,0,tr("Община / област","Municipality / province"));
 for(const label of labels){const th=node("th",label);trh.append(th);}thead.append(trh);table.append(thead,body);host.append(table);
 const filter=node("input");filter.type="search";filter.placeholder=tr("Търси административна единица","Search administrative unit");filter.setAttribute("aria-label",filter.placeholder);host.insertBefore(filter,table);
 const count=node("small");host.insertBefore(count,table);
 function rows(){
  const q=filter.value.trim().toLocaleLowerCase(),matching=report.rows.filter(r=>[r.name,r.en,r.ekatte,r.municipality,r.province].join(" ").toLocaleLowerCase().includes(q));
  body.replaceChildren();count.textContent=tr("Показани: ","Shown: ")+Math.min(matching.length,200)+"/"+matching.length+tr(" · Експортът съдържа всички."," · Export includes all rows.");
  for(const r of matching.slice(0,200)){
   const trr=node("tr"),values=[place(r),fmt(r.total_area_m2/1000),fmt(r.radius_m2/1000),fmt(r.visible_m2/1000),fmt(r.visible_percent),fmt(r.visible_in_radius_percent),fmt(r.max_visible_turbines),fmt(r.screened_m2/1000),fmt(r.unknown_m2/1000),fmt(r.visible_count)+" / "+fmt(r.total_count)];
   if(report.level==="land")values.splice(1,0,r.municipality+" / "+r.province);
   for(const [i,v] of values.entries()){const td=node("td");if(i===0){const b=node("button",v);b.type="button";b.style.cssText="text-align:left;background:none;border:0;color:inherit;text-decoration:underline;cursor:pointer;padding:0";b.onclick=()=>showCountScope(r.key);td.append(b);}else td.textContent=v;trr.append(td);}body.append(trr);
  }
 }
 filter.oninput=rows;rows();
 if(isCad&&report.rows.some(r=>r.missing_area))host.append(node("small",tr("Имотите без положителна записана площ участват в броя и геометричното пресичане, но не и в процента по AREA.","Parcels without positive recorded area contribute to counts and geometric intersections, but not AREA percentages.")));
 const chartHost=node("div"),select=node("select"),label=node("label",tr("Диаграма на видимата площ по класове","Visible area chart by class"));
 select.setAttribute("aria-label",label.textContent);select.add(new Option(tr("Всички показани административни единици","All reported administrative units"),""));
 for(const r of report.rows)select.add(new Option(place(r),r.key));
 label.append(select);host.append(label,chartHost);
 function chart(){
  chartHost.replaceChildren();
  const sums=new Map();
  for(const c of report.classes){if(select.value&&c.scope!==select.value)continue;let row=sums.get(c.category);if(!row){row={layer:nameSource(report.source),attribute:tr("Видима площ по класове","Visible area by class"),category:c.category,count:0,area_m2:0,chartColor:c.color};sums.set(c.category,row);}row.count+=c.count;row.area_m2+=c.visible_m2;}
  if(!sums.size){chartHost.append(node("small",tr("Няма потвърдена видима площ.","No confirmed visible area.")));return;}
  root.VeStatisticsCharts?.render(chartHost,{summary:[...sums.values()]});
 }
 select.onchange=chart;chart();
}
function exportRows(report){
 const m=report.metadata;
 return report.rows.map(r=>({source:report.source,scope_level:report.level,scope_code:r.key,scope_name:r.name,province:r.province,municipality:r.municipality,ekatte:r.ekatte,
  land_count:r.land_count,total_features:r.total_count,total_scope_layer_area_m2:r.total_area_m2,area_basis:report.basis,features_without_recorded_area:r.missing_area,
  features_in_radius:r.in_radius_count,visible_features:r.visible_count,features_with_uncertain_area:r.unknown_count,visible_features_percent:r.total_count?100*r.visible_count/r.total_count:null,
  max_confirmed_visible_turbines:r.max_visible_turbines,mean_confirmed_visible_turbines:r.mean_confirmed_turbines,area_with_uncertain_turbine_count_m2:r.uncertain_count_m2,
  radius_geometry_m2:r.radius_m2,visible_geometry_m2:r.visible_m2,visible_geometry_dka:r.visible_m2/1000,visible_geometry_ha:r.visible_m2/10000,screened_geometry_m2:r.screened_m2,uncertain_geometry_m2:r.unknown_m2,
  radius_basis_m2:r.radius_basis_m2,visible_basis_m2:r.visible_basis_m2,uncertain_basis_m2:r.unknown_basis_m2,visible_percent_of_scope_layer:r.visible_percent,percent_of_scope_layer_in_radius:r.radius_percent,visible_percent_within_radius:r.visible_in_radius_percent,uncertain_percent_of_scope_layer:r.unknown_percent,
  wind_farms:m.park,radius_km:m.radius,actual_cell_m:m.cell,turbines:m.n,observer_height_m:m.eyeHeight,target:m.target,include_canopy:m.includeCanopy,source_revision:report.revision,generated_utc:report.generated}));
}
root.VeViewshedZonalUI={mount,render,exportRows,exportBands,method};
})(window);
