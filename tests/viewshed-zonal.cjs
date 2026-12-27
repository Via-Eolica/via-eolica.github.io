const assert=require("node:assert/strict"),path=require("node:path"),C=require("../viewshed-core.js"),Z=require("../viewshed-zonal-core.js");
const t=require(path.resolve(process.env.TURF_PATH||"vendor/turf.min.js"));
const [minX,minY]=C.project(27.5,43.6),pixel=100,extent={width:4,height:3,minX,minY,maxX:minX+4*pixel,maxY:minY+3*pixel,pixel,cell:73};
const visible=[1,0,0,0,1,1,0,0,0,0,0,0],unknown=[1,2,0,0,0,0,2,0,0,0,0,0],covered=[2,2,1,0,1,1,2,0,1,1,0,0];
const r=Z.raster({extent,visible,unknown,covered},C,t);
const rect=(x0,y0,x1,y1)=>{const a=C.unproject(minX+x0*pixel,minY+y1*pixel),b=C.unproject(minX+x1*pixel,minY+y0*pixel);return t.bboxPolygon([...a,...b]);};
const eq=(a,b)=>assert.ok(Math.abs(a-b)<Math.max(.01,Math.abs(b)*1e-6),a+" != "+b);
assert.deepEqual(r.statistics,{visibleCells:3,screenedCells:3,unknownCells:2});
const full=rect(0,0,4,3);
const hit=r.measure(full);
eq(hit.visible,t.area(rect(0,0,1,2))+t.area(rect(1,1,2,2)));
eq(hit.unknown,t.area(rect(1,0,2,1))+t.area(rect(2,1,3,2)));
eq(hit.screened,t.area(rect(2,0,3,1))+t.area(rect(0,2,2,3)));
eq(hit.total,t.area(full));
const cut=rect(.5,.2,1.5,.8),cr=r.measure(cut);eq(cr.visible,t.area(rect(.5,.2,1,.8)));eq(cr.unknown,t.area(rect(1,.2,1.5,.8)));eq(cr.screened,0);
// Slanted edges are subdivided on the cell grid; spherical line integral is additive.
const triangle=t.polygon([[C.unproject(minX+.1*pixel,minY+.1*pixel),C.unproject(minX+1.9*pixel,minY+.9*pixel),C.unproject(minX+.2*pixel,minY+1.9*pixel),C.unproject(minX+.1*pixel,minY+.1*pixel)]]);
const triHit=r.measure(triangle);eq(triHit.visible+triHit.unknown+triHit.screened,Z.sphericalArea(triangle));
// Hole must not contribute, touching a cell edge does not count, and outside raster is not classified.
const hole=t.polygon([full.geometry.coordinates[0],rect(.1,.1,.4,.4).geometry.coordinates[0].slice().reverse()]);
eq(r.measure(hole).visible,hit.visible-t.area(rect(.1,.1,.4,.4)));eq(r.measure(rect(4,0,5,1)).visible,0);
const multi=t.multiPolygon([rect(.1,.1,.4,.4).geometry.coordinates,rect(1.1,.1,1.4,.4).geometry.coordinates]);eq(r.measure(multi).visible,t.area(rect(.1,.1,.4,.4)));eq(r.measure(multi).unknown,t.area(rect(1.1,.1,1.4,.4)));
(async()=>{
 const shapes=[Object.assign(cut,{properties:{ekatte:"00123",AREA:2000}}),Object.assign(rect(0,2,1,3),{properties:{ekatte:"00456",AREA:1000}}),Object.assign(rect(3,0,4,1),{properties:{ekatte:"00789",AREA:4000}})];
 const lands=[{code:"00123",land:"A",province:"P",provinceKey:"P",municipality:"M",municipalityKey:"M",n:10,a:20000},{code:"00456",land:"B",province:"P",provinceKey:"P",municipality:"M",municipalityKey:"M",n:20,a:30000},{code:"00789",land:"C",province:"P",provinceKey:"P",municipality:"N",municipalityKey:"N",n:30,a:40000}];
 const source={id:"cadastre",basis:"recorded",revision:"fixture",lands,code:f=>f.properties.ekatte,category:()=>({label:"Fixture",color:"#123456"}),scan:async({consume})=>{for(const f of shapes)await consume(f,t.bbox(f));}};
 const out=await Z.calculate({raster:r,source,level:"municipality",t,signal:new AbortController().signal});
 assert.equal(out.rows.length,1);const row=out.rows[0];assert.equal(row.visible_count,1);assert.equal(row.in_radius_count,2);assert.equal(row.unknown_count,1);
 eq(row.total_area_m2,50000);eq(row.visible_basis_m2,2000*cr.visible/cr.total);eq(row.visible_percent,row.visible_basis_m2/50000*100);eq(row.visible_m2,cr.visible);
 const province=await Z.calculate({raster:r,source,level:"province",t});eq(province.rows[0].total_area_m2,90000);eq(province.rows[0].visible_m2,row.visible_m2);
 const land=await Z.calculate({raster:r,source,level:"land",t});assert.equal(land.rows.length,2);
 eq(land.rows.reduce((a,x)=>a+x.visible_m2,0),row.visible_m2);eq(Z.regroup(land,source,'province').rows[0].visible_m2,province.rows[0].visible_m2);eq(Z.regroup(land,source,'province').rows[0].total_area_m2,90000);assert.equal(land.classes.length,1);assert.equal(land.classes[0].color,"#123456");
 source.basis="geometry";const geom=await Z.calculate({raster:r,source,level:"province",t});eq(geom.rows[0].visible_basis_m2,row.visible_m2);
 const abort=new AbortController();abort.abort();await assert.rejects(Z.calculate({raster:r,source,level:"province",t,signal:abort.signal}),{name:"AbortError"});
 console.log("PASS raster rectangle clipping, holes/multipart, visibility precedence, unknown/outside separation, whole-scope denominators, unique object counts, recorded-area prorating and cancellation.");
})().catch(e=>{console.error(e);process.exit(1);});
