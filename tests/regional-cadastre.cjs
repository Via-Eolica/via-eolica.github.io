const assert=require("node:assert/strict");const fs=require("fs");
const api=require(require("path").resolve(__dirname,fs.existsSync(require("path").resolve(__dirname,"regional-cadastre.js"))?"regional-cadastre.js":"../regional-cadastre.js"));const rows=[{province:"Варна",municipality:"Аврен",code:"00084",land:"с. Аврен",bbox:[27,43,28,44]},{province:"Варна",municipality:"Аксаково",code:"00182",land:"гр. Аксаково",bbox:[27.5,43.5,28,44]},{province:"Добрич",municipality:"Крушари",code:"00031",land:"с. Абрит",bbox:[27.5,43.5,28,44]}];
assert.equal(api.selection(rows,{}).length,3);assert.equal(api.selection(rows,{province:"Варна"}).length,2);assert.equal(api.selection(rows,{province:"Варна",municipality:"Аврен"}).length,1);assert.equal(api.selection(rows,{province:"Варна",municipality:"Аврен",land:"00084"})[0].code,"00084");assert.equal(api.selection(rows,{province:"Добрич",land:"00084"}).length,0);
assert.deepEqual(api.extent(rows),[27,43,28,44]);assert.equal(api.intersect([0,0,1,1],[1,1,2,2]),true);assert.equal(api.intersect([0,0,1,1],[2,2,3,3]),false);
assert.throws(()=>api.validateManifest({ready:false}));
assert.equal(api.palette(api.THEMES[2],[{code:"5",label:"Частна",count:1}])[0].color,"#fed282");
for(const t of api.THEMES){const p=api.palette(t,[{code:"3",label:"Първи",count:5},{code:"3",label:"Втори",count:1},{code:"4",label:"Трети",count:10}]);assert.equal(p.length,2);assert(p.some(x=>x.label==="Първи"));assert.equal(api.themeColor(t.field,p)[0],"match");assert.equal(api.layerFilter(["3"],["00084"],t.field)[0],"all");}
if(process.argv[2]){const m=api.validateManifest(JSON.parse(fs.readFileSync(process.argv[2],"utf8")));assert.equal(m.settlements.length,712);for(const t of api.THEMES)assert(api.palette(t,m.classification[t.key]).length>0);console.log("Verified manifest and all three classifications:",m.parcel_count,"parcels");}
console.log("Regional cadastre unit tests passed.");
assert.deepEqual(api.geometryBBox({type:"Polygon",coordinates:[[[27,43],[28,44],[27,43]]]}),[27,43,28,44]);
const feature=api.normalizeFeature({geometry:{type:"Polygon",coordinates:[[[27,43],[28,43],[28,44],[27,43]]]},properties:{ekatte:"00084",cadnum:"00084.1.1",purpcode:"3",usecode:"3000",propcode:"5",place:"never expose",quarter:"never expose"}}, "00084").feature;
assert.equal(feature.properties.scope_ekatte,"00084");assert.equal(feature.properties.place,undefined);assert.equal(feature.properties.quarter,undefined);
assert.throws(()=>api.normalizeFeature(feature,"00031"));
assert.equal(api.MIN_ZOOM,0);
// Official NTP group anchors and geometric labels.
const officialManifest=process.argv[2]&&JSON.parse(fs.readFileSync(process.argv[2],"utf8"));
if(officialManifest){
 const ntp=api.palette(api.THEMES[1],officialManifest.classification.use);
 assert.equal(ntp.length,198);assert.equal(new Set(ntp.map(x=>x.group)).size,22);assert.equal(new Set(ntp.map(x=>x.family)).size,5);assert.ok(ntp.every(x=>x.group&&x.family));
 const c=Object.fromEntries(ntp.map(x=>[x.code,x]));
 for(const [code,group,color] of [["2500",10,"#E5C65B"],["2530",10,"#B3CB69"],["2600",11,"#E5A964"],["2610",11,"#9A80BC"],["2700",12,"#B6D87D"],["2900",14,"#32784D"],["3100",16,"#1F78B4"],["2230",8,"#C2AE93"],["4100",22,"#B7B0A5"]]){
  assert.equal(c[code].group,group);assert.equal(c[code].color,color);
 }
}
const rect=(x,y)=>({type:"Polygon",coordinates:[[[27,43],[27+x,43],[27+x,43+y],[27,43+y],[27,43]]]});
const longEast=api.labelMetrics(rect(.01,.001),"00084.1.1"),longNorth=api.labelMetrics(rect(.001,.01),"00084.1.1"),small=api.labelMetrics(rect(.0001,.00002),"00084.1.1");
assert.equal(longEast.label_angle,0);assert.equal(Math.abs(longNorth.label_angle),90);assert.ok(small.label_minzoom>longEast.label_minzoom);
console.log("PASS: NTP group/color anchors, parcel axis and scale thresholds.");

