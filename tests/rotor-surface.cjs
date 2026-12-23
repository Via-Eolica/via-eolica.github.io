const fs=require('fs'),T=require('../_site/vendor/three-0.160.1.min.js'),zlib=require('zlib');
const source=fs.readFileSync('wind-projects.js','utf8');
const read=new Function('three','view','offset',source.slice(source.indexOf('function readTurbineMesh('),source.indexOf('// Refine the original airfoil'))+'\nreturn readTurbineMesh(three,view,offset);');
const refine=new Function('three','geometry',source.slice(source.indexOf('function refineBladeProfiles('),source.indexOf('function makeContactShadow('))+'\nrefineBladeProfiles(three,geometry);');
const s=source.slice(source.indexOf('const TURBINE_MODEL=[')).match(/const TURBINE_MODEL=(\[[\s\S]*?\])\.join\("?"?"?\);/);
let b64;
if(s)b64=eval(s[1]).join('');else {const a=source.split('const TURBINE_MODEL=')[1];b64=a.slice(0,a.indexOf(';')).match(/"[A-Za-z0-9+/=]+"/g).map(s=>s.slice(1,-1)).join('');}
const raw=zlib.gunzipSync(Buffer.from(b64,'base64'));
const view=new DataView(raw.buffer,raw.byteOffset,raw.byteLength);
const body=read(T,view,6),rotor=read(T,view,body.nextOffset).geometry;
const n=rotor.attributes.normal.array.slice(),p=rotor.attributes.position.array.slice(),c=rotor.attributes.color.array.slice();
refine(T,rotor);
const fix=new Function('three','geometry',source.slice(source.indexOf('function removeRotorDoubleFaces('),source.indexOf('function makeContactShadow('))+'\nremoveRotorDoubleFaces(three,geometry);');
const before=rotor.index.count;
fix(T,rotor);
const assert=require("node:assert/strict"),pa=rotor.attributes.position,na=rotor.attributes.normal,ix=rotor.index.array;
const key=i=>[pa.getX(i),pa.getY(i),pa.getZ(i)].map(x=>Math.round(x*100000)).join("/");
const faces=new Set(),norms=new Map();
for(let i=0;i<ix.length;i+=3){const k=[ix[i],ix[i+1],ix[i+2]].map(key).sort().join("|");assert.ok(!faces.has(k),"coincident face");faces.add(k);}
for(let i=0;i<pa.count;i++){const a=[na.getX(i),na.getY(i),na.getZ(i)],k=key(i);assert.ok(Math.abs(Math.hypot(...a)-1)<1e-5);if(norms.has(k))assert.deepEqual(a,norms.get(k));else norms.set(k,a);}
assert.ok(ix.length/3<before/3*.6&&ix.length/3>before/3*.5);
console.log("PASS rotor duplicate faces removed",before/3,"→",ix.length/3,"same-position normals agree");
