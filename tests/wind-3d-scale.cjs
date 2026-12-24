/* Verify model dimensions against the embedded mesh and the source's heights. */
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const zlib=require("node:zlib");
const source=fs.readFileSync(path.resolve(__dirname,"../wind-projects.js"),"utf8");
const ctx={document:{readyState:"loading",addEventListener(){}},Buffer};
vm.runInNewContext(source.replace(/\}\)\(\);\s*$/,"globalThis.test={modelTipHeight,turbineModelScale,turbineModelDimensions,shadowShape,TURBINE_MODEL};})();"),ctx);
const {modelTipHeight,turbineModelScale,turbineModelDimensions,shadowShape,TURBINE_MODEL}=ctx.test;
const bytes=zlib.gunzipSync(Buffer.from(TURBINE_MODEL,"base64"));
const hub={x:bytes.readInt16LE(0)/200,y:bytes.readInt16LE(2)/200,z:bytes.readInt16LE(4)/200};
let offset=6;
function mesh(){
 const count=bytes.readUInt16LE(offset),faces=bytes.readUInt16LE(offset+2),base=offset+4;
 const get=(i,axis)=>bytes.readInt16LE(base+i*12+axis*2)/200;
 const pos={count,getX:i=>get(i,0),getY:i=>get(i,1),getZ:i=>get(i,2)};
 offset=base+count*12+faces*6;
 return {getAttribute:()=>pos};
}
const geometry={hub,body:mesh(),rotor:mesh()};
assert.equal(offset,bytes.length);
const tip=modelTipHeight(geometry);
// Independently sample all rotor angles to verify the maximum tip elevation.
let sampled=0;
const blade=geometry.rotor.getAttribute("position"),tilt=-5*Math.PI/180;
for(let i=0;i<blade.count;i++){
 for(let deg=0;deg<360;deg++){
  const angle=deg*Math.PI/180;
  const z=-Math.sin(angle)*blade.getX(i)+Math.cos(angle)*blade.getZ(i);
  sampled=Math.max(sampled,hub.z+(blade.getY(i)-1.15)*Math.sin(tilt)+z*Math.cos(tilt));
 }
}
assert.ok(Math.abs(tip-sampled)<0.003,`tip ${tip}, sampled ${sampled}`);
assert.ok(tip>149&&tip<155);
for(const h of [99.7,123,125,130,150]){
 const ratio=turbineModelScale({properties:{k:"turbine",height_m:h}},tip);
 assert.ok(Math.abs(tip*ratio-h)<1e-10);
 assert.ok(ratio>0);
 console.log("PASS tip-height",h,"m; scale",ratio.toFixed(5));
}
assert.equal(turbineModelScale({properties:{project_id:"demo"}},tip),1,"project scale unchanged");
for(const invalid of [null,undefined,0,-1,"invalid"]){
 assert.ok(Math.abs(turbineModelScale({properties:{k:"turbine",height_m:invalid}},tip)*tip-125)<1e-10);
}
console.log("PASS model dimensions, project scale and source-typical fallback; unscaled height:",tip.toFixed(3),"m");

const sh=shadowShape(geometry),offsetZ=1.15*Math.sin(5*Math.PI/180);
for(const [farm_code,hubHeight,diameter] of [["stnikola",105,90],["kaliakra",69,61.4],["suvorovo",80,90],["kardam",79,88]]){
 const d=turbineModelDimensions({properties:{k:"turbine",farm_code,height_m:hubHeight+diameter/2}},tip,sh,offsetZ);
 assert.ok(Math.abs(2*sh.radius*d.rotor-diameter)<1e-8);
 assert.ok(Math.abs(sh.hub.z*d.vertical+offsetZ*d.rotor-hubHeight)<1e-8);
 console.log("PASS",farm_code,hubHeight,diameter);
}
const p=turbineModelDimensions({properties:{project_id:"demo"}},tip,sh,offsetZ);
assert.equal(p.rotor,1);assert.equal(p.vertical,1);
