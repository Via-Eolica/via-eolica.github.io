/* Via Eolica – 2025 physical blocks, whole-block administrative reports. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else{root.VePhysicalScopeStatistics=api;let loading=null;root.vePhysicalScopeData=()=>{if(!loading)loading=Promise.all(["data/physical-scope-statistics.json?v=20261227-1","data/ekatte-2025.json?v=20261227-1","data/physical-original-manifest.json"].map(url=>fetch(url).then(r=>{if(!r.ok)throw Error("Обобщенията на физическите блокове не са достъпни.");return r.json();}))).then(([data,registry,manifest])=>api.validate(data,registry,manifest)).catch(e=>{loading=null;throw e;});return loading;};root.vePhysicalScopeReport=async scope=>{const {data,registry}=await root.vePhysicalScopeData();return api.report(data,registry,scope,p=>root.vePhysicalLegendColor?.(p)||null);};}})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
const SOURCE_METHOD="Оригинални геометрии · сферична площ · ЕКАТТЕ от PHBIDENT";
const LAW="https://www.mzh.government.bg/media/filer_public/2025/10/01/naredba_105.pdf";
const REGISTRY="https://www.nsi.bg/nrnm/ekatte/archive";
const UNMAPPED="__unmapped__";
const validCount=x=>Number.isSafeInteger(x)&&x>=0;
const validArea=x=>Number.isFinite(x)&&x>=0;
const equalArea=(a,b)=>Math.abs(a-b)<=Math.max(.05,Math.max(Math.abs(a),Math.abs(b))*1e-10);
function validate(data,registry,manifest){
 const fail=()=>{throw Error("Непълни или несъвместими обобщения на физическите блокове.");};
 if(!data||data.schema!=="via-eolica-physical-scope-statistics-v1"||data.assignment!=="PHBIDENT-prefix"||data.area_method!=="turf-spherical-6378137"||data.source_commit!=="18e1a37f3cfcbe4f2b7c3d41b03ee262dcfc30c9"||data.source_features!==manifest.total_features||data.source_original_flatgeobuf_sha256!==manifest.source_original_flatgeobuf_sha256||data.part_count!==367||!validArea(data.area_m2)||!validCount(data.raw_ekatte_mismatch_count)||data.raw_ekatte_mismatch_count>data.source_features||!validCount(data.invalid_identifier_count)||data.duplicates!==0||!data.lands||!Array.isArray(data.classes))fail();
 if(!registry||registry.schema!=="via-eolica-nsi-ekatte-v1"||registry.year!==2025||!/^https:\/\/www\.nsi\.bg\/nrnm\/ekatte\/archive\//.test(registry.source)||!/^\w{64}$/.test(registry.archive_sha256)||Object.keys(registry.provinces||{}).length!==28||Object.keys(registry.municipalities||{}).length!==265||Object.keys(registry.lands||{}).length<5000)fail();
 for(const [code,row] of Object.entries(registry.provinces))if(!/^[A-Z]{3}$/.test(code)||!row.name)fail();
 for(const [code,row] of Object.entries(registry.municipalities))if(!/^[A-Z]{3}\d{2}$/.test(code)||!row.name||!registry.provinces[row.province])fail();
 for(const [code,row] of Object.entries(registry.lands))if(!/^\d{5}$/.test(code)||!row.name||!registry.provinces[row.province]||registry.municipalities[row.municipality]?.province!==row.province)fail();
 const totals=new Map(),expected=new Map();let total=0,aTotal=0;
 for(const row of data.classes){
  if(!Array.isArray(row)||row.length!==3||typeof row[0]!=="string"||!validCount(row[2])||row[2]===0)fail();
  expected.set(row[0],(expected.get(row[0])||0)+row[2]);
 }
 if(Object.values(data.raw_ekatte_counts||{}).reduce((a,b)=>a+b,0)!==data.source_features)fail();
 for(const [code,land] of Object.entries(data.lands)){
  if((code!==""&&!/^\d{5}$/.test(code))||!validCount(land.n)||!validArea(land.a)||!Array.isArray(land.classes))fail();
  let n=0,a=0;const seen=new Set();
  for(const [label,num,ar] of land.classes){
   if(typeof label!=="string"||seen.has(label)||!expected.has(label)||!validCount(num)||num===0||!validArea(ar))fail();
   seen.add(label);n+=num;a+=ar;totals.set(label,(totals.get(label)||0)+num);
  }
  if(n!==land.n||!equalArea(a,land.a))fail();
  total+=land.n;aTotal+=land.a;
 }
 if(total!==data.source_features||!equalArea(aTotal,data.area_m2)||Object.keys(data.lands).some(c=>c===""&&(data.lands[c].n!==data.invalid_identifier_count))||[...expected].some(([k,n])=>totals.get(k)!==n))fail();
 const unmapped=Object.entries(data.lands).filter(([code])=>!registry.lands[code]).reduce((n,[,row])=>n+row.n,0);
 return {data,registry,unmapped};
}
function catalog(data,registry){
 const provinces=Object.entries(registry.provinces).map(([code,r])=>({code,name:r.name,en:r.en||""}));
 const municipalities=Object.entries(registry.municipalities).map(([code,r])=>({code,name:r.name,en:r.en||"",province:r.province}));
 const lands=Object.entries(registry.lands).map(([code,r])=>({code,land:r.name,land_en:r.en||"",province:r.province,municipality:r.municipality,count:data.lands[code]?.n||0}));
 const unassigned=Object.entries(data.lands).filter(([code])=>!registry.lands[code]);
 // Unmatched codes are available only in the national report or a separate,
 // explicitly unassigned selection; they are never assigned to a real province.
 if(unassigned.length){
  provinces.push({code:UNMAPPED,name:"Неустановена принадлежност",en:"Unassigned administrative scope"});
  municipalities.push({code:UNMAPPED,name:"Неустановена принадлежност",en:"Unassigned administrative scope",province:UNMAPPED});
  for(const [code,row] of unassigned)lands.push({code:code||"__invalid__",land:code||"Невалиден идентификатор",land_en:code||"Invalid identifier",province:UNMAPPED,municipality:UNMAPPED,count:row.n});
 }
 return {provinces,municipalities,lands,unmapped:unassigned.reduce((n,[,r])=>n+r.n,0)};
}
function report(data,registry,scope,color){
 const c=catalog(data,registry),level=scope.level;
 if(!["country","province","municipality","land"].includes(level))throw Error("Избери пълен административен обхват.");
 const province=c.provinces.find(x=>x.code===scope.province),municipality=c.municipalities.find(x=>x.code===scope.municipality&&x.province===scope.province),land=c.lands.find(x=>x.code===scope.land&&x.municipality===scope.municipality&&x.province===scope.province);
 if(level!=="country"&&!province||["municipality","land"].includes(level)&&!municipality||level==="land"&&!land)throw Error("Избери пълен административен обхват.");
 const filter=x=>level==="country"||x.province===province.code&&(level==="province"||x.municipality===municipality.code&&(level==="municipality"||x.code===land.code));
 const selected=c.lands.filter(filter),sums=new Map();let count=0,totalArea=0;
 for(const x of selected){const row=data.lands[x.code==="__invalid__"?"":x.code];if(!row)continue;
  count+=row.n;totalArea+=row.a;
  for(const [label,n,a] of row.classes){const val=sums.get(label)||[0,0];val[0]+=n;val[1]+=a;sums.set(label,val);}
 }
 const summary=[...sums].sort((a,b)=>b[1][1]-a[1][1]).map(([category,[n,a]])=>({layer:"Физически блокове (2025)",attribute:"USAGEBUL",category,count:n,area_m2:a,length_m:0,points:0,chartColor:color?.({USAGEBUL:category})||null,method:SOURCE_METHOD}));
 const selectedName=level==="country"?{name:"България",en:"Bulgaria"}:level==="land"?{name:land.land,en:land.land_en}:level==="municipality"?municipality:province;
 return {mode:"physical-scope",scope:{level,province:level==="country"?"":province.code,province_name:level==="country"?"":province.name,municipality:["municipality","land"].includes(level)?municipality.code:"",municipality_name:["municipality","land"].includes(level)?municipality.name:"",land:level==="land"?land.code:"",land_name:level==="land"?land.land:""},
  scope_name:selectedName.name,scope_name_en:selectedName.en,block_count:count,area_m2:totalArea,land_count:selected.filter(x=>x.count>0).length,
  unmapped:c.unmapped,raw_ekatte_mismatch_count:data.raw_ekatte_mismatch_count,source_features:data.source_features,source_commit:data.source_commit,
  registry_source:registry.source,registry_sha256:registry.archive_sha256,method:SOURCE_METHOD,summary,details:[],warnings:[],generated:new Date().toISOString()};
}
return {validate,catalog,report,equalArea,SOURCE_METHOD,LAW,REGISTRY,UNMAPPED};
});
