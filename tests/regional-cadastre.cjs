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
assert.equal(api.MIN_ZOOM,9);
