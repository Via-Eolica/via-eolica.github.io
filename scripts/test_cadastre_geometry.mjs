// Run with a real gzip geometry shard and its actual manifest entry.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
const [manifestPath,folder,turfPath]=process.argv.slice(2);
assert(manifestPath&&folder&&turfPath,'Pass real source manifest, folder and Turf bundle');
const index=JSON.parse(fs.readFileSync(manifestPath,'utf8'));
const entry=index.files[0],bytes=fs.readFileSync(folder+'/'+entry.name);
const rows=gunzipSync(bytes).toString('utf8').trimEnd().split('\n');
assert.equal(rows.length,entry.count);
let damaged=false;
const context={console,Blob,Response,DecompressionStream,crypto:webcrypto,URL,setTimeout,
 fetch:async url=>String(url).split('?')[0].endsWith('manifest.json')?new Response(JSON.stringify(index)):
   new Response(damaged?Buffer.concat([bytes.subarray(0,bytes.length-1),Buffer.from([bytes.at(-1)^1])]):bytes)};
context.window=context;vm.createContext(context);
vm.runInContext(fs.readFileSync(turfPath,'utf8'),context);
vm.runInContext(fs.readFileSync('cadastre-data.js','utf8'),context);
await assert.rejects(context.veCadastreData.manifest(),/5103/,'Partial source must stay unavailable');
const loaded=await context.veCadastreData.features({...entry,url:'test.geojsonl.gz'});
assert.equal(loaded.length,entry.count);
damaged=true;
await assert.rejects(context.veCadastreData.features({...entry,url:'test.geojsonl.gz'}),/сума/,'Corruption must be detected');
damaged=false;
// Test the real intersection adapter on the real original polygon coordinates.
context.document={getElementById:()=>({checked:true})};
const real=context.veCadastreData;
context.veCadastreData={...real,loaded:index,manifest:async()=>({...index,files:[{...entry,url:'test.geojsonl.gz'}]})};
vm.runInContext(fs.readFileSync('cadastre-statistics.js','utf8'),context);
const feature=JSON.parse(loaded.find(line=>JSON.parse(line).geometry.type==='Polygon')||loaded[0]);
const t=context.turf,point=t.pointOnFeature(feature),polygon=t.buffer(point,0.01,{units:'kilometers',steps:8});
const cut=t.intersect(polygon,feature),expected=cut?t.area(cut):0;
assert(expected>0,'Choose an interior point from the real source polygon');
const source=context.veCadastreStatsSource(),hits=[];
assert(source.available);
await source.processPolygon(polygon,t,x=>hits.push(x),()=>{});
const hit=hits.find(x=>x.featureId===String(feature.properties.cadnum));
assert(hit,'The original source parcel must intersect the control polygon');
assert(Math.abs(hit.area-expected)<=Math.max(1e-5,expected*1e-8),'Full geometry intersection area must match');
console.log(JSON.stringify({passed:true,source_ekatte:entry.ekatte,verified_features:entry.count,
  cadastral_identifier:hit.featureId,control_intersection_m2:hit.area,intersections:hits.length,
  incomplete_catalog_rejected:true,corruption_rejected:true}));
