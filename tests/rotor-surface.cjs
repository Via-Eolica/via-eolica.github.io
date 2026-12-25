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

const ctx={document:{readyState:"loading",addEventListener(){}},VeViewshedCore:require("../viewshed-core.js")};
require("vm").runInNewContext(source.replace(/\}\)\(\);\s*$/,"globalThis.test={kaliakraTower,shadowShape};})();"),ctx);
const originalBody=body.geometry,oldHub=new T.Vector3(view.getInt16(0,true)/200,view.getInt16(2,true)/200,view.getInt16(4,true)/200);
const shape=ctx.test.shadowShape({hub:oldHub,body:originalBody,rotor});
const tuned=ctx.test.kaliakraTower(T,{body:originalBody},shape),bp=tuned.body.attributes.position,op=originalBody.attributes.position;
const k=61.4/(2*shape.radius);
let base=0,top=0,neck=0;
assert.equal(bp.count,2387);
for(let i=0;i<bp.count;i++){
 if(i<2043){
   assert.equal(bp.getX(i),op.getX(i));assert.equal(bp.getY(i),op.getY(i));assert.equal(bp.getZ(i),op.getZ(i));continue;
 }
 if(i<op.count&&Math.abs(op.getZ(i)-99.525)>.001)assert.equal(bp.getZ(i),op.getZ(i));
 const r=Math.hypot(bp.getX(i),bp.getY(i))*k;
 if(Math.abs(bp.getZ(i)-.975)<.001)base=Math.max(base,r);
 if(Math.abs(bp.getZ(i)-97.55)<.001)top=Math.max(top,r);
 if(Math.abs(bp.getZ(i)-99.525)<.001)neck=Math.max(neck,r);
}
assert.ok(Math.abs(base-2)<1e-5&&Math.abs(top-1.25)<1e-5&&Math.abs(neck-1)<1e-5);
assert.ok(tuned.body.attributes.normal.array.every(Number.isFinite));
assert.deepEqual(tuned.body.index.array.slice(0,originalBody.index.count),originalBody.index.array);
assert.deepEqual(tuned.body.attributes.color.array.slice(0,originalBody.attributes.color.array.length),originalBody.attributes.color.array);
assert.notEqual(bp,op);
assert.ok(Math.abs(2*k*tuned.radii[0]-4)<1e-8&&Math.abs(2*k*tuned.radii[1]-2.5)<1e-8);
const shell=originalBody.clone(),shellFaces=[];
const all=originalBody.index.array;
for(let i=0;i<all.length;i+=3)if(all[i]<2043&&all[i+1]<2043&&all[i+2]<2043)shellFaces.push(all[i],all[i+1],all[i+2]);
shell.setIndex(shellFaces);shell.computeBoundingSphere();
const mat=new T.MeshBasicMaterial({side:T.DoubleSide}),mesh=new T.Mesh(shell,mat);
mesh.updateMatrixWorld(true);
const ray=new T.Raycaster();
for(let i=0;i<144;i++){
 const a=i/144*Math.PI*2;
 ray.set(new T.Vector3(neck/k*Math.cos(a),neck/k*Math.sin(a),90),new T.Vector3(0,0,1));
 const points=ray.intersectObject(mesh).map(h=>h.point.z);
 assert.ok(points.length>=2&&Math.min(...points)<99.525&&Math.max(...points)>99.525,"neck contained within nacelle");
}
mat.dispose();shell.dispose();
console.log("PASS 4m / 2.5m tower; 2m neck ends inside unchanged nacelle");
