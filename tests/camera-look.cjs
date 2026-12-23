const assert=require("node:assert/strict");
const c=require("../camera-look.js");
assert.equal(c.NORMAL_MAX,85);
assert.ok(c.SKY_MAX>90);
const close=(a,b)=>a.forEach((v,i)=>assert.ok(Math.abs(v-b[i])<1e-12));
const target=[.57,.36,.0002],r=.00001;
for(const pitch of [0,60,85,90,100,120])for(const bearing of [0,90,-45,180]){
 const eye=c.eyeFromTarget(target,r,pitch,bearing);
 close(c.targetFromEye(eye,r,pitch,bearing),target);
 const forward=c.direction(pitch,bearing);
 assert.ok(Math.abs(Math.hypot(...forward)-1)<1e-12);
 if(pitch>90)assert.ok(forward[2]>0);
 if(pitch<90)assert.ok(forward[2]<0);
}
const eye=c.eyeFromTarget(target,r,85,0);
const up=c.targetFromEye(eye,r,120,0);
assert.ok(up[2]>eye[2]&&up[2]>target[2]);
close(c.eyeFromTarget(up,r,120,0),eye);
console.log("PASS upward camera geometry and stable eye position");
