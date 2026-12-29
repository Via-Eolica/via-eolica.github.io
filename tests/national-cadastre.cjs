const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const C=require("../regional-cadastre.js");
const manifestPath=process.argv[2],statsPath=process.argv[3];
assert(manifestPath,"National manifest required");
const manifest=C.validateManifest(JSON.parse(fs.readFileSync(manifestPath,"utf8")),true);
assert.equal(manifest.settlements.length,5104);
assert.equal(manifest.parcel_count,14032789);
assert.equal(manifest.part_count,8567);
assert.equal(manifest.source_archive_count,5127);
assert.equal(new Set(manifest.settlements.map(x=>x.province)).size,28);
assert.equal(C.selection(manifest.settlements,{}).length,5104);
assert.equal(C.selection(manifest.settlements,{province:"София (столица)",municipality:"Столична",land:"68134"}).length,1);
assert.equal(C.selection(manifest.settlements,{province:"Варна",land:"68134"}).length,0);
for(const code of ["99087","99088","68134"])assert.equal(C.selection(manifest.settlements,{land:code}).length,1);
const entire=C.scopeFilter(null);assert.deepEqual(entire,["has","scope_ekatte"]);
assert.deepEqual(C.scopeFilter(["68134"]),["in",["get","scope_ekatte"],["literal",["68134"]]]);
for(const t of C.THEMES){
 const colors=C.palette(t,manifest.classification[t.key]);
 assert.equal(new Set(colors.map(x=>x.code)).size,colors.length);
 assert.deepEqual(C.layerFilter(colors.map(c=>c.code),null,t.field)[1],entire);
 assert.equal(C.themeColor(t.field,colors)[0],"match");
}
assert.throws(()=>C.validateManifest({...manifest,ready:false},true));
assert.throws(()=>C.validateManifest({...manifest,source_archive_count:5126},true));
assert.throws(()=>C.validateManifest({...manifest,dataset_commit:"0".repeat(40)},true));
assert.throws(()=>C.validateManifest({...manifest,settlements:manifest.settlements.slice(1)},true));
// The verified source archive determines scope; keep original attribute and geometry verbatim,
// even when the source's EKATTE attribute disagrees with its parcel identifier.
const raw={type:"Feature",geometry:{type:"Polygon",coordinates:[[[23,42],[23.001,42],[23.001,42.001],[23,42]]]},properties:{cadnum:"68134.1505.24",ekatte:"00014",purpcode:"3",usecode:"2500",propcode:"5",AREA:123}};
const result=C.normalizeFeature(raw,"68134").feature;
assert.equal(result.properties.scope_ekatte,"68134");assert.equal(result.properties.ekatte,"00014");assert.deepEqual(result.geometry,raw.geometry);assert.equal(result.properties.AREA,123);
assert.throws(()=>C.normalizeFeature(raw,"00014"));
// The national panel keeps identical stable control ids and translates only visible labels.
const js=fs.readFileSync(path.resolve(__dirname,"../regional-cadastre.js"),"utf8");
for(const id of ["veRegionalCadastrePanel","veCadastreProvince","veCadastreMunicipality","veCadastreLand","veShareCadastreGet","veShareCadastreSet"])assert(js.includes(id),id);
assert(!js.includes("data/cadastre-ne/"));assert(js.includes("data/cadastre-national/"));
const doc={readyState:"loading",documentElement:{lang:"bg"},addEventListener(){}};
const context={window:{},document:doc};vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,"../ve-language.js"),"utf8"),context);
const selected={province:"София (столица)",municipality:"Столична",land:"68134"};
const labels=["КАДАСТЪР · БЪЛГАРИЯ","Всички 28 области","14 032 789 имотни записа · 28 области · 5 104 землища","Националният кадастър не е наличен:","Несъответствие на националния кадастрален източник."];
for(const label of labels){
 doc.documentElement.lang="bg";assert.equal(context.window.veI18n.translate(label),label);
 doc.documentElement.lang="en";assert.notEqual(context.window.veI18n.translate(label),label);
 doc.documentElement.lang="bg";assert.equal(context.window.veI18n.translate(label),label);
 assert.equal(C.selection(manifest.settlements,selected)[0].code,"68134");
}
if(statsPath){
 const stats=C.validateScopeStatistics(JSON.parse(fs.readFileSync(statsPath,"utf8")),manifest);
 const themes=C.THEMES.map(t=>"cadastre-"+t.id);
 const near=(a,b)=>assert.ok(Math.abs(a-b)<=Math.max(.01,Math.abs(b)*1e-10),a+" != "+b);
 let totals=0,area=0,municipalities=0,lands=0;
 for(const province of new Set(manifest.settlements.map(x=>x.province))){
  const p=C.makeScopeReport(manifest,stats,{level:"province",province},themes);totals+=p.parcel_count;area+=p.area_m2;
  const rows=C.selection(manifest.settlements,{province});let pt=0,pa=0;
  for(const municipality of new Set(rows.map(r=>r.municipality))){
   const q=C.makeScopeReport(manifest,stats,{level:"municipality",province,municipality},themes);
   const landRows=C.selection(rows,{province,municipality});municipalities++;lands+=landRows.length;
   assert.equal(q.land_count,landRows.length);assert.equal(q.parcel_count,landRows.reduce((n,r)=>n+r.count,0));pt+=q.parcel_count;pa+=q.area_m2;
   for(const theme of C.THEMES){
    const summary=q.summary.filter(x=>x.attribute===theme.title);
    const colors=new Map(C.palette(theme,manifest.classification[theme.key]).map(x=>[x.code,x.color]));
    assert.equal(summary.reduce((n,x)=>n+x.count,0),q.parcel_count);
    near(summary.reduce((n,x)=>n+x.area_m2,0),q.area_m2);
    for(const x of summary)assert.equal(x.chartColor,colors.get(x.class_code));
   }
  }
  assert.equal(pt,p.parcel_count);near(pa,p.area_m2);
 }
 assert.equal(lands,5104);assert.equal(totals,manifest.parcel_count);near(area,stats.area_m2);
 for(const code of ["68134","99087","99088","00014"]){
  const r=manifest.settlements.find(x=>x.code===code),p=C.makeScopeReport(manifest,stats,{level:"land",province:r.province,municipality:r.municipality,land:code},themes);
  assert.equal(p.parcel_count,r.count);near(p.area_m2,stats.lands[code].a);
 }
 console.log("PASS: verified all province and municipality totals, "+municipalities+" municipalities, "+lands+" cadastral areas, source AREA and legend colors");
}else console.log("Index/UI unit test only; national statistical data not supplied.");
console.log("PASS: national index, original-property handling, three themes, scope filters, BG/EN labels and stable control IDs.");
