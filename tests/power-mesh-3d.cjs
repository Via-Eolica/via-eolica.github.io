const assert=require("node:assert/strict"),P=require("../power-mesh-3d.js");
const result={vertices:[],indices:[]},a={x:0,y:0,z:30},b={x:180,y:40,z:32},r=.1,sag=6;
assert.ok(P.appendWire(result,a,b,r,sag,24));
assert.equal(result.vertices.length/3,25*6+2);assert.equal(result.indices.length/3,24*12+12);
assert.ok(result.indices.every(i=>i>=0&&i<result.vertices.length/3));
for(let j=0;j<=24;j++){
 const t=j/24,center=[a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,a.z+(b.z-a.z)*t-4*sag*t*(1-t)];
 const sum=[0,0,0];for(let i=0;i<6;i++)for(let k=0;k<3;k++)sum[k]+=result.vertices[(j*6+i)*3+k]/6;
 for(let k=0;k<3;k++)assert.ok(Math.abs(center[k]-sum[k])<1e-9);
 for(let i=0;i<6;i++)assert.ok(Math.abs(Math.hypot(...center.map((v,k)=>result.vertices[(j*6+i)*3+k]-v))-r)<1e-9);
}
assert.ok(!P.appendWire({vertices:[],indices:[]},a,a,r,0));
assert.equal(P.cellKey(-.001,.001,.1),"-1/0");
const merc=1/29200000;
for(let z=13;z<17;z+=.25)for(let pitch of [0,57,79])for(let s of [1,5,20,50]){
 const n=P.sagSegments(s*merc,z,pitch);assert.ok(n>=4&&n<=24);
 if(n<24)assert.ok(s*merc*512*2**Math.ceil(z)*(pitch>65?8:4)/(n*n)<=.20+1e-10);
}
assert.equal(P.sagSegments(sag*merc,17,60),24);
console.log("PASS exact parabolic conductor positions, original radius, shared capped rings, bounded screen-space sag error and close-range detail.");