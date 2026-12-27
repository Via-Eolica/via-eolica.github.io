const assert=require("node:assert/strict"),fs=require("node:fs");
const P=require("../physical-scope-statistics.js"),Charts=require("../statistics-charts.js");
const read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
const data=read("data/physical-scope-statistics.json"),registry=read("data/ekatte-2025.json"),manifest=read("data/physical-original-manifest.json");
const valid=P.validate(data,registry,manifest),cat=P.catalog(data,registry);
assert.equal(data.source_features,1511442);assert.equal(data.raw_ekatte_counts["87374"],1511442);
assert.equal(data.raw_ekatte_mismatch_count,1510070);assert.equal(data.invalid_identifier_count,0);
assert.equal(Object.keys(data.lands).length,4618);assert.equal(valid.unmapped,0);
assert.equal(cat.provinces.length,28);assert.equal(cat.municipalities.length,265);assert.equal(cat.lands.length,5256);
const palette=new Map(JSON.parse(fs.readFileSync("physical-blocks-overlay.js","utf8").match(/const USAGE_PALETTE=(\[.*\]);/)[1]).flatMap(x=>x[1]));
const report=s=>P.report(data,registry,s,p=>palette.get(p.USAGEBUL)||"#8F9397");
const national=report({level:"country"});
assert.equal(national.block_count,1511442);assert.equal(national.land_count,4618);
assert.ok(P.equalArea(national.area_m2,data.area_m2));
assert.equal(national.summary.reduce((n,r)=>n+r.count,0),national.block_count);
assert.ok(P.equalArea(national.summary.reduce((n,r)=>n+r.area_m2,0),national.area_m2));
for(const r of national.summary){assert.ok(palette.has(r.category),"Missing physical legend class "+r.category);assert.equal(r.chartColor,palette.get(r.category));}
const provinces=cat.provinces.map(p=>report({level:"province",province:p.code}));
const municipalities=cat.municipalities.map(m=>report({level:"municipality",province:m.province,municipality:m.code}));
for(const reports of [provinces,municipalities]){
 assert.equal(reports.reduce((n,r)=>n+r.block_count,0),national.block_count);
 assert.ok(P.equalArea(reports.reduce((n,r)=>n+r.area_m2,0),national.area_m2));
}
const v=report({level:"province",province:"VAR"}),m=report({level:"municipality",province:"VAR",municipality:"VAR06"}),land=report({level:"land",province:"VAR",municipality:"VAR06",land:"10135"});
assert.equal(land.block_count,data.lands["10135"].n);assert.ok(land.block_count>0&&land.block_count<=m.block_count&&m.block_count<=v.block_count);
console.log("Varna:",v.block_count,"Varna municipality:",m.block_count,"Varna land:",land.block_count,"national:",national.block_count,"area ha:",national.area_m2/10000);
const empty=cat.lands.find(x=>!x.count);assert.ok(empty);
assert.equal(report({level:"land",province:empty.province,municipality:empty.municipality,land:empty.code}).block_count,0);
assert.throws(()=>report({level:"land",province:"DOB",municipality:"VAR06",land:"10135"}));
const group=Charts.chartGroups(national);assert.equal(group.length,1);
for(const metric of Charts.metricDefinitions.filter(m=>["area_m2","count"].includes(m.key))){
 const chart=Charts.valuesFor(group[0].rows,metric);
 assert.ok(Math.abs(chart.data.reduce((n,x)=>n+x.share,0)-1)<1e-10);
 assert.ok(chart.data.every(x=>x.color===palette.get(x.label).toLowerCase()));
}
console.log("PASS: verified all 28 provinces and 265 municipalities, 4618 occupied EKATTE prefixes, whole-block area/count reconciliation and real legend colors.");
