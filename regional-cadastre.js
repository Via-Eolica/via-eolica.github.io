/* Via Eolica: national cadastral thematic layers.
 * Source geometry is owner-provided KAIS; display reads the verified, immutable compressed GeoJSONL shards already hosted by Via Eolica.
 * No sharing of private original ZIPs, or address/owner name attributes.
 */
(function(root){
"use strict";
const SOURCE="ve-ne-cadastre", OVERVIEW=SOURCE+"-overview", FAR=SOURCE+"-far", MIN_ZOOM=0, OVERVIEW_ZOOM=9, DETAIL_ZOOM=12, MAX_FEATURES=125000;
// Preserve the existing layer IDs and shared-view keys for older saved links.
const NE_PROVINCES={"Варна":158,"Добрич":215,"Шумен":149,"Търговище":190};
const NATIONAL_PROVINCES={"Благоевград":266,"Ловеч":110,"Добрич":215,"Сливен":110,"Кърджали":453,"Варна":158,"Габрово":326,"Бургас":248,"Пазарджик":116,"Видин":140,"Смолян":185,"Търговище":190,"София":261,"Велико Търново":322,"Силистра":118,"Стара Загора":205,"Хасково":260,"Шумен":149,"Ямбол":109,"София (столица)":38,"Враца":123,"Пловдив":212,"Перник":170,"Плевен":123,"Монтана":129,"Кюстендил":182,"Русе":83,"Разград":103};
const NATIONAL_REVISION="296efca23147b49bfce72134bed9dbff382ee2f6";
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
/* App. 3 to Art. 14(4), Ordinance RD-02-20-5 (AGKK official classifier).
 * Families/anchor colors are a deliberate visualization crosswalk to the physical blocks USAGEBUL legend.
 * Each NTP code retains its actual cadastral value/label. */
const NTP_FAMILIES=[
 ["agriculture","Земеделски земи"],["nature","Гори и природни територии"],["water","Води и водни съоръжения"],["settlements","Селища и инфраструктура"],["other","Други и нарушени терени"]
];
const NTP_GROUPS=[
 [1,"Жилищни нужди",1000,1050,"settlements","#CA7772"],
 [2,"Обществени сгради и комплекси",1100,1210,"settlements","#B77888"],
 [3,"Озеленени площи",1300,1370,"settlements","#86B986"],
 [4,"Спортни обекти",1400,1500,"settlements","#7EBB83"],
 [5,"Курортно-рекреационни обекти",1600,1690,"settlements","#D9AC8D"],
 [6,"Производствени и складови обекти",1700,1930,"settlements","#B68D84"],
 [7,"Културно-историческо наследство",2000,2040,"settlements","#95735A"],
 [8,"Движение и транспортни обекти",2100,2310,"settlements","#7D8695"],
 [9,"Съоръжения на проводи",2400,2472,"settlements","#9F7FA9"],
 [10,"Ниви",2500,2580,"agriculture","#E5C65B"],
 [11,"Трайни насаждения",2600,2660,"agriculture","#D4B77F"],
 [12,"Ливади",2700,2730,"agriculture","#B6D87D"],
 [13,"Пасища и мери",2800,2840,"agriculture","#9CC56F"],
 [14,"Дървопроизводителни гори",2900,2950,"nature","#32784D"],
 [15,"Недървопроизводителни горски площи",3000,3060,"nature","#8BB56D"],
 [16,"Водни течения, площи и съоръжения",3100,3304,"water","#429DCB"],
 [17,"Защитена природна среда",3400,3460,"nature","#42865E"],
 [18,"Добив на полезни изкопаеми",3500,3560,"other","#BF6958"],
 [19,"Индустриални и битови отпадъци",3600,3680,"other","#A65E55"],
 [20,"Деградирали земи",3700,3730,"other","#BC9A7E"],
 [21,"Специално предназначение и ползване",3800,3810,"other","#8F899E"],
 [22,"Без определено стопанско предназначение",3900,4100,"other","#B7B0A5"]
].map(([id,title,from,to,family,base])=>({id,title,from,to,family,base}));
// Exact USAGEBUL hues for analogous classes; closely related shades for semantic subtypes.
const NTP_ANCHORS={
 "1000":"#CA7772","1040":"#DFB3A3","1300":"#7EBB83","1350":"#8F899E","1400":"#7EBB83","1600":"#D9AC8D","1685":"#CA7772","1690":"#CA7772",
 "1700":"#9F7FA9","1710":"#9273A0","1860":"#D4B77F","1880":"#D9AC8D","1890":"#C3937C","1900":"#D1A38B","2000":"#95735A",
 "2100":"#7D8695","2110":"#9DA4B0","2200":"#606B7B","2210":"#7D8695","2220":"#A2ABB5","2230":"#C2AE93","2400":"#4EB7C9","2410":"#69C2D0","2420":"#9F7FA9","2460":"#A68BB4",
 "2500":"#E5C65B","2510":"#C8CF6C","2520":"#78C2C5","2530":"#B3CB69","2540":"#D6BC58","2550":"#DCCD94","2560":"#CCB989","2570":"#F0D88B","2580":"#CDBF87",
 "2600":"#E5A964","2610":"#9A80BC","2620":"#D4B77F","2630":"#C9AD72","2640":"#A5BE72","2650":"#CDBF87","2660":"#D4B77F",
 "2700":"#B6D87D","2800":"#9CC56F","2810":"#A7CD79","2830":"#CDBF87","2840":"#8BB56D",
 "2900":"#32784D","2910":"#4A8956","2920":"#3D8051","2930":"#62975E","2940":"#276641","2950":"#32784D",
 "3000":"#D5C6A0","3010":"#B6D87D","3020":"#C2AE93","3030":"#8BB56D","3060":"#A5BE72",
 "3100":"#1F78B4","3110":"#429DCB","3120":"#78C2C5","3130":"#83C7CC","3140":"#429DCB","3150":"#66B1D0","3160":"#72BCD2","3190":"#4EB7C9","3200":"#61B8C6","3240":"#4EB7C9","3260":"#1F78B4","3300":"#429DCB",
 "3400":"#276641","3420":"#32784D","3440":"#D5C6A0","3441":"#E5D6A9","3442":"#D5C6A0","3500":"#BF6958","3530":"#BC9A7E","3540":"#A98168","3650":"#BF6958","3700":"#BC9A7E","3900":"#BC9A7E","3910":"#D5C6A0","3920":"#BC9A7E","3930":"#A38E7C","3940":"#A38E7C","4000":"#CDBF87","4100":"#B7B0A5"
};
function purposeGroup(code){
 if(!/^\d{4}$/.test(String(code)))return null;const n=Number(code);
 return NTP_GROUPS.find(g=>n>=g.from&&n<=g.to)||null;
}

const THEMES=[
 {id:"territory",title:"Вид територия",key:"purp",field:"purpcode",description:"Цветовете са извлечени от предоставената легенда КВС. Защитената територия без аналог е сива; нарушената е съпоставена с тъмносивия клас. Защитените подвидове запазват цвета на основния вид."},
 {id:"purpose",title:"Предназначение (НТП)",key:"use",field:"usecode",description:"22 кодови групи по класификатора на НТП; цветови семейства по легендата на физическите блокове и нюанси за отделни НТП кодове."},
 {id:"ownership",title:"Вид собственост",key:"prop",field:"propcode",description:"Цветовете са извлечени от предоставената легенда КВС. Категории без еднозначен аналог са сиви."}
];
const collator=new Intl.Collator("bg");
const unique=a=>[...new Set(a)].sort(collator.compare);
function validateManifest(m,requireNational=false){
 const national=m?.schema==="via-eolica-national-cadastre-shards-v1",legacy=!requireNational&&m?.schema==="via-eolica-regional-cadastre-shards-v1";
 const PROVINCES=national?NATIONAL_PROVINCES:NE_PROVINCES,total=national?5104:712;
 if((!national&&!legacy)||!m.ready||m.crs!=="EPSG:4326"||m.archive_count!==total||m.expected_archives!==total||m.successful_archives!==total||!Array.isArray(m.settlements)||m.settlements.length!==total||m.errors?.length)throw Error("Непълен или непроверен кадастър.");
 if(national&&(m.dataset_commit!==NATIONAL_REVISION||m.source_archive_count!==5127||m.bytes!==3428898337))throw Error("Несъответствие на националния кадастрален източник.");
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
 if(count!==m.parcel_count||count!==(national?14032789:1454509)||partCount!==m.part_count||partCount!==(national?8567:972)||bytes!==m.bytes)throw Error("Несъответствие на броя имоти.");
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
// Principal axis of the largest actual exterior component, in metric coordinates.
// Computed from area moments, not from projection of a bounding box or vertex counts.
function labelMetrics(g,ident){
 const rings=g.type==="Polygon"?[g.coordinates[0]]:g.coordinates.filter(p=>p.length).map(p=>p[0]);
 let best=null;
 for(const ring of rings){
  if(ring.length<4)continue;
  const [lon,lat]=ring[0],cosine=Math.cos(lat*Math.PI/180),metres=111319.49079327358;
  const pts=ring.map(p=>[(p[0]-lon)*metres*cosine,(p[1]-lat)*metres]);
  let a=0,cx=0,cy=0,xx=0,yy=0,xy=0;
  for(let i=0;i<pts.length;i++){
   const [x,y]=pts[i],[u,v]=pts[(i+1)%pts.length],cross=x*v-u*y;
   a+=cross;cx+=(x+u)*cross;cy+=(y+v)*cross;
   xx+=(x*x+x*u+u*u)*cross;yy+=(y*y+y*v+v*v)*cross;
   xy+=(2*x*y+x*v+u*y+2*u*v)*cross;
  }
  if(Math.abs(a)<1e-8||best&&Math.abs(a)<=best.area)continue;
  const mx=cx/(3*a),my=cy/(3*a),vx=Math.max(0,xx/(6*a)-mx*mx),vy=Math.max(0,yy/(6*a)-my*my),cov=xy/(12*a)-mx*my;
  const delta=Math.hypot(vx-vy,2*cov),major=Math.max(0,(vx+vy+delta)/2),minor=Math.max(0,(vx+vy-delta)/2);
  const theta=major<=1.15*1.15*Math.max(minor,1e-8)?0:Math.atan2(2*cov,vx-vy)/2;
  const co=Math.cos(theta),si=Math.sin(theta);
  let minA=Infinity,maxA=-Infinity,minB=Infinity,maxB=-Infinity;
  for(const [x,y] of pts){const q=x*co+y*si,r=-x*si+y*co;minA=Math.min(minA,q);maxA=Math.max(maxA,q);minB=Math.min(minB,r);maxB=Math.max(maxB,r);}
  const length=maxA-minA,width=maxB-minB,angle=(((-theta*180/Math.PI+90)%180+180)%180)-90;
  const metresPx=40075016.68557849*cosine/512,req=Math.max((8+String(ident).length*6)/Math.max(length,.01),5/Math.max(width,.01));
  const zoom=Math.max(9,Math.min(24,Math.ceil(4*Math.log2(Math.max(1,metresPx*req)))/4));
  best={area:Math.abs(a),label_angle:Math.floor(angle+.5),label_minzoom:zoom};
 }
 return best?{label_angle:best.label_angle,label_minzoom:best.label_minzoom}:{label_angle:0,label_minzoom:24};
}
const permitted=["cadnum","oldident","ekatte","AREA","PERIM","purpcode","purptype","usecode","usetype","propcode","proptype","cattype"];
function normalizeFeature(f,code){
 if(!f.geometry||!["Polygon","MultiPolygon"].includes(f.geometry.type)||!String(f.properties?.cadnum??"").startsWith(code+"."))throw Error("Невалиден имот в землище "+code);
 const geomBox=geometryBBox(f.geometry);
 if(!geomBox.every(Number.isFinite)||geomBox[0]<19||geomBox[1]<40||geomBox[2]>30||geomBox[3]>45)throw Error("Невалидна геометрия: "+code);
 const properties={scope_ekatte:code};for(const k of permitted)if(f.properties[k]!==null&&f.properties[k]!==undefined)properties[k]=f.properties[k];
 Object.assign(properties,labelMetrics(f.geometry,properties.cadnum));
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
function purposeColor(code){
 const g=purposeGroup(code);if(!g)return "#999999";if(NTP_ANCHORS[code])return NTP_ANCHORS[code];
 const slot=Math.floor((Number(code)-g.from)/10);
 const shifts=[0,.12,-.12,.24,-.22,.34,-.30,.07,-.07,.18,-.18,.29,-.25,.04,-.04,.15,-.15,.25,-.28,.37,-.34,.09,-.09];
 const shade=shifts[slot%shifts.length],base=g.base;
 return "#"+[1,3,5].map(i=>{const x=parseInt(base.slice(i,i+2),16),v=shade<0?x*(1+shade):x+(255-x)*shade;return Math.round(v).toString(16).padStart(2,"0");}).join("").toUpperCase();
}
function palette(theme,entries){
 const byCode=new Map();
 for(const item of entries){
  const code=String(item.code??"");const prior=byCode.get(code);
  if(!prior||prior.count<item.count)byCode.set(code,item);
 }
 const purpose=theme.id==="purpose";
 return [...byCode.entries()].sort((a,b)=>purpose?(Number(a[0])-Number(b[0])||a[1].label.localeCompare(b[1].label,"bg")):a[1].label.localeCompare(b[1].label,"bg")).map(([code,item])=>{
   const label=item.label||"Няма стойност",norm=label.toLocaleLowerCase("bg").trim(),g=purpose?purposeGroup(code):null;
   const color=purpose?purposeColor(code):theme.id==="territory"?(COLORS.territory[code]||"#999999"):(COLORS.ownership[norm]||"#999999");
   return {code,label,color,group:g?.id??null,family:g?.family??null};
 });
}
function scopeFilter(scopeCodes){return scopeCodes===null?["has","scope_ekatte"]:["in",["get","scope_ekatte"],["literal",scopeCodes]];}
function layerFilter(codes,scopeCodes,field){
 return ["all",scopeFilter(scopeCodes),["in",["to-string",["coalesce",["get",field],""]],["literal",codes]]];
}
// A box query is confined to the active rendered cadastral fill, then resolved
// back to the full verified original. Never copy vector-tile fragments or hidden classes.
function resolveBoxParcels(rendered,originals,byCode,layer,codes,field,classes,revision){
 const scope=codes===null?null:new Set(codes),allowed=field?new Set(classes):null,seen=new Set(),items=[];
 for(const hit of rendered){
  if(hit.layer?.id!==layer||hit.source!==SOURCE)continue;
  const p=hit.properties||{},id=String(p.cadnum??"");
  if(scope&&!scope.has(String(p.scope_ekatte))||allowed&&!allowed.has(String(p[field]??"")))continue;
  if(seen.has(id))continue;
  const exact=originals.get(id);
  if(!exact||!id||String(exact.properties.scope_ekatte)!==String(p.scope_ekatte)||allowed&&!allowed.has(String(exact.properties[field]??"")))throw Object.assign(Error("geometry"),{code:"geometry"});
  const admin=byCode.get(exact.properties.scope_ekatte);
  if(!admin)throw Object.assign(Error("geometry"),{code:"geometry"});
  seen.add(id);items.push({id,exact,admin,revision});
 }
 return items;
}
function themeColor(field,values){return ["match",["to-string",["coalesce",["get",field],""]],...values.flatMap(x=>[x.code,x.color]),"#999999"];}
// Whole-parcel administrative summaries are bound to the exact original manifest.
const SCOPE_METHOD="Сума на записаните кадастрални площи (поле AREA)";
const scopeEqual=(a,b)=>Math.abs(a-b)<=Math.max(.01,Math.max(Math.abs(a),Math.abs(b))*1e-10);
const nonnegative=n=>Number.isFinite(n)&&n>=0;
const numCount=n=>Number.isSafeInteger(n)&&n>=0;
function validateScopeStatistics(data,manifest){
 const fail=()=>{throw Error("Непълни или несъвместими кадастрални обобщения.");};
 if(!data||data.schema!=="via-eolica-cadastre-scope-statistics-v1"||data.dataset_commit!==manifest.dataset_commit||data.area_basis!=="AREA_m2"||data.parcel_count!==manifest.parcel_count||data.part_count!==manifest.part_count||!nonnegative(data.area_m2)||!numCount(data.missing_area_count)||!data.lands||Object.keys(data.lands).length!==manifest.settlements.length)fail();
 const totals={},expected={};
 for(const theme of THEMES){
  totals[theme.key]=new Map();expected[theme.key]=new Map();
  for(const entry of manifest.classification[theme.key]){
   const code=String(entry.code??"");expected[theme.key].set(code,(expected[theme.key].get(code)||0)+entry.count);
  }
 }
 let count=0,area=0,missing=0;
 for(const land of manifest.settlements){
  const row=data.lands[land.code];
  if(!row||row.n!==land.count||!nonnegative(row.a)||!numCount(row.missing)||row.missing>row.n)fail();
  count+=row.n;area+=row.a;missing+=row.missing;
  for(const theme of THEMES){
   const key=theme.key,seen=new Set();let n=0,a=0,m=0;
   if(!Array.isArray(row[key]))fail();
   for(const cell of row[key]){
    if(!Array.isArray(cell)||cell.length!==4)fail();
    const [code,cn,ca,cm]=cell;
    if(typeof code!=="string"||seen.has(code)||!expected[key].has(code)||!numCount(cn)||cn===0||!nonnegative(ca)||!numCount(cm)||cm>cn)fail();
    seen.add(code);n+=cn;a+=ca;m+=cm;totals[key].set(code,(totals[key].get(code)||0)+cn);
   }
   if(n!==row.n||!scopeEqual(a,row.a)||m!==row.missing)fail();
  }
 }
 if(count!==data.parcel_count||!scopeEqual(area,data.area_m2)||missing!==data.missing_area_count)fail();
 for(const theme of THEMES)for(const [code,n] of expected[theme.key])if(totals[theme.key].get(code)!==n)fail();
 return data;
}
function makeScopeReport(manifest,data,scope,themeIds){
 const level=scope.level;
 if(!["province","municipality","land"].includes(level)||!scope.province||(level!=="province"&&!scope.municipality)||(level==="land"&&!scope.land))throw Error("Избери пълен административен обхват.");
 const filter={province:scope.province,municipality:level==="province"?"":scope.municipality,land:level==="land"?scope.land:""};
 const lands=selection(manifest.settlements,filter);
 if(!lands.length)throw Error("Няма кадастрални данни за избрания обхват.");
 const themes=THEMES.filter(t=>themeIds.includes("cadastre-"+t.id));
 if(!themes.length)throw Error("Избери поне един кадастрален слой.");
 let totalArea=0,totalCount=0,missing=0;
 for(const land of lands){const row=data.lands[land.code];totalArea+=row.a;totalCount+=row.n;missing+=row.missing;}
 const summary=[];
 for(const theme of themes){
  const classes=palette(theme,manifest.classification[theme.key]),byClass=new Map(classes.map(x=>[x.code,x])),sums=new Map();
  for(const land of lands)for(const [code,n,a,m] of data.lands[land.code][theme.key]){
   const cell=sums.get(code)||[0,0,0];cell[0]+=n;cell[1]+=a;cell[2]+=m;sums.set(code,cell);
  }
  for(const item of classes){
   const cell=sums.get(item.code);if(!cell)continue;
   summary.push({layer:"Кадастър · "+theme.title,attribute:theme.title,category:item.label+(item.code?" ("+item.code+")":""),class_code:item.code,
    count:cell[0],area_m2:cell[1],missing_area:cell[2],length_m:0,points:0,chartColor:byClass.get(item.code).color,method:SCOPE_METHOD});
  }
 }
 const landName=level==="land"?lands[0].land:null;
 return {mode:"cadastre-scope",scope:{...filter,level,landName},scope_name:landName||filter.municipality||filter.province,land_count:lands.length,parcel_count:totalCount,area_m2:totalArea,missing_area_count:missing,
  summary,details:[],warnings:[],dataset_commit:manifest.dataset_commit,generated:new Date().toISOString(),method:SCOPE_METHOD};
}
if(typeof module==="object"&&module.exports){module.exports={validateManifest,selection,intersect,extent,palette,themeColor,scopeFilter,layerFilter,THEMES,MIN_ZOOM,normalizeFeature,decodePart,geometryBBox,labelMetrics,purposeGroup,purposeColor,NTP_GROUPS,NTP_FAMILIES,validateScopeStatistics,makeScopeReport,resolveBoxParcels};return;}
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
 const details=node("details");details.append(node("summary","КАДАСТЪР · БЪЛГАРИЯ"));
 const status=node("div","Проверка на кадастралните данни…");status.setAttribute("role","status");details.append(status);section.append(details);host.append(section);
 const windParcels=root.veWindParcelsMount?.(m,host);
 const base=new URL(String(root.VIA_EOLICA_NATIONAL_CADASTRE_BASE||"data/cadastre-national/").replace(/\/?$/,"/"),document.baseURI);
 let manifest;try{const r=await fetch(new URL("manifest.json",base));if(!r.ok)throw Error("HTTP "+r.status);manifest=validateManifest(await r.json(),true);}catch(e){status.textContent="Националният кадастър не е наличен: "+e.message;return;}
 const rows=manifest.settlements,byCode=new Map(rows.map(r=>[r.code,r]));
 const states=[];let serial=0,popup=null,busy=false,replay=false,queued=false,abort=null,mode="overview",protocol=null,overviewReady=false,overviewError=null;
 const bbox=()=>{const b=m.getBounds();return [b.getWest(),b.getSouth(),b.getEast(),b.getNorth()];};
 const selected=s=>selection(rows,{province:s.province.value,municipality:s.municipality.value,land:s.land.value});
 const currentCodes=s=>!s.province.value&&!s.municipality.value&&!s.land.value?null:selected(s).map(x=>x.code);
 function setOptions(el,opts,first,keep=true){
  const old=el.value;el.replaceChildren();let def=node("option",first);def.value="";el.append(def);
  for(const [value,name] of opts){const option=node("option",name);option.value=value;option.dataset.vePlace="";el.append(option);}
  if(keep&&opts.some(([v])=>v===old))el.value=old;
 }
 function labelled(container,label,element){
  const l=node("label");l.style.cssText="display:flex;flex-direction:column;gap:3px;margin:6px 0";l.append(node("span",label),element);container.append(l);
 }
 const headerText=node("div",manifest.parcel_count.toLocaleString("bg-BG")+" имотни записа · 28 области · 5 104 землища");
 const credit=node("a","Източник: АГКК / КАИС — Отворени данни");credit.href="https://kais.cadastre.bg/bg/OpenData";credit.target="_blank";credit.rel="noopener noreferrer";credit.style.cssText="font-size:11px;display:block";details.insertBefore(credit,status);
 headerText.style.cssText="font-size:11px;margin:5px 0";details.insertBefore(headerText,status);
 const labelToggle=node("input");labelToggle.type="checkbox";labelToggle.checked=true;
 const labelControl=node("label");labelControl.style.cssText="display:flex;align-items:center;gap:6px;margin:6px 0";labelControl.append(labelToggle,node("span","Идентификатори на имотите (според мащаба)"));details.insertBefore(labelControl,status);
 labelToggle.onchange=()=>apply();
 const allThemes=[{id:"outline",title:"Контури на имотите",outline:true},...THEMES];
 const master=node("input");master.type="checkbox";master.id="veCadastreToggle";
 const masterLabel=node("label");masterLabel.style.cssText="display:flex;align-items:center;gap:6px;margin:6px 0";masterLabel.append(master,node("span","Кадастър"));
 details.insertBefore(masterLabel,labelControl);
 const modeSelect=node("select");modeSelect.id="veCadastreDisplayMode";modeSelect.style.width="100%";
 for(const theme of allThemes){const option=node("option",theme.title);option.value=theme.id;modeSelect.append(option);}
 const scopeBlock=node("div");scopeBlock.id="veCadastreScope";
 labelled(scopeBlock,"Визуализация",modeSelect);
 const scopeProvince=node("select"),scopeMunicipality=node("select"),scopeLand=node("select");
 scopeProvince.id="veCadastreProvince";scopeMunicipality.id="veCadastreMunicipality";scopeLand.id="veCadastreLand";
 for(const select of [scopeProvince,scopeMunicipality,scopeLand])select.style.cssText="width:100%;max-width:100%;";
 setOptions(scopeProvince,unique(rows.map(x=>x.province)).map(p=>[p,p]),"Всички 28 области",false);
 labelled(scopeBlock,"Област",scopeProvince);labelled(scopeBlock,"Община",scopeMunicipality);labelled(scopeBlock,"Землище",scopeLand);
 function municipalityOpts(){const pool=scopeProvince.value?rows.filter(x=>x.province===scopeProvince.value):[];setOptions(scopeMunicipality,unique(pool.map(x=>x.municipality)).map(x=>[x,x]),"Всички общини");scopeMunicipality.disabled=!scopeProvince.value;landOpts();}
 function landOpts(){const pool=scopeProvince.value&&scopeMunicipality.value?rows.filter(x=>x.province===scopeProvince.value&&x.municipality===scopeMunicipality.value):[];setOptions(scopeLand,pool.slice().sort((a,b)=>collator.compare(a.land,b.land)).map(x=>[x.code,`${x.land} (${x.code})`]),"Всички землища");scopeLand.disabled=!scopeMunicipality.value;}
 municipalityOpts();
 function setScope(p,c,l){function assign(el,value){el.value=typeof value==="string"&&[...el.options].some(o=>o.value===value)?value:"";}assign(scopeProvince,p);municipalityOpts();assign(scopeMunicipality,c);landOpts();assign(scopeLand,l);}
 const fit=node("button","Приближи до избрания обхват");fit.type="button";fit.onclick=()=>{const items=selection(rows,{province:scopeProvince.value,municipality:scopeMunicipality.value,land:scopeLand.value});if(items.length){const a=extent(items);m.fitBounds([[a[0],a[1]],[a[2],a[3]]],{padding:40,maxZoom:16});}};
 scopeBlock.append(fit);details.insertBefore(scopeBlock,status);
 const activeMode=()=>states.find(s=>s.theme.id===modeSelect.value);
 function syncMode(){for(const s of states){s.enabled.checked=master.checked&&s.theme.id===modeSelect.value;s.panel.hidden=s.theme.id!==modeSelect.value;}}
 function changeCadastre(){syncMode();apply();refresh();root.veRefreshMapLegend?.();}
 master.onchange=changeCadastre;modeSelect.onchange=changeCadastre;
 scopeProvince.onchange=()=>{municipalityOpts();changeCadastre();};
 scopeMunicipality.onchange=()=>{landOpts();changeCadastre();};
 scopeLand.onchange=changeCadastre;
 for(const theme of allThemes){
  const t=node("details");t.className="ve-ne-theme";t.dataset.cadastreTheme=theme.id;t.style.cssText="border-top:1px solid #8885;margin:6px 0;padding-top:5px";t.open=true;t.append(node("summary",theme.title));
  const l=node("label"),enabled=node("input");enabled.type="checkbox";enabled.hidden=true;l.hidden=true;if(theme.outline)enabled.id="veCadastreOutlineToggle";l.append(enabled);t.append(l);
  let s={theme,panel:t,enabled,province:scopeProvince,municipality:scopeMunicipality,land:scopeLand,classes:new Map(),colors:theme.outline?[]:palette(theme,manifest.classification[theme.key]),opacity:node("input"),note:node("small"),setScope};states.push(s);
  s.opacity.type="range";s.opacity.min="0";s.opacity.max="100";s.opacity.value=theme.outline?"90":"60";labelled(t,"Непрозрачност",s.opacity);
  if(theme.outline){
   t.append(node("small","Само линии на кадастралните имоти, без цветно запълване. Идентификаторите се управляват от общата отметка."),s.note);details.append(t);
   enabled.onchange=()=>{master.checked=enabled.checked;modeSelect.value=theme.id;changeCadastre();};s.opacity.oninput=apply;s.opacity.onchange=changeCadastre;continue;
  }
  const legends=node("details");legends.append(node("summary","Легенда и филтри"));const desc=node("small",theme.description);desc.style.display="block";legends.append(desc);
  if(theme.id==="purpose"){
   const credit=node("a","Класификатор на НТП · приложение № 3");credit.href="https://www.cadastre.bg/sites/default/files/documents/regulation/13994/naredba-rd-02-20-5-ot-2016-g.pdf#page=57";credit.target="_blank";credit.rel="noopener noreferrer";credit.style.fontSize="11px";legends.append(credit);
  }else{
   const url=theme.id==="territory"?"https://gis.mrrb.government.bg/mrr_libs/tlibs/mrrb_images/kvs_vidt_legend.png":"https://gis.mrrb.government.bg/mrr_libs/tlibs/mrrb_images/kvs_vids_legend.png";const a=node("a","Оригинална легенда на МРРБ");a.href=url;a.target="_blank";a.rel="noopener noreferrer";legends.append(a);
  }
  const counters=[],rowItems=[],groupNodes=[];
  function legendActions(items){
   const bar=node("div");bar.style.cssText="display:flex;gap:6px;flex-wrap:wrap;margin:4px 0";
   for(const [title,checked] of [["Всички",true],["Нито един",false]]){const b=node("button",title);b.type="button";b.onclick=()=>{for(const x of items){const cb=s.classes.get(x.code);if(cb)cb.checked=checked;}apply();refresh();};bar.append(b);}
   return bar;
  }
  function counter(items){const el=node("span");el.style.cssText="padding-left:6px;font-size:10px;font-weight:400";counters.push({el,items});return el;}
  const heading=node("div");heading.style.cssText="display:flex;align-items:center;justify-content:space-between;margin-top:5px";
  heading.append(node("strong",theme.id==="purpose"?"НТП класове":"Класове"),counter(s.colors));legends.append(heading,legendActions(s.colors));
  const search=node("input");search.type="search";search.placeholder="Търси клас или код";search.style.width="100%";legends.append(search);
  const list=node("div");list.style.cssText="max-height:"+(theme.id==="purpose"?380:230)+"px;overflow:auto";
  function classRow(x,container){
   const row=node("label");row.dataset.search=(x.label+" "+x.code).toLocaleLowerCase("bg");row.style.cssText="display:flex;align-items:flex-start;gap:5px;margin:3px 0";
   const cb=node("input");cb.type="checkbox";cb.checked=true;cb.dataset.ntpCode=x.code;cb.onchange=()=>{apply();refresh();};s.classes.set(x.code,cb);
   const sw=node("span");sw.style.cssText="display:inline-block;width:12px;height:12px;border:1px solid #888;background:"+x.color+";flex:none";row.append(cb,sw,node("span",x.label+(x.code?" ("+x.code+")":"")));container.append(row);rowItems.push({row,x});
  }
  if(theme.id==="purpose"){
   for(const [family,title] of NTP_FAMILIES){
    const members=s.colors.filter(x=>x.family===family);if(!members.length)continue;
    const category=node("details");category.className="ve-ntp-family";category.dataset.ntpFamily=family;
    const summary=node("summary",title);summary.style.cssText="font-weight:600;cursor:pointer;margin:4px 0";summary.append(counter(members));category.append(summary,legendActions(members));groupNodes.push({el:category,items:members});
    for(const g of NTP_GROUPS.filter(g=>g.family===family)){
     const items=members.filter(x=>x.group===g.id);if(!items.length)continue;
     const block=node("details");block.className="ve-ntp-code-group";block.dataset.ntpGroup=g.id;block.style.cssText="border-left:2px solid "+g.base+";padding-left:5px;margin:5px 0";
     const h=node("summary",g.id+". "+g.title+" · "+g.from+"–"+g.to);h.style.cssText="cursor:pointer;font-size:11px;font-weight:600";h.append(counter(items));block.append(h,legendActions(items));
     items.forEach(x=>classRow(x,block));category.append(block);groupNodes.push({el:block,items});
    }
    list.append(category);
   }
   const other=s.colors.filter(x=>!x.family);if(other.length){const unknown=node("details");unknown.append(node("summary","Неуточнени / други кодове"));other.forEach(x=>classRow(x,unknown));list.append(unknown);}
  }else s.colors.forEach(x=>classRow(x,list));
  s.updateLegendCounts=()=>{for(const {el,items} of counters)el.textContent=items.filter(x=>s.classes.get(x.code)?.checked).length+" / "+items.length;};s.updateLegendCounts();
  let searchOpen=null;
  search.oninput=()=>{
   const q=search.value.toLocaleLowerCase("bg").trim();
   if(q&&!searchOpen)searchOpen=new Map(groupNodes.map(x=>[x.el,x.el.open]));
   const matches=x=>(x.label+" "+(root.veI18n?.english(x.label)||"")+" "+x.code).toLocaleLowerCase("bg").includes(q);
   for(const {row,x} of rowItems)row.style.display=matches(x)?"flex":"none";
   for(const {el,items} of groupNodes){
    const ok=!q||items.some(matches);el.style.display=ok?"":"none";
    if(q&&ok)el.open=true;else if(!q&&searchOpen)el.open=searchOpen.get(el);
   }
   if(!q)searchOpen=null;
  };
  legends.append(list);t.append(legends,s.note);details.append(t);
  enabled.onchange=()=>{master.checked=enabled.checked;modeSelect.value=theme.id;changeCadastre();};
  s.opacity.oninput=apply;s.opacity.onchange=changeCadastre;
 }
 syncMode();
 root.veCadastreMapLegend=()=>{
  const s=activeMode();if(!master.checked||!s||s.theme.outline||Number(s.opacity.value)<=0)return null;
  const entries=s.colors.filter(x=>s.classes.get(x.code)?.checked).map(x=>({label:x.label+(x.code?" ("+x.code+")":""),background:x.color}));
  return entries.length?{id:"cadastre",title:(root.veI18n?.english&&document.documentElement.lang?.startsWith("en")?"Cadastre · "+root.veI18n.english(s.theme.title):"Кадастър · "+s.theme.title),entries}:null;
 };
 const sourceId=kind=>kind==="far"?FAR:kind==="overview"?OVERVIEW:SOURCE;
 const baseMode=()=>m.getZoom()<OVERVIEW_ZOOM?"far":"overview";
 const fillId=(s,kind="detail")=>sourceId(kind)+"-"+s.theme.id;
 const lineId=(s,kind="detail")=>fillId(s,kind)+"-line";
 const labelId=kind=>sourceId(kind)+"-labels";
 const pointId=(s,kind="far")=>fillId(s,kind)+"-point";
 const enabledStates=()=>states.filter(s=>s.enabled.checked&&Number(s.opacity.value)>0&&(s.theme.outline||[...s.classes.values()].some(x=>x.checked)));
 const progress=root.veLayerLoading?.create({id:"cadastre",map:m,labels:["Кадастър","Cadastre"],
  active:()=>enabledStates().length>0,tileSource:()=>mode==="detail"?null:sourceId(mode),retry:()=>{progress?.cancel();refresh()}});
 function layerOptions(kind){
  if(kind==="far")return {source:FAR,"source-layer":"parcels",minzoom:MIN_ZOOM,maxzoom:OVERVIEW_ZOOM};
  return kind==="overview"?{source:OVERVIEW,"source-layer":"parcels",minzoom:OVERVIEW_ZOOM}:{source:SOURCE,minzoom:DETAIL_ZOOM};
 }
 function ensure(){
  if(!m.getSource(SOURCE))m.addSource(SOURCE,{type:"geojson",data:blank(),buffer:64,maxzoom:18,tolerance:0.1,attribution:"АГКК / КАИС — Отворени данни; Via Eolica"});
  if(overviewReady){
   if(!protocol){
    protocol=root.veSharedPMTilesProtocol;
    if(!protocol){protocol=new root.pmtiles.Protocol();root.maplibregl.addProtocol("pmtiles",protocol.tile);root.veSharedPMTilesProtocol=protocol;}
   }
   for(const [id,file] of [[OVERVIEW,"overview-axis.pmtiles"],[FAR,"overview-far.pmtiles"]]){
    if(m.getSource(id))continue;
    const url=new URL(file,base).href;
    protocol.add(new root.pmtiles.PMTiles(url));
    m.addSource(id,{type:"vector",url:"pmtiles://"+url,attribution:"АГКК / КАИС — Отворени данни; Via Eolica (обзорни векторни плочки)"});
   }
  }
  const style=m.getStyle(), anchor=(style.layers||[]).find(l=>l.id.startsWith("wxnat-")||l.id.startsWith("ve-wind-")||l.type==="symbol")?.id;
  const font=(style.layers||[]).map(l=>l.layout?.["text-font"]).find(a=>Array.isArray(a)&&a.length&&a.every(x=>typeof x==="string"));
  for(const kind of ["far","overview","detail"]){
   if(!m.getSource(sourceId(kind)))continue;
   const opts=layerOptions(kind);
   for(const s of states){
    const id=fillId(s,kind),line=lineId(s,kind);
    if(!m.getLayer(id))m.addLayer({id,type:"fill",...opts,layout:{visibility:"none"},paint:{"fill-color":s.theme.outline?"#303230":themeColor(s.theme.field,s.colors),"fill-opacity":0}},anchor);
    if(!m.getLayer(line))m.addLayer({id:line,type:"line",...opts,layout:{visibility:"none"},paint:{"line-color":"#303230","line-width":["interpolate",["linear"],["zoom"],0,0.03,5,0.15,9,0.3,12,0.55,17,0.9,21,1.15],"line-opacity":0.55}},anchor);
    if(!s.theme.outline&&kind!=="detail"&&!m.getLayer(pointId(s,kind)))m.addLayer({id:pointId(s,kind),type:"circle",...opts,"source-layer":"scope_points",layout:{visibility:"none"},paint:{"circle-color":themeColor(s.theme.field,s.colors),"circle-radius":["interpolate",["linear"],["zoom"],0,1.0,5,1.7,8,2.1],"circle-opacity":0,"circle-stroke-width":0.4,"circle-stroke-color":"#56483f"}},anchor);
   }
   if(kind!=="far"&&!m.getLayer(labelId(kind)))m.addLayer({id:labelId(kind),type:"symbol",...opts,layout:{visibility:"none","text-field":["to-string",["coalesce",["get","cadnum"],""]],"text-size":["interpolate",["linear"],["zoom"],9,7.5,12,8.5,16,10,19,11,22,12],"text-rotation-alignment":"map","text-pitch-alignment":"map","text-rotate":["to-number",["get","label_angle"],0],"text-padding":2,"text-allow-overlap":false,"text-ignore-placement":false,"text-max-width":24,"symbol-sort-key":["-",["to-number",["get","AREA"],0]],"text-font":font||["Noto Sans Regular"]},paint:{"text-color":"#202020","text-halo-width":0}},anchor);
  }
  apply();
 }
 let lastSelectionContext=null;
 function apply(){
  const active=enabledStates()[0];
  const selectionContext=JSON.stringify(active?[active.theme.id,active.province.value,active.municipality.value,active.land.value,[...active.classes].filter(([,cb])=>cb.checked).map(([code])=>code)]:null);
  windParcels?.invalidateBoxSelection?.(selectionContext===lastSelectionContext?"view":"scope");
  lastSelectionContext=selectionContext;
  const activeFilters=[];
  for(const s of states){
   const classes=[...s.classes].filter(([,v])=>v.checked).map(([code])=>code),codes=currentCodes(s);
   const filter=s.theme.outline?scopeFilter(codes):layerFilter(classes,codes,s.theme.field),visible=s.enabled.checked&&Number(s.opacity.value)>0&&(s.theme.outline||classes.length>0);
   if(visible)activeFilters.push(filter);
   for(const kind of ["far","overview","detail"]){
    if(!m.getLayer(fillId(s,kind)))continue;
    for(const id of [fillId(s,kind),lineId(s,kind)]){m.setFilter(id,filter);m.setLayoutProperty(id,"visibility",visible&&mode===kind?"visible":"none");}
    m.setPaintProperty(fillId(s,kind),"fill-opacity",s.theme.outline?0:Number(s.opacity.value)/100);
    m.setPaintProperty(lineId(s,kind),"line-opacity",s.theme.outline?Number(s.opacity.value)/100:Math.min(.6,Number(s.opacity.value)/100));
   }
   for(const kind of ["far","overview"]){
    const point=pointId(s,kind);
    if(m.getLayer(point)){m.setFilter(point,filter);m.setLayoutProperty(point,"visibility",visible&&mode===kind?"visible":"none");m.setPaintProperty(point,"circle-opacity",Number(s.opacity.value)/100);}
   }
   s.updateLegendCounts?.();
   s.note.textContent=visible?selected(s).reduce((a,b)=>a+b.count,0).toLocaleString("bg-BG")+" имота в обхвата":"";
  }
  for(const kind of ["overview","detail"]){
   const id=labelId(kind);if(!m.getLayer(id))continue;
   const angle=["to-number",["get","label_angle"],0],bearing=m.getBearing?.()||0;
   // Map-aligned text is flipped only when needed to remain upright on the screen.
   const rel=["-",["%",["+",["-",angle,bearing],540],360],180];
   const upright=["case",[">",rel,90],["-",angle,180],["<",rel,-90],["+",angle,180],angle];
   m.setLayoutProperty(id,"text-rotate",upright);
   const fits=["<=",["to-number",["get","label_minzoom"],24],m.getZoom()];
   m.setFilter(id,activeFilters.length?["all",["any",...activeFilters],fits]:["==",["get","scope_ekatte"],"__none__"]);
   m.setLayoutProperty(id,"visibility",mode===kind&&labelToggle.checked&&activeFilters.length?"visible":"none");
  }
 }
 // Keep original checksum-verified features by identifier, not the clipped/simplified
 // geometry returned by queryRenderedFeatures. Ambiguous duplicate IDs cannot be classified.
 let originalsByID=new Map();
 function update(data){
  // The public cadastral layer needs no additional index or processing.
  if(windParcels?.editor){
   const next=new Map();
   for(const f of data){const id=String(f.properties.cadnum);next.set(id,next.has(id)?null:f);}
   originalsByID=next;
  }
  if(m.getSource(SOURCE))m.getSource(SOURCE).setData({type:"FeatureCollection",features:data});
 }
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
 // Statistics use only complete, checksum-verified original shards, never the generalized map tiles.
 let statsCache=null;
 async function cadastreStatsData({bbox:bounds,progress}){
  if(!Array.isArray(bounds)||bounds.length!==4||!bounds.every(Number.isFinite)||bounds[0]>bounds[2]||bounds[1]>bounds[3])throw Error("За кадастрална статистика начертай полигон или ограничи текущия изглед.");
  const key=bounds.join(","),entries=rows.filter(r=>intersect(r.bbox,bounds)).flatMap(r=>r.parts.filter(p=>intersect(p.bbox,bounds)).map(part=>({part,code:r.code})));
  if(entries.reduce((n,x)=>n+x.part.count,0)>60000||entries.reduce((n,x)=>n+x.part.bytes,0)>24*1024*1024)throw Error("Кадастралната справка обхваща твърде много имоти. Намали полигона или текущия изглед.");
  if(statsCache?.key===key)return statsCache.promise;
  const signal=new AbortController().signal;
  const promise=(async()=>{
   const out=[];
   for(let i=0;i<entries.length;i+=3){
    const chunk=await Promise.all(entries.slice(i,i+3).map(async ({part,code})=>{
     const items=partCache.get(part.path)?.items||await decodePart(await fetchPart(part,signal),part,code);
     return items.filter(x=>intersect(x.bbox,bounds)).map(x=>x.feature);
    }));
    for(const items of chunk)for(const f of items)out.push(f);
    progress?.("Кадастър: "+Math.min(i+3,entries.length)+"/"+entries.length);
   }
   return {type:"FeatureCollection",features:out};
  })();
  statsCache={key,promise};
  try{return await promise;}catch(e){if(statsCache?.promise===promise)statsCache=null;throw e;}
 }
 // Scope reports include all parcels in the selected original cadastral territories,
 // independently of map zoom, theme visibility, and map class filters.
 let scopeStatsPromise=null;
 root.veCadastreScopeCatalog=()=>rows.map(({province,municipality,land,code})=>({province,municipality,land,code}));
 async function scopeData(){
  if(!scopeStatsPromise)scopeStatsPromise=fetch(new URL("scope-statistics.json?v="+manifest.dataset_commit,base)).then(r=>{
   if(!r.ok)throw Error("Кадастралните обобщения не са достъпни.");
   return r.json();
  }).then(data=>validateScopeStatistics(data,manifest)).catch(e=>{scopeStatsPromise=null;throw e;});
  return scopeStatsPromise;
 }
 root.veCadastreScopeReport=async(scope,themeIds)=>makeScopeReport(manifest,await scopeData(),scope,themeIds);
 // Zonal scans bypass the map's per-view feature limits and theme filters; each
 // original checksum-verified part is processed once and promptly released.
 root.veCadastreZonalSource=async(themeId="purpose")=>{
  const data=await scopeData(),theme=THEMES.find(t=>t.id===themeId);if(!theme)throw Error("Invalid cadastral classification");
  const byClass=new Map(palette(theme,manifest.classification[theme.key]).map(x=>[x.code,x]));
  return {id:"cadastre",basis:"recorded",revision:manifest.dataset_commit,
   lands:rows.map(r=>({code:r.code,land:r.land,municipality:r.municipality,province:r.province,municipalityKey:r.province+" / "+r.municipality,provinceKey:r.province,n:data.lands[r.code].n,a:data.lands[r.code].a,missing:data.lands[r.code].missing})),
   code:f=>String(f.properties.scope_ekatte),
   category:p=>{const code=String(p[theme.field]??""),item=byClass.get(code);return {label:(item?.label||"Неуточнена")+(code?" ("+code+")":""),color:item?.color||"#999999"};},
   async scan({bbox,signal,progress,consume}){
    const entries=rows.filter(r=>intersect(r.bbox,bbox)).flatMap(r=>r.parts.filter(p=>intersect(p.bbox,bbox)).map(part=>({part,code:r.code})));
    for(let i=0;i<entries.length;i++){
     if(signal.aborted)throw new DOMException("Aborted","AbortError");
     const {part,code}=entries[i];progress?.({phase:"loading",done:i,total:entries.length});
     const items=partCache.get(part.path)?.items||await decodePart(await fetchPart(part,signal),part,code);
     for(const item of items)if(intersect(item.bbox,bbox))await consume(item.feature,item.bbox);
     progress?.({phase:"loading",done:i+1,total:entries.length});
    }
   }
  };
 };
 root.veRegionalCadastreStatsSources=()=>states.filter(s=>!s.theme.outline).map(s=>{
  const byClass=new Map(s.colors.map(x=>[x.code,x]));
  return {id:"cadastre-"+s.theme.id,name:"Кадастър · "+s.theme.title,selected:false,requiresScope:true,
   fetchData:cadastreStatsData,method:"GeoJSONL gzip · оригинални кадастрални граници",
   group:p=>{const code=String(p[s.theme.field]??"");const item=byClass.get(code);return item?item.label+(code?" ("+code+")":""):"Неуточнена"+(code?" ("+code+")":"");},
   colorFor:p=>byClass.get(String(p[s.theme.field]??""))?.color||"#999999"};
 });
 async function refresh(){
  const token=++serial;if(busy){queued=true;abort?.abort();return;}busy=true;queued=false;abort=new AbortController();
  try{
   try{ensure();}catch(e){if(!m.getSource(SOURCE)&&!m.isStyleLoaded()){status.textContent="Зареждане на картата…";return;}throw e;}
   const active=enabledStates();mode=overviewReady?baseMode():"detail";apply();
   if(!active.length){update([]);progress?.cancel();status.textContent="";return;}
   if(m.getZoom()<DETAIL_ZOOM){
    mode=baseMode();apply();update([]);
    if(overviewError){progress?.fail("Обзорният кадастър не се зарежда.",()=>{progress?.cancel();refresh()});status.textContent="Обзорният кадастър не се зарежда.";return;}
    progress?.beginTiles();
    status.textContent=overviewReady?(mode==="far"?"Обобщен кадастър · при приближаване се виждат отделните имоти.":"Обзорен кадастър · идентификатори според мащаба и дължината на имота."):"Зареждане на обзорните плочки…";
    return;
   }
   const b=bbox(),dx=(b[2]-b[0])*.08,dy=(b[3]-b[1])*.08,padded=[b[0]-dx,b[1]-dy,b[2]+dx,b[3]+dy];
   const set=new Map();for(const s of active){for(const r of selected(s))if(intersect(r.bbox,padded))set.set(r.code,r);}
   if(!set.size){update([]);progress?.cancel();status.textContent="Няма избрани кадастрални данни в текущия изглед.";return;}
   const entries=[...set.values()].flatMap(r=>r.parts.filter(p=>intersect(p.bbox,padded)).map(p=>({part:p,code:r.code})));
   const totalBytes=entries.reduce((n,x)=>n+x.part.bytes,0);
   if(set.size>45||totalBytes>38*1024*1024||entries.reduce((n,x)=>n+x.part.count,0)>160000){
    update([]);mode="overview";apply();progress?.beginTiles();
    status.textContent=overviewReady?"Обзорна геометрия · приближете за оригиналните граници.":"Приближете картата или ограничете обхвата.";return;
   }
   if(!entries.length){update([]);progress?.cancel();status.textContent="Няма имоти в текущия изглед.";return;}
   progress?.beginParts(totalBytes,token);
   status.textContent="Зареждане на "+set.size+" землища…";const features=[];
   for(let i=0;i<entries.length;i+=5){
    const chunk=await Promise.all(entries.slice(i,i+5).map(async r=>{
     const items=await readOne(r.part,r.code,padded,token,abort.signal);
     if(token===serial){progress?.advanceParts(token,r.part.bytes);const p=progress?.snapshot();if(p?.state==="parts")status.textContent="Зареждане на "+set.size+" землища · "+p.percent+"%";}
     return items;
    }));
    if(token!==serial)return;
    for(const f of chunk)for(const item of f){features.push(item);if(features.length>MAX_FEATURES){
     update([]);mode="overview";apply();progress?.beginTiles(true);status.textContent="Обзорна геометрия · увеличете мащаба за оригиналните граници.";return;
    }}
   }
   if(token===serial){update(features);mode="detail";apply();progress?.finishParts(token,SOURCE);status.textContent=features.length.toLocaleString("bg-BG")+" имота в текущия изглед.";}
  }catch(e){if(token===serial&&e.name!=="AbortError"){
   update([]);mode=baseMode();apply();
   const message=overviewReady?"Обзорна геометрия · подробните граници временно не са достъпни.":"Грешка при зареждане: "+e.message;
   status.textContent=message;progress?.fail(message,()=>{progress?.cancel();refresh()});console.error(e);
  }}
  finally{busy=false;if(queued||token!==serial){queued=false;refresh();}}
 }

 function closePopup(){if(popup){popup.remove();popup=null;}}
 function exactHits(bounds){
  const s=enabledStates()[0],layer=fillId(s),classes=[...s.classes].filter(([,v])=>v.checked).map(([k])=>k);
  const rendered=m.queryRenderedFeatures(bounds,{layers:[layer]});
  return resolveBoxParcels(rendered,originalsByID,byCode,layer,currentCodes(s),s.theme.outline?null:s.theme.field,classes,manifest.dataset_commit);
 }
 // Only currently displayed, filtered original parcels are eligible. At overview
 // scales (or while the exact GeoJSON source is still updating) fail closed.
 if(windParcels?.editor)windParcels.setBoxSelector({
  ready(){
   const s=enabledStates()[0];
   if(!s)return "boxInactive";
   if(mode!=="detail"||m.getZoom()<DETAIL_ZOOM)return "boxZoom";
   if(busy||m.isMoving?.()||!m.getLayer(fillId(s))||m.getLayoutProperty(fillId(s),"visibility")!=="visible"||!m.isSourceLoaded(SOURCE))return "boxLoading";
   return null;
  },
  select(bounds){
   const code=this.ready();if(code)throw Object.assign(Error(code),{code});
   return exactHits(bounds);
  },
  selectPoint(point){
   // A click only needs the clicked, visible original. A background load of
   // another shard must not disable selection of an already verified parcel.
   const s=enabledStates()[0];if(!s||mode!=="detail"||m.getZoom()<DETAIL_ZOOM||!m.getLayer(fillId(s))||m.getLayoutProperty(fillId(s),"visibility")!=="visible")return [];
   return exactHits(point);
  },
  closePopup
 });

 function hit(e){
  if(replay||windParcels?.isBoxSelecting?.()||root.wxRulerOn||root.wxAreaMode||!e?.point||!e?.lngLat||m.getZoom()<MIN_ZOOM)return null;
  if(e.originalEvent?.target?.closest?.(".maplibregl-marker,.maplibregl-popup"))return null;
  if(root.vePickWindTurbine3D?.(e.point))return null;
  const wind=["ve-wind-projects-turbines","ve-wind-projects-turbines-styled","ve-wind-existing-turbines","ve-wind-existing-turbines-styled"].filter(id=>m.getLayer(id)&&m.getLayoutProperty(id,"visibility")!=="none");
  if(wind.length&&m.queryRenderedFeatures(e.point,{layers:wind}).length)return null;
  const grid=root.veGridFeatureAt?.(e.point);if(grid&&grid.source!=="native")return null;
  const marked=windParcels?.hit(e.point);if(marked)return marked;
  const layers=enabledStates().flatMap(s=>mode!=="detail"?[pointId(s,mode),fillId(s,mode)]:[fillId(s,mode)]).filter(id=>m.getLayer(id));
  return layers.length?m.queryRenderedFeatures(e.point,{layers})[0]||null:null;
 }
 const oldOwns=root.veCadastreOwnsClick,oldHandle=root.veCadastreHandleClick;
 root.veCadastreOwnsClick=e=>!replay&&(!!hit(e)||!!oldOwns?.(e));
 root.veCadastreHandleClick=(e,list)=>{
  if(replay)return false;
  // The actual map popup path also runs selection, for forwarded MapLibre
  // events or devices whose native click does not reach the canvas listener.
  if(windParcels?.handleParcelClick?.(e?.point,e?.originalEvent))return true;
  const f=hit(e);if(!f)return oldHandle?.(e,list)||false;
  closePopup();const p=f.properties,r=byCode.get(p.scope_ekatte),box=node("div");
  const classLabel=(key,code)=>manifest.classification[key].filter(x=>String(x.code)===String(code??"")).sort((a,b)=>b.count-a.count)[0]?.label;
  box.className="ve-cadastre-popup";box.style.cssText="max-height:45vh;overflow:auto;min-width:220px";
  const marked=windParcels?.isHit(f),generalized=!marked&&(Number(p.generalized)===1||mode==="far");
  if(generalized)box.append(node("strong","Обобщен кадастър · АГКК / КАИС"),node("small",Number(p.representative)===1?"Представителна точка в реален имот. Контурът не се различава в този мащаб. Приближете за точни граници.":"Визуализация за отдалечен мащаб. Приближете за индивидуален имот и точни граници."));
  else box.append(node("strong","Поземлен имот · АГКК / КАИС"),node("h4",p.cadnum||"Идентификаторът липсва"));
  for(const [label,value] of [["Област",r?.province],["Община",r?.municipality],["Землище",r?.land],["ЕКАТТЕ",r?.code],["Вид територия",p.purptype||classLabel("purp",p.purpcode)],["Начин на трайно ползване",p.usetype||classLabel("use",p.usecode)],["Вид собственост",p.proptype||classLabel("prop",p.propcode)],["Площ (м²)",p.AREA],["Стар идентификатор",p.oldident],["Категория",p.cattype]]){
   if(value!==undefined&&value!==null&&String(value)!==""){const row=node("div");const span=node("span",String(value));if(["Област","Община","Землище"].includes(label))span.dataset.vePlace="";row.append(node("strong",label+": "),span);box.append(row);}
  }
  if(!generalized&&p.cadnum&&windParcels){
   const exact=mode==="detail"?originalsByID.get(String(p.cadnum)):null;
   const editor=windParcels.popupContent(String(p.cadnum),exact,r,manifest.dataset_commit);
   if(editor)box.append(editor);
  }
  const b=node("button","Информация от другите слоеве");b.type="button";b.onclick=()=>{closePopup();replay=true;try{m.fire("click",{lngLat:e.lngLat,point:m.project(e.lngLat),originalEvent:e.originalEvent});}finally{replay=false;}};box.append(b);
  popup=new root.maplibregl.Popup({maxWidth:"350px",closeOnClick:false}).setLngLat(e.lngLat).setDOMContent(box).addTo(m);return true;
 };
 if(windParcels)root.addEventListener("ve-private-layer-locked",closePopup);
 m.on("moveend",()=>{closePopup();apply();refresh();});
 m.on("style.load",()=>{try{ensure();refresh();}catch(e){status.textContent=e.message;}});
 m.on("idle",()=>{if(!m.getSource(SOURCE)){try{ensure();refresh();}catch(e){status.textContent=e.message;}}});
 m.on("click",e=>{if(!hit(e))closePopup();});
 root.veShareCadastreGet=()=>({labels:labelToggle.checked,mode:modeSelect.value,enabled:master.checked,themes:states.map(s=>{
   const included=[],excluded=[];for(const [code,cb] of s.classes)(cb.checked?included:excluded).push(String(code));
   return {id:s.theme.id,on:s.enabled.checked,p:s.province.value,m:s.municipality.value,l:s.land.value,opacity:Number(s.opacity.value),...(included.length<=excluded.length?{included}:{excluded})};
 })});
 root.veShareCadastreSet=v=>{if(!v||!Array.isArray(v.themes))return;if(typeof v.labels==="boolean")labelToggle.checked=v.labels;
   const oldActive=v.themes.find(t=>t?.on&&t.id!=="outline")||v.themes.find(t=>t?.on);
   modeSelect.value=allThemes.some(t=>t.id===v.mode)?v.mode:(oldActive&&allThemes.some(t=>t.id===oldActive.id)?oldActive.id:"outline");
   master.checked=typeof v.enabled==="boolean"?v.enabled:!!oldActive;
   const scope=v.themes.find(t=>t?.id===modeSelect.value)||oldActive;
   if(scope)setScope(scope.p,scope.m,scope.l);
   for(const s of states){const t=v.themes.find(q=>q?.id===s.theme.id);if(!t)continue;if(Number.isFinite(t.opacity)&&t.opacity>=0&&t.opacity<=100)s.opacity.value=String(t.opacity);const pick=Array.isArray(t.included)?new Set(t.included.map(String)):null;const skip=Array.isArray(t.excluded)?new Set(t.excluded.map(String)):null;for(const [code,cb]of s.classes){if(pick)cb.checked=pick.has(String(code));else if(skip)cb.checked=!skip.has(String(code));}s.updateLegendCounts?.();}
   changeCadastre();
 };
 root.veResetRegionalCadastre=()=>{master.checked=false;modeSelect.value="outline";changeCadastre();windParcels?.reset();};
 try{ensure();status.textContent="";}catch(e){status.textContent="Зареждане на картата…";}
 loadPMTiles().then(()=>{overviewReady=true;try{ensure();refresh();}catch(e){overviewError=e;progress?.fail(e.message,()=>{progress?.cancel();refresh()});console.error(e);}}).catch(e=>{overviewError=e;if(m.getZoom()<DETAIL_ZOOM&&enabledStates().length){status.textContent=e.message;progress?.fail(e.message,()=>{progress?.cancel();refresh()});}});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",initialize);else initialize();
})(typeof window!=="undefined"?window:globalThis);


