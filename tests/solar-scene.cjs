const assert=require("node:assert/strict");
const {sunPosition,shadowProjection}=require("../solar-scene.js");
const at=(s,lng=28.45,lat=43.4)=>sunPosition(new Date(s),lng,lat);
const winter=at("2026-12-23T10:00:00Z");
const summer=at("2026-06-21T10:00:00Z");
assert.ok(winter.elevation>20&&winter.elevation<25);
assert.ok(summer.elevation>68&&summer.elevation<72);
assert.ok(winter.azimuth>173&&winter.azimuth<187);
const dawn=at("2026-06-21T05:00:00Z"),dusk=at("2026-06-21T16:00:00Z");
assert.ok(dawn.east>0&&dusk.east<0&&dawn.up>0&&dusk.up>0);
assert.ok(at("2026-12-23T00:00:00Z").elevation<0);
for(const s of [winter,summer,dawn,dusk]){
 const p=shadowProjection(s);
 assert.ok(Math.abs(Math.hypot(s.east,s.south,s.up)-1)<1e-10);
 assert.ok(Math.abs(p[8])<1e-10);
 assert.ok(Math.abs(p[2]/p[5]-s.east/s.south)<1e-10);
 assert.ok(Math.abs(Math.hypot(p[2],p[5])-1/Math.tan(s.elevation*Math.PI/180))<1e-10);
}
assert.ok(Math.hypot(...[shadowProjection(winter)[2],shadowProjection(winter)[5]])>Math.hypot(...[shadowProjection(summer)[2],shadowProjection(summer)[5]]));
assert.equal(shadowProjection(at("2026-12-23T00:00:00Z")),null);
const gx=.1,gy=-.2,p=shadowProjection(summer,gx,gy),v=[2,3,100],r=[0,1,2].map(i=>p.slice(i*3,i*3+3).reduce((a,b,j)=>a+b*v[j],0));
assert.ok(Math.abs(r[2]-gx*r[0]-gy*r[1])<1e-8);
console.log("PASS solar direction, seasonal shadow lengths, nighttime and sloped-ground projection");
