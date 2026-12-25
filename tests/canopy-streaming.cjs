const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const C=require('../canopy-landscape-core.js');
const box=[28.4497,43.3997,28.4503,43.4003],focus=[28.45,43.4],p=C.xy(...focus,0),m=C.WORLD*Math.cos(focus[1]*Math.PI/180);
const view={x:p[0]-2500/m,y:p[1],z:45/m,ground:0,focal:640};
const a=C.plan(box,16,focus,20,60000,[],view),b=C.plan(box,16,focus,20,60000,[],{...view,x:view.x-1/m});
assert.deepEqual(a.map(j=>j.key),b.map(j=>j.key),'small camera movement must not churn equivalent far jobs');
for(const distance of [75,750,2500]){
 const jobs=C.plan(box,16,focus,20,60000,[],{...view,x:p[0]-distance/m});
 assert.ok(jobs.length&&jobs.length<=20&&jobs.reduce((v,j)=>v+j.triangles,0)<=60000);
 assert.ok(jobs.every(j=>j.lod===C.lodAt(distance,640)));
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 let inFlight=0,peak=0,leafReads=0;const messages=[];
 const gt={fromUrl:async()=>({readRasters:async({width,height,signal})=>{
   inFlight++;peak=Math.max(peak,inFlight);try{await wait(35);if(signal?.aborted)throw new DOMException('Aborted','AbortError');return new Uint8Array(width*height).fill(13);}finally{inFlight--;}
 }}),fromArrayBuffer:async()=>({getImage:async()=>({getWidth:()=>128,getHeight:()=>128,getSamplesPerPixel:()=>1,readRasters:async()=>{await wait(15);return new Uint8Array(128*128).fill(1);}})})};
 const self={VECanopyCore:C,GeoTIFF:gt,location:{href:'https://test.local/canopy-landscape-worker.js'},postMessage:m=>messages.push(m)};
 const sandbox={self,importScripts:()=>{},fetch:async()=>{leafReads++;await wait(15);return {ok:true,arrayBuffer:async()=>new ArrayBuffer(16)};},AbortController,DOMException,setTimeout,clearTimeout,URL,URLSearchParams,Float32Array,Uint8Array,console};
 vm.runInNewContext(fs.readFileSync(require.resolve('../canopy-landscape-worker.js'),'utf8'),sandbox);
 const job={z:19,x:1000,y:1000,lod:'near',near:true,size:20,metres:56,triangles:12000};
 self.onmessage({data:{id:1,job}});self.onmessage({data:{id:2,job:{...job,x:1001}}});self.onmessage({data:{id:3,job:{...job,x:1002}}});
 self.onmessage({data:{id:2,cancel:true}});self.onmessage({data:{priority:[1,3]}});
 for(let t=0;t<100&&messages.length<2;t++)await wait(20);
 assert.deepEqual(messages.map(x=>x.id).sort(),[1,3]);assert.equal(peak,2);assert.equal(leafReads,1,'nearby jobs must share a classification request');
 for(const row of messages){assert.ok(!row.error&&row.mesh.positive>0&&row.mesh.classified>0&&row.mesh.triangles<=job.triangles);}
 console.log('PASS stable LOD, unchanged terrain/height budgets, two concurrent reads, cancellation isolation and shared leaf cache');
})().catch(e=>{console.error(e);process.exitCode=1;});
