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
console.log("CHM geometry, native centroids, LOD coverage/density and heights OK");
