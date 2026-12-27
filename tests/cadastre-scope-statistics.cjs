const assert=require("node:assert/strict"),fs=require("node:fs");
const C=require("../regional-cadastre.js");
const manifest=JSON.parse(fs.readFileSync("data/cadastre-ne/manifest.json","utf8"));
const data=JSON.parse(fs.readFileSync("data/cadastre-ne/scope-statistics.json","utf8"));
C.validateManifest(manifest);C.validateScopeStatistics(data,manifest);
const themes=C.THEMES.map(t=>"cadastre-"+t.id);
const nearly=(a,b)=>assert.ok(Math.abs(a-b)<=Math.max(.01,Math.abs(b)*1e-10),a+" != "+b);
function test(scope,rows){
 const r=C.makeScopeReport(manifest,data,scope,themes);
 assert.equal(r.parcel_count,rows.reduce((n,x)=>n+x.count,0));
 assert.equal(r.land_count,rows.length);
 nearly(r.area_m2,rows.reduce((n,x)=>n+data.lands[x.code].a,0));
 for(const theme of C.THEMES){
  const summary=r.summary.filter(x=>x.attribute===theme.title);
  assert.equal(summary.reduce((n,x)=>n+x.count,0),r.parcel_count);
  nearly(summary.reduce((n,x)=>n+x.area_m2,0),r.area_m2);
  assert.equal(summary.reduce((n,x)=>n+x.missing_area,0),r.missing_area_count);
  const colors=new Map(C.palette(theme,manifest.classification[theme.key]).map(x=>[x.code,x.color]));
  for(const x of summary)assert.equal(x.chartColor,colors.get(x.class_code));
 }
 return r;
}
let provinceCount=0,municipalityCount=0,landCount=0,area=0,parcels=0;
for(const province of new Set(manifest.settlements.map(x=>x.province))){
 const rows=manifest.settlements.filter(x=>x.province===province);
 const p=test({level:"province",province},rows);provinceCount++;area+=p.area_m2;parcels+=p.parcel_count;
 let mp=0,ma=0;
 for(const municipality of new Set(rows.map(x=>x.municipality))){
  const lands=rows.filter(x=>x.municipality===municipality);
  const m=test({level:"municipality",province,municipality},lands);municipalityCount++;mp+=m.parcel_count;ma+=m.area_m2;
  for(const l of lands){test({level:"land",province,municipality,land:l.code},[l]);landCount++;}
 }
 assert.equal(mp,p.parcel_count);nearly(ma,p.area_m2);
}
assert.equal(parcels,manifest.parcel_count);nearly(area,data.area_m2);
assert.throws(()=>C.makeScopeReport(manifest,data,{level:"land",province:"Варна",municipality:"Варна",land:"00031"},themes),/Няма кадастрални/);
assert.throws(()=>C.validateScopeStatistics({...data,dataset_commit:"invalid"},manifest),/Несъвместими|несъвместими/);
assert.throws(()=>C.validateScopeStatistics({...data,lands:{...data.lands,"00031":{...data.lands["00031"],n:0}}},manifest),/Несъвместими|несъвместими/);
console.log("PASS: "+provinceCount+" provinces, "+municipalityCount+" municipalities, "+landCount+" cadastral areas; "+parcels+" parcels, source areas, all three layer totals and exact legend colors, invalid selections rejected.");
