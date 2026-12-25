'use strict';
const assert=require('node:assert/strict'),C=require('../viewshed-core.js'),H=require('../viewshed-chm.js');
const unit=C.WORLD/2**13,p={z:13,x0:7,x1:8,y0:7,y1:8,unit};
const chunks=H.chunks(p);
assert.equal(chunks.length,4);assert.equal(new Set(chunks.map(x=>x.url)).size,4);
assert.ok(chunks.every(x=>x.width===256&&x.height===256&&x.bbox[0]<x.bbox[2]&&x.bbox[1]<x.bbox[3]));
assert.equal(H.normalize(0),0);assert.equal(H.normalize(255),255);assert.equal(H.normalize(-1),255);assert.equal(H.normalize(NaN),255);assert.equal(H.normalize(30),30);
(async()=>{
 const GT={fromUrl:async url=>({readRasters:async ({width,height})=>{
   const i=chunks.findIndex(x=>x.url===url);
   if(i===2)throw Error('test missing COG');
   return new Uint8Array(width*height).fill(i===0?0:i===1?20:255);
 }})};
 const mosaic=await H.load(p,GT);
 assert.equal(mosaic.failed,1);assert.equal(mosaic.positive,256**2);assert.equal(mosaic.zero,256**2);assert.equal(mosaic.missing,2*256**2);
 assert.equal(mosaic.sample(7.5*unit,7.5*unit),0);
 assert.equal(mosaic.sample(8.5*unit,7.5*unit),20);
 assert.ok(Number.isNaN(mosaic.sample(7.5*unit,8.5*unit)));
 assert.ok(Number.isNaN(mosaic.sample(8.5*unit,8.5*unit)));
 await assert.rejects(()=>H.load(p,{fromUrl:async()=>{throw Error('no data');}}),/CHM_UNAVAILABLE/);
 console.log('PASS: z10 COG alignment, nearest sample, zero, invalid values and unavailable coverage');
})().catch(err=>{console.error(err);process.exitCode=1;});
