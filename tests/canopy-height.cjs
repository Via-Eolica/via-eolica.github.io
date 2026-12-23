const assert=require("node:assert/strict");
const chm=require("../canopy-height.js");
assert.equal(chm.quad(3,5,3),"213");
assert.equal(chm.urlFor(10,3,5),"https://data.source.coop/tge-labs/meta-chm-v2/chm/0000000213.tif");
assert.equal(chm.urlFor(17,3*128,5*128),chm.urlFor(10,3,5));
assert.match(chm.urlFor(9,0,0),/overview/);
assert.equal(chm.valid(0),false);assert.equal(chm.valid(255),false);assert.equal(chm.valid(14),true);
assert.equal(chm.color(1),"#b8d78a");assert.equal(chm.color(35),"#103d32");
const list=chm.tilesFor([23.31,42.68,23.32,42.69],19);
assert.ok(list.length>0&&list.length<=32);
assert.deepEqual(chm.tilesFor([0,0,1,1],19),[]);
const near=chm.tilesFor([23.31,42.68,23.31008,42.68008],21);
assert.ok(near.length&&near.every(tile=>tile[0]===20));
const [z,x,y]=list[0],samples=chm.samplePoints([0,2,12,255],z,x,y,2);
assert.equal(samples.length,2);
assert.deepEqual(samples.map(p=>p.height),[2,12]);
assert.ok(samples.every(p=>!p.native&&p.coordinates.length===2));
// Test the exact native GeoTIFF pixel centres (including half-cell offset).
const [w,s,e,n]=chm.tileBounds(...near[0]);
const origin=[w,n],res=[1.25,-1.25];
const left=chm.nativeWindow([w,n-2.5,w+2.5,n],origin,res,10,10);
const right=chm.nativeWindow([w+2.5,n-2.5,w+5,n],origin,res,10,10);
assert.deepEqual(left,[0,0,2,2]);assert.deepEqual(right,[2,0,4,2]);
const points=chm.nativePoints([0,2,12,255],left,origin,res);
assert.deepEqual(points.map(p=>p.height),[2,12]);
assert.ok(points.every(p=>p.native));
const R=20037508.342789244;
const project=([lng,lat])=>[lng*R/180,Math.asinh(Math.tan(lat*Math.PI/180))*R/Math.PI];
for(const [i,p] of points.entries()){
 const [px,py]=project(p.coordinates);
 assert.ok(Math.abs(px-(origin[0]+(i===0?1.5:.5)*res[0]))<1e-6);
 assert.ok(Math.abs(py-(origin[1]+(i===0?.5:1.5)*res[1]))<1e-6);
}
for (const h of [1,2,4,5,10,20,45,254]){
 const d=chm.vegetationDimensions(h,.9);
 assert.equal(d.shrub,h<5);
 assert.ok(Math.abs(d.crownCenter+d.crownHeight/2-h)<1e-10);
 assert.ok(d.trunkHeight<=h&&d.crownWidth>0);
 assert.equal(d.trunkHeight===0,h<5);
}
// Coarse LOD estimates cover from its subpixels, not only the middle pixel.
// One fully vegetated cell, one quarter-covered cell, half-covered cell, one empty cell.
const cover=chm.aggregatePoints([
  5,10,0,0,
  15,20,0,8,
  1,0,0,255,
  3,0,0,0
],z,x,y,2,2);
assert.deepEqual(cover.map(p=>p.coverage),[1,.25,.5]);
assert.deepEqual(cover.map(p=>p.height),[10,8,1]);
const split=chm.expandForestCells(cover);
// Preserve the horizontal area estimated from positive source subsamples,
// while using each occupied quadrant's own observed height.
const rawArea=cover.reduce((s,p)=>s+p.coverage*p.spacing**2,0);
const splitArea=split.reduce((s,p)=>s+p.coverage*p.spacing**2,0);
assert.ok(Math.abs(rawArea-splitArea)/rawArea<.0005);
assert.ok(split.length>cover.length);
assert.ok(split.every(p=>p.height>=1&&p.height<=254));
const sparse=cover[1].forestParts;
assert.equal(sparse.length,1);
assert.equal(sparse[0].height,8);
assert.equal(sparse[0].coverage,1);
assert.ok(sparse[0].spacing<cover[1].spacing);

assert.equal(chm.aggregatePoints(Array(16).fill(0),z,x,y,2,2).length,0);
assert.throws(()=>chm.aggregatePoints([1],z,x,y,2,2),/grid/);
for (const h of [2,10,30]){
 const dense=chm.vegetationDimensions(h,8,1),zoomedOut=chm.vegetationDimensions(h,32,1);
 assert.ok(Math.abs(dense.crownWidth/8-Math.SQRT2)<1e-10);
 assert.ok(Math.abs(zoomedOut.crownWidth/dense.crownWidth-4)<1e-10);
 const sparse=chm.vegetationDimensions(h,32,.25);
 assert.ok(sparse.crownWidth<zoomedOut.crownWidth);
 assert.equal(zoomedOut.crownCenter+zoomedOut.crownHeight/2,h);
 assert.equal(sparse.crownHeight,zoomedOut.crownHeight);
}
assert.equal(chm.MIN_3D_ZOOM,12.5);
// Check procedural forms: deterministic variety, valid geometry and exact heights.
const seen=new Set(),hues=new Set(),shrubKinds=new Set();
for(let row=0;row<20;row++)for(let col=0;col<20;col++){
 const p={coordinates:[23.31+col*.00091,42.68+row*.00083],height:18,spacing:.9,native:true};
 const a=chm.vegetationAppearance(p);
 assert.ok(["broad","open","upright"].includes(a.kind));
 assert.ok(["broad","open","upright"].includes(chm.vegetationAppearance({...p,leafType:1}).kind));
 assert.ok(["conical","spire"].includes(chm.vegetationAppearance({...p,leafType:2}).kind));
 assert.equal(chm.vegetationAppearance({...p,height:2,leafType:2}).kind,"shrub-conifer");
 assert.match(chm.vegetationAppearance({...p,spacing:22,coverage:.75,leafType:2}).kind,/^grove-conifer-/);
 assert.deepEqual(a,chm.vegetationAppearance(p));seen.add(a.kind);hues.add(a.foliage);
 const nd=chm.modelDimensions(p.height,p.spacing,undefined,a);
 assert.ok(Math.abs(nd.crownCenter+nd.crownHeight/2-p.height)<1e-10);
 const shrub=chm.vegetationAppearance({...p,height:2});
 shrubKinds.add(shrub.kind);
 assert.ok(shrub.kind.startsWith("shrub"));
 const aggregated={...p,spacing:22,coverage:.75,native:false};
 const ag=chm.vegetationAppearance(aggregated);
 assert.ok(chm.isGrove(ag.kind));
 const md=chm.modelDimensions(18,22,.75,ag);
 assert.ok(Math.abs(md.crownWidth-22*Math.sqrt(.75)*1.08)<1e-10);
 assert.equal(md.crownCenter+md.crownHeight/2,18);
 assert.ok(Math.abs(ag.angle/(Math.PI/2)-Math.round(ag.angle/(Math.PI/2)))<1e-10);
 const tiny={...p,spacing:8,coverage:.0625};
 assert.ok(!chm.isGrove(chm.vegetationAppearance(tiny).kind));
}
assert.ok(seen.size===3&&hues.size>=8);assert.equal(shrubKinds.size,2);
for(const kind of Object.keys(chm.FORMS)){
 const crown=chm.crownMeshData(kind);
 assert.ok(crown.positions.length>0&&crown.indices.length>0);
 assert.equal(crown.positions.length,crown.colors.length);
 assert.ok(crown.positions.every(Number.isFinite)&&crown.colors.every(Number.isFinite));
 assert.ok(crown.indices.every(i=>Number.isInteger(i)&&i>=0&&i<crown.positions.length/3));
 assert.equal(crown.indices.length%3,0);
 // Full legacy geometry is no longer used for rendering. Check the actual
   // lightweight geometry for every possible appearance instead.
   const fast=chm.fastCrownMeshData(chm.fastKind(kind)),woodFast=chm.fastWoodMeshData(chm.fastKind(kind));
   assert.ok(fast.positions.length>0&&fast.indices.length>0);
   assert.ok(fast.indices.length/3+woodFast.indices.length/3<=64,"runtime mesh budget: "+kind);
   assert.ok(fast.positions.every(Number.isFinite));
   assert.ok(fast.indices.every(i=>i>=0&&i<fast.positions.length/3));
   for(let axis=0;axis<3;axis++){
     const coords=fast.positions.filter((_,i)=>i%3===axis);
     assert.ok(Math.abs(Math.max(...coords)-.5)<1e-10&&Math.abs(Math.min(...coords)+.5)<1e-10);
   }
 for(let axis=0;axis<3;axis++){
   const coords=crown.positions.filter((_,i)=>i%3===axis);
   assert.ok(Math.abs(Math.max(...coords)-.5)<1e-10&&Math.abs(Math.min(...coords)+.5)<1e-10);
 }
 const wood=chm.woodyMeshData(kind);
 assert.equal(wood.positions.length,wood.colors.length);
 assert.ok(wood.positions.every(Number.isFinite));
 assert.ok(wood.indices.every(i=>Number.isInteger(i)&&i>=0&&i<wood.positions.length/3));
 assert.ok(wood.positions.filter((_,i)=>i%3===2).every(z=>z>=0&&z<=1));
 if(chm.isGrove(kind)){
   const grove=chm.groveLayout(kind);
   const [,type,n]=kind.split("-");
   assert.equal(grove.length,Number(n)**2);
   assert.ok(new Set(grove.map(p=>p.top)).size>1);
   assert.ok(new Set(grove.map(p=>p.tone)).size>1);
   if(Number(n)===5||type==="shrub")assert.equal(wood.positions.length,0);
   else assert.ok(wood.positions.length>0);
 }else assert.ok(wood.positions.length>0);
}
// DLT parent grid and coordinate-to-class mapping (including unknown values).
const leaf=chm.leafTile(20,592128,387200);
assert.deepEqual(leaf,[15,18504,12100,128]);
assert.deepEqual(chm.leafTile(14,123,321),[14,123,321,256]);
const request=new URL(chm.leafUrl(...leaf));
assert.equal(request.searchParams.get("bbox"),chm.tileBounds(...leaf).join(","));
assert.equal(request.searchParams.get("interpolation"),"RSP_NearestNeighbor");
assert.equal(request.searchParams.get("format"),"tiff");
const grid={tile:[z,x,y,2],values:[1,2,255,0]};
const [gw,gs,ge,gn]=chm.tileBounds(z,x,y);
const inv=(x,y)=>[x/R*180,180/Math.PI*Math.atan(Math.sinh(y/R*Math.PI))];
const coord=(u,v)=>inv(gw+(ge-gw)*u,gn-(gn-gs)*v);
assert.equal(chm.leafTypeAt(grid,coord(.25,.25)),1);
assert.equal(chm.leafTypeAt(grid,coord(.75,.25)),2);
assert.equal(chm.leafTypeAt(grid,coord(.25,.75)),0);
assert.equal(chm.leafTypeAt(grid,coord(.75,.75)),0);
assert.equal(chm.leafTypeAt(grid,coord(1.25,.25)),0);
assert.equal(chm.leafTypeAt(null,coord(.25,.25)),0);
// Farther LOD scales up the number of crowns, not just the envelope.
const p={coordinates:[23.31,42.68],height:20,coverage:1,leafType:1,native:false};
const widths=[7,18,55];
const sizes=widths.map(spacing=>chm.groveLayout(chm.vegetationAppearance({...p,spacing}).kind).length);
assert.deepEqual(sizes,[4,9,25]);
for(let i=0;i<widths.length;i++){
 const a=chm.vegetationAppearance({...p,spacing:widths[i]});
 const dims=chm.modelDimensions(p.height,widths[i],1,a);
 assert.ok(dims.crownWidth/Math.sqrt(sizes[i])<widths[i]);
 assert.equal(dims.crownCenter+dims.crownHeight/2,p.height);
}
const dense=chm.modelDimensions(20,40,1,chm.vegetationAppearance({...p,spacing:40}));
assert.equal(dense.crownWidth,40*1.08);
console.log("CHM native centroids, sparse canopy gaps, adaptive fine-crown LOD, height, DLT and bounded meshes OK");


// Near-horizon views use a bounded local eye footprint rather than the
// virtually infinite ground intersection. Keep real centers and finite bounds.
for(const bearing of [0,90,180,270]){
 const bounds=chm.localVegetationBounds([25,42.7],1e8,bearing);
 assert.ok(bounds.every(Number.isFinite));
 assert.ok(bounds[2]-bounds[0]<.15&&bounds[3]-bounds[1]<.12);
 assert.ok(bounds[0]<25&&bounds[2]>25&&bounds[1]<42.7&&bounds[3]>42.7);
 assert.ok(chm.tilesFor(bounds,15).length<=20);
}
assert.deepEqual(chm.tilesFor([NaN,42,25,43],14),[]);
const population=Array.from({length:25000},(_,i)=>i);
const selected=chm.sampleEvenly(population,2000);
assert.equal(selected.length,2000);assert.equal(new Set(selected).size,2000);
assert.ok(selected[0]<20&&selected.at(-1)>24980);
assert.deepEqual(chm.sampleEvenly([1,2],20),[1,2]);
console.log("PASS bounded horizon tile footprint and representative sample budget");

const individual=Array.from({length:4000},(_,i)=>({coordinates:[25+(i%80)*.00001,42.7+Math.floor(i/80)*.00001],height:3+i%20,spacing:1,native:true,leafType:i%2+1}));
const coarsened=chm.spatialLOD(individual,300);
assert.ok(coarsened.length>0&&coarsened.length<=300);
assert.ok(coarsened.every(p=>p.height>=3&&p.height<=22&&p.coverage>0&&p.coverage<=1));
assert.equal(chm.spatialLOD(individual.slice(0,20),300).length,20);
assert.equal(chm.MOBILE_TRIANGLES,260000);
assert.equal(chm.DESKTOP_TRIANGLES,600000);
console.log("PASS lightweight 3D silhouettes, spatial aggregation, and device GPU limits");
const wide={coordinates:[28.45,43.4],height:12,spacing:100,coverage:1,leafType:1};
const compact=chm.individualModel(wide);
assert.ok(!chm.isGrove(compact.a.kind));
assert.ok(compact.d.crownWidth<wide.height&&Math.abs(compact.d.crownCenter+compact.d.crownHeight/2-wide.height)<1e-10);
const shrubs=chm.individualModel({...wide,height:2});
assert.ok(shrubs.d.crownWidth<5);
const representatives=chm.representativeSamples(individual,300);
assert.ok(representatives.length<=300&&representatives.length>0&&representatives.every(p=>individual.includes(p)));
console.log("PASS individual compact plants rather than enlarged square cells");
const frontTiles=chm.cameraTiles([28.45,43.4],16.4,0,800);
assert.ok(frontTiles.length>0&&frontTiles.length<=20&&frontTiles.every(t=>t[0]===17));
assert.ok(chm.cameraTiles([28.45,43.4],20,0,40).every(t=>t[0]===20));
assert.deepEqual(chm.cameraTiles([0,0],16,0,400),[]);
console.log("PASS local near-horizon high detail tile selection");
