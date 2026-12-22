const assert=require("node:assert/strict");
const chm=require("../canopy-height.js");
assert.equal(chm.quad(3,5,3),"213");
assert.equal(chm.urlFor(10,3,5),"https://data.source.coop/tge-labs/meta-chm-v2/chm/0000000213.tif");
assert.equal(chm.urlFor(17,3*128,5*128),chm.urlFor(10,3,5));
assert.match(chm.urlFor(9,0,0),/overview/);
assert.equal(chm.valid(0),false);assert.equal(chm.valid(255),false);assert.equal(chm.valid(14),true);
assert.equal(chm.color(1),"#b8d78a");assert.equal(chm.color(35),"#103d32");
const viewport=[23.31,42.68,23.32,42.69],centre={lng:23.315,lat:42.685};
const area=chm.detailArea(viewport,centre,true);
assert.equal(area[2]-area[0],192);
assert.equal(area[3]-area[1],192);
const tiles=chm.nativeTiles(area);
assert.ok(tiles.length>0&&tiles.length<=4);
assert.equal(chm.detailArea([0,0,1,1],centre,false),null);

const origin=[100,200],resolution=[1.25,-1.25];
const pixelWindow=chm.nativeWindow([101,197,104,199],origin,resolution,10,10);
assert.deepEqual(pixelWindow,[1,1,3,2]);
assert.deepEqual(chm.nativeSamples([2,12],pixelWindow,origin,resolution,255),
 [[101.875,198.125,2],[103.125,198.125,12]]);
assert.deepEqual(chm.nativeSamples([0,255,12,2],[0,0,2,2],origin,resolution,12),
 [[101.875,198.125,2]]);
// Adjacent view bounds partition the grid even when the boundary hits a centre.
const left=chm.nativeWindow([100,195,101.875,200],origin,resolution,10,10);
const right=chm.nativeWindow([101.875,195,105,200],origin,resolution,10,10);
assert.equal(left[2],right[0]);
assert.equal(left[2],1);
console.log("CHM quadkeys, bounded native windows, source centres, NoData, and heights OK");
