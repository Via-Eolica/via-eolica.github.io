const fs=require('fs'),T=require('../_site/vendor/three-0.160.1.min.js'),zlib=require('zlib');
const source=fs.readFileSync('wind-projects.js','utf8');
const read=new Function('three','view','offset',source.slice(source.indexOf('function readTurbineMesh('),source.indexOf('function refineBladeProfiles('))+'\nreturn readTurbineMesh(three,view,offset);');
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
const repair=new Function('three','geometry',source.slice(source.indexOf('function repairBladePaintSurface('),source.indexOf('function makeContactShadow('))+'\nreturn repairBladePaintSurface(three,geometry);');
assert.equal(repair(T,rotor),true,"all three painted airfoils reconstructed");
const p2=rotor.attributes.position,n2=rotor.attributes.normal,c2=rotor.attributes.color,ix2=rotor.index.array;
const key2=i=>[p2.getX(i),p2.getY(i),p2.getZ(i)].map(x=>Math.round(x*100000)).join("/");
const tris=new Set(),edge=new Map(),normalByPoint=new Map(),colorsByPoint=new Map();
for(let i=0;i<p2.count;i++){
 const k=key2(i),n=[n2.getX(i),n2.getY(i),n2.getZ(i)];
 assert.ok(Math.abs(Math.hypot(...n)-1)<1e-5,"unit surface normal");
 if(normalByPoint.has(k))assert.deepEqual(n,normalByPoint.get(k));else normalByPoint.set(k,n);
 const color=c2.getX(i)>2*c2.getY(i)?"red":"white";
 if(!colorsByPoint.has(k))colorsByPoint.set(k,new Set());colorsByPoint.get(k).add(color);
}
let distalFaces=0;
for(let i=0;i<ix2.length;i+=3){
 const ids=[ix2[i],ix2[i+1],ix2[i+2]],keys=ids.map(key2),k=keys.slice().sort().join("|");
 assert.equal(new Set(keys).size,3,"no collapsed triangle");
 assert.ok(!tris.has(k),"no coincident triangle");tris.add(k);
 // All points beyond 34m are on the reconstructed skin (incl. caps).
 if(ids.every(j=>Math.hypot(p2.getX(j),p2.getZ(j))>34)){
   distalFaces++;
   for(let j=0;j<3;j++){const k=[keys[j],keys[(j+1)%3]].sort().join("|");edge.set(k,(edge.get(k)||0)+1);}
 }
}
assert.ok(distalFaces>500);
assert.ok([...edge.values()].every(n=>n<=2),"no overlapping distal faces");
assert.equal([...colorsByPoint.values()].filter(s=>s.size===2).length,3*3*24,"three exact 24-point paint boundaries per blade");
console.log("PASS single painted blade skin, smooth normals and nine intact stripe seams");
const animate=new Function("window","map","solidDisplayed","DETAIL_ZOOM",source.slice(source.indexOf("function animateVisibleRotors("),source.indexOf("function invalidate("))+"\nanimateVisibleRotors();");
let requests=0,mode={wxMode:"3d"},map={getZoom:()=>17,triggerRepaint:()=>requests++};
animate(mode,map,[1],12.5);assert.equal(requests,1);
animate(mode,map,[],12.5);mode.wxMode="2d";animate(mode,map,[1],12.5);assert.equal(requests,1);
assert.ok(source.includes("EXISTING_ROTOR_RPM=14")&&source.includes("PROJECT_ROTOR_RPM=8"));
assert.ok(!source.includes("repaintTimer"));
console.log("PASS direct next-frame repaint, stopped outside visible 3D, unchanged RPM");

const materialCode=source.match(/ghostMaterial=new three\.MeshBasicMaterial\(\{[\s\S]*?\}\);/)[0];
const ghostOpacity=Number(source.match(/GHOST_OPACITY=([.\d]+)/)[1]);
const ghostMat=new Function("three","GHOST_OPACITY","let ghostMaterial;"+materialCode+"return ghostMaterial;")(T,ghostOpacity);
assert.equal(ghostMat.isMeshBasicMaterial,true,"ghost material does not respond to lighting or specular highlights");
assert.equal(ghostMat.transparent,true);
assert.equal(ghostMat.opacity,.34);
assert.equal(ghostMat.depthWrite,false);
assert.equal(ghostMat.toneMapped,false);
ghostMat.dispose();
console.log("PASS ghost matte transparency, no reflective material");

const modelContext={document:{readyState:"loading",addEventListener(){}}};
require("vm").runInNewContext(source.replace(/\}\)\(\);\s*$/,"globalThis.test={mitsubishiGeometry,shadowShape};})();"),modelContext);
const offset=new T.Vector3(0,-1.15,0).applyMatrix4(new T.Matrix4().makeRotationX(-5*Math.PI/180));
const original={hub:new T.Vector3(view.getInt16(0,true)/200,view.getInt16(2,true)/200,view.getInt16(4,true)/200),body:body.geometry,rotor};
const mwt=modelContext.test.mitsubishiGeometry(T,original,offset);
const mp=mwt.body.attributes.position,mr=mwt.rotor.attributes.position;
const near=(a,b)=>assert.ok(Math.abs(a-b)<.00001,`${a} != ${b}`);
near(mwt.hub.clone().add(offset).z,69);
let radius=0,baseRadius=0,topRadius=0;
for(let i=0;i<mp.count;i++){
 if(mp.getZ(i)===0)baseRadius=Math.max(baseRadius,Math.hypot(mp.getX(i),mp.getY(i)));
 if(Math.abs(mp.getZ(i)-67.6)<.00001)topRadius=Math.max(topRadius,Math.hypot(mp.getX(i),mp.getY(i)));
}
for(let i=0;i<mr.count;i++)radius=Math.max(radius,Math.hypot(mr.getX(i),mr.getZ(i)));
near(baseRadius,2);near(topRadius,1.25);near(radius,30.7);
assert.notEqual(mwt.rotor,original.rotor);
assert.deepEqual(original.rotor.attributes.position.array,p2.array);
for(const g of [mwt.body,mwt.rotor]){
 assert.ok(g.boundingSphere.radius>0);
 assert.ok(g.attributes.normal.array.every(Number.isFinite));
 assert.equal(g.attributes.color.count,g.attributes.position.count);
}
console.log("PASS MWT-1000A: 69m hub, 61.4m rotor, 4m/2.5m tower");
