const assert=require("node:assert/strict");
const c=require("../camera-look.js");
assert.ok(c.SKY_MAX>120);
const eye=[.58,.37,.00001],dist=.0001;
for(const pitch of [0,45,80,89,90,91,115,150]){
 const d=c.direction(pitch,77);
 assert.ok(Math.abs(Math.hypot(...d)-1)<1e-12);
 const target=c.offset(eye,dist,pitch,77);
 const back=c.offset(target,-dist,pitch,77);
 assert.ok(back.every((v,i)=>Math.abs(v-eye[i])<1e-12));
 const near=c.dolly(eye,dist,.6,pitch,77);
 const far=c.dolly(near.eye,near.distance,-.6,pitch,77);
 assert.ok(far.eye.every((v,i)=>Math.abs(v-eye[i])<1e-12));
 assert.ok(Math.abs(far.distance-dist)<1e-12);
 if(pitch>90)assert.ok(target[2]>eye[2],"look direction above eye");
}
assert.notDeepEqual(c.panEye(eye,40,30,1e-7,75),eye);
console.log("PASS free-eye rotation, reversible dolly and horizontal pan across the horizon");
