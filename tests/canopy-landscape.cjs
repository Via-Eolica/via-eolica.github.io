const assert=require("node:assert/strict"),C=require("../canopy-landscape-core.js");
for(let z=13;z<=19;z++){
 const p=C.plan([28.44,43.39,28.46,43.41],z,[28.45,43.4],14,100000);
 assert.ok(p.length&&p.length<=14);
 assert.ok(p.reduce((a,t)=>a+t.triangles,0)<=100000);
 for(const a of p)for(const b of p)if(a!==b){const az=2**a.z,bz=2**b.z;assert.ok(a.x/az>=(b.x+1)/bz||b.x/bz>=(a.x+1)/az||a.y/az>=(b.y+1)/bz||b.y/bz>=(a.y+1)/az);}
}
const n=32,grid=new Float32Array((n+1)**2),types=new Uint8Array(grid.length);
for(let y=5;y<27;y++)for(let x=14;x<19;x++){grid[y*(n+1)+x]=8+y/2;types[y*(n+1)+x]=1;}
const mesh=C.build(grid,n,types,{z:18,x:150000,y:95000,metres:64,near:true,triangles:10000});
assert.ok(mesh.positive>0&&mesh.trees.length>0&&mesh.triangles<=10000);
for(const [i,h] of mesh.full.entries()){assert.ok(h>=0&&h<=21);assert.ok(mesh.uv[i*2]>=13.5/n&&mesh.uv[i*2]<=18.5/n);}
for(const p of mesh.trees){assert.equal(p.h,grid[p.i]);assert.ok(p.wx<=11&&p.wy<=11);assert.ok(p.u>=14/n&&p.u<=18/n);}
const diagonal=C.surface(new Float32Array([10,0,0,10]),1,new Uint8Array(4),[],0);
assert.ok(diagonal.indices.length>0);
for(let i=0;i<diagonal.indices.length;i+=3){
 const a=[...diagonal.indices.slice(i,i+3)].map(j=>diagonal.uv[j*2]+diagonal.uv[j*2+1]);
 assert.ok(a.every(x=>x<=1)||a.every(x=>x>=1),"separate diagonal crowns must not be joined");
}
const zero=C.build(new Float32Array(81),8,new Uint8Array(81),{z:15,x:10,y:12,metres:120,near:true,triangles:2000});
assert.equal(zero.indices.length,0);assert.equal(zero.trees.length,0);
console.log("PASS contour mask, disconnected patches, observed height, bounded nonoverlapping LOD tiles and crowns");

// A pitched view with a large horizon must still have fine foreground tiles.
const tilted=C.plan([28.43,43.37,28.47,43.45],17,[28.45,43.399],26,150000,[[28.45,43.4],[28.45,43.398]]);
assert.ok(tilted.some(t=>t.near&&t.z>=19&&t.metres/t.size<=1.05));
assert.ok(tilted.filter(t=>t.near).reduce((a,t)=>a+t.triangles,0)>tilted.filter(t=>!t.near).reduce((a,t)=>a+t.triangles,0));
const denseN=56,dense=new Float32Array((denseN+1)**2).fill(13),denseTypes=new Uint8Array(dense.length).fill(1);
const fine=C.build(dense,denseN,denseTypes,{z:19,x:1000,y:1000,metres:56,near:true,triangles:12000});
assert.ok(fine.trees.length>=50&&fine.n<denseN&&fine.triangles<=12000);
assert.ok(fine.trees.every(p=>p.h===13&&p.u*denseN===Math.round(p.u*denseN)||Math.abs(p.u*denseN-Math.round(p.u*denseN))<1e-8));
assert.ok(fine.detail.some((v,i)=>v<fine.full[i]*.5&&fine.full[i]>4));
console.log("PASS foreground 1m crown sampling survives skin simplification and budget allocation");
