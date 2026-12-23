/* Bounded, progressive terrain-aligned landscape tiles. Worker builds topology;
   the map's own pointer/touch/wheel handlers remain completely untouched. */
(function(){
"use strict";
window.veCreateCanopyLandscape=function(map,visible,onBusy){
 const T=window.THREE,C=window.VECanopyCore,ML=window.maplibregl;
 if(!T||!C)throw Error("3D CHM engine unavailable");
 let scene,camera,renderer,origin,worker,ambient,sun,texture,material,crownMat,trunkMat,trunkGeo,geos;
 let active=new Map(),staged=new Map(),pending=new Map(),queue=[],plan=[],signature="",serial=0,opacity=1,errors=0,working=false,scheduled=0,initial=false;
 const projection=new T.Matrix4(),originMatrix=new T.Matrix4(),matrix=new T.Matrix4(),position=new T.Vector3(),scale=new T.Vector3(),rotation=new T.Quaternion(),tint=new T.Color();
 function release(tile){if(!tile?.group)return;scene?.remove(tile.group);tile.group.traverse(m=>{if(m.isInstancedMesh)m.dispose();else if(m.isMesh)m.geometry.dispose();});}
 function allTiles(){return new Set([...active.values(),...staged.values()]);}
 function notify(){const rows=[...staged.values()];onBusy({busy:working,total:plan.length,completed:rows.length+errors,errors,positive:rows.reduce((n,t)=>n+t.mesh.positive,0),classified:rows.reduce((n,t)=>n+t.mesh.classified,0),source:rows.some(t=>t.mesh.source==="10m")?"10m":rows.some(t=>t.mesh.source==="100m")?"100m":"none"});}
 function resetPending(){for(const id of pending.keys())worker?.postMessage({id,cancel:true});pending.clear();queue=[];clearTimeout(scheduled);scheduled=0;}
 function finish(){
   if(pending.size||queue.length||!working)return;
   for(const [k,t] of active)if(!staged.has(k))release(t);
   active=new Map(staged);for(const t of active.values())if(t.group&&!t.group.parent)scene.add(t.group);
   working=false;notify();map.triggerRepaint();
 }
 function makeTexture(){
   const size=128,canvas=document.createElement("canvas");canvas.width=canvas.height=size;
   const ctx=canvas.getContext("2d"),im=ctx.createImageData(size,size);
   for(let y=0;y<size;y++)for(let x=0;x<size;x++){
     const i=(y*size+x)*4,v=168+Math.floor(C.hash(x*73856093^y*19349663)%88);
     im.data[i]=im.data[i+1]=im.data[i+2]=v;im.data[i+3]=255;
   }
   ctx.putImageData(im,0,0);const t=new T.CanvasTexture(canvas);t.wrapS=t.wrapT=T.RepeatWrapping;t.colorSpace=T.SRGBColorSpace;return t;
 }
 function crown(type){
   const shrub=type===0,conifer=type===2,levels=shrub?[[.04,.22],[.30,.46],[.56,.5],[.82,.33]]:conifer?[[.05,.44],[.32,.5],[.57,.32],[.80,.17]]:[[.05,.18],[.28,.45],[.57,.49],[.82,.35]];
   const p=[],col=[],idx=[],N=8;
   for(let j=0;j<levels.length;j++)for(let i=0;i<N;i++){
     const a=i*Math.PI*2/N,noise=C.hash(i*113+j*791+type*39)/4294967296;
     const r=levels[j][1]*(.77+.22*noise),h=levels[j][0]+(noise-.5)*.11;
     p.push(Math.cos(a)*r,Math.sin(a)*r,h);const v=.72+noise*.28;col.push(v,v,v);
   }
   p.push(0,0,1,0,0,0);col.push(1,1,1,.65,.65,.65);
   for(let j=0;j<3;j++)for(let i=0;i<N;i++){const a=j*N+i,b=j*N+(i+1)%N;idx.push(a,b,b+N,a,b+N,a+N);}
   for(let i=0;i<N;i++){idx.push(24+i,24+(i+1)%N,32,33,(i+1)%N,i);}
   const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(p,3));g.setAttribute("color",new T.Float32BufferAttribute(col,3));g.setIndex(idx);g.computeVertexNormals();return g;
 }
 function terrain(job){
   const n=job.near?5:7,q=2**job.z,values=new Float32Array((n+1)**2);let sum=0,count=0;
   for(let y=0;y<=n;y++)for(let x=0;x<=n;x++){const c=C.lnglat(job.x+x/n,job.y+y/n,job.z),h=map.queryTerrainElevation?.(c);const i=y*(n+1)+x;values[i]=Number.isFinite(h)?h:NaN;if(Number.isFinite(h)){sum+=h;count++;}}
   const mean=count?sum/count:0;for(let i=0;i<values.length;i++)if(!Number.isFinite(values[i]))values[i]=mean;
   return {values,n,at(u,v){const x=Math.min(n-1,Math.floor(u*n)),y=Math.min(n-1,Math.floor(v*n)),a=u*n-x,b=v*n-y,i=y*(n+1)+x;
     return (values[i]*(1-a)+values[i+1]*a)*(1-b)+(values[i+n+1]*(1-a)+values[i+n+2]*a)*b;}};
 }
 function buildTile(job,mesh,ground=terrain(job)){
   const tile={job,mesh,ground,group:null};if(!mesh.indices.length)return tile;
   const group=tile.group=new T.Group(),q=2**job.z,side=1/q;
   function coords(u,v,h){const ll=C.lnglat(job.x+u,job.y+v,job.z),meter=1/(C.WORLD*Math.cos(ll[1]*Math.PI/180));return [(job.x+u)*side-origin.x,(job.y+v)*side-origin.y,(ground.at(u,v)+h)*meter,meter];}
   function surface(heights,kind){
     const n=heights.length,p=new Float32Array(n*3),uv=new Float32Array(n*2);
     for(let i=0;i<n;i++){const u=mesh.uv[i*2],v=mesh.uv[i*2+1],xyz=coords(u,v,heights[i]);p.set(xyz.slice(0,3),i*3);uv[i*2]=u*job.metres/5;uv[i*2+1]=v*job.metres/5;}
     const g=new T.BufferGeometry();g.setAttribute("position",new T.BufferAttribute(p,3));g.setAttribute("uv",new T.BufferAttribute(uv,2));g.setAttribute("color",new T.BufferAttribute(mesh.colors,3));g.setIndex(new T.BufferAttribute(mesh.indices,1));g.computeVertexNormals();g.computeBoundingSphere();
     const m=new T.Mesh(g,material);m.userData={veCanopyRole:"surface",positive:mesh.positive};group.add(m);return m;
   }
   tile.full=surface(mesh.full,"full");
   if(mesh.trees.length){
     tile.detail=surface(mesh.detail,"detail");
     const plants=[[],[],[]];for(const p of mesh.trees)plants[p.h<5?0:p.type===2?2:1].push(p);
     tile.crowns=new T.Group();group.add(tile.crowns);
     const trunks=mesh.trees.filter(p=>p.h>=5),stems=new T.InstancedMesh(trunkGeo,trunkMat,trunks.length);
     for(let type=0;type<3;type++){
       if(!plants[type].length)continue;
       const batch=new T.InstancedMesh(geos[type],crownMat,plants[type].length);
       batch.userData.veCanopyRole="crowns";batch.frustumCulled=false;
       plants[type].forEach((p,i)=>{
         const [x,y,z,m]=coords(p.u,p.v,0),base=type===0?0:p.h*(type===2?.18:.30);
         // Independent x/y width is constrained by actual occupied samples.
         position.set(x,y,z+base*m);scale.set(p.wx*m,p.wy*m,(p.h-base)*m);
         const rot=(p.seed%2===0?0:Math.PI);rotation.setFromAxisAngle(new T.Vector3(0,0,1),rot);
         matrix.compose(position,rotation,scale);batch.setMatrixAt(i,matrix);
         tint.setRGB(...C.leafColor(p.h,p.type,(p.seed%1024)/1024));batch.setColorAt(i,tint);
       });
       batch.instanceMatrix.needsUpdate=true;batch.instanceColor.needsUpdate=true;tile.crowns.add(batch);
     }
     if(trunks.length){stems.frustumCulled=false;trunks.forEach((p,i)=>{const [x,y,z,m]=coords(p.u,p.v,0),h=p.h*.46*m,w=Math.max(.08,Math.min(p.wx*.18,p.h*.028))*m;matrix.makeScale(w,w,h);matrix.setPosition(x,y,z+h/2);stems.setMatrixAt(i,matrix);});stems.instanceMatrix.needsUpdate=true;tile.crowns.add(stems);}else stems.dispose();
   }
   return tile;
 }
 function drain(){
   scheduled=0;if(!scene||!working)return;
   if(map.isMoving()){scheduled=setTimeout(drain,180);return;}
   if(queue.length){
     const {job,mesh}=queue.shift();
     try{const tile=buildTile(job,mesh);staged.set(job.key,tile);if(initial){active.set(job.key,tile);if(tile.group)scene.add(tile.group);map.triggerRepaint();}}catch(e){errors++;console.warn("Via Eolica CHM tile",e);}
     notify();
   }
   if(queue.length)scheduled=setTimeout(drain,20);else finish();
 }
 function setPlan(jobs){
   if(!worker||!scene)return;const sig=jobs.map(j=>j.key).sort().join("|");if(sig===signature)return;
   signature=sig;resetPending();for(const [k,t] of staged)if(!active.has(k))release(t);staged=new Map();plan=jobs;errors=0;initial=active.size===0;working=true;
   for(const job of jobs){if(active.has(job.key)){staged.set(job.key,active.get(job.key));continue;}const id=++serial;pending.set(id,job);worker.postMessage({id,job});}
   notify();finish();
 }
 function clear(){resetPending();for(const t of allTiles())release(t);active.clear();staged.clear();plan=[];signature="";working=false;errors=0;map.triggerRepaint();}
 function setOpacity(v){opacity=v;for(const m of [material,crownMat,trunkMat])if(m){m.opacity=v;const transparent=v<.999;if(transparent!==m.transparent){m.transparent=transparent;m.depthWrite=!transparent;m.needsUpdate=true;}}map.triggerRepaint();}
 let lastLight="";
 const layer={id:"ve-chm-3d",type:"custom",renderingMode:"3d",
  onAdd(m,gl){
   scene=new T.Scene();camera=new T.Camera();origin=ML.MercatorCoordinate.fromLngLat(m.getCenter(),0);originMatrix.makeTranslation(origin.x,origin.y,0);
   texture=makeTexture();material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,map:texture});
   crownMat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});trunkMat=new T.MeshLambertMaterial({color:0x705038,side:T.DoubleSide});
   for(const mat of [material,crownMat,trunkMat])window.veSolarScene?.correctSurfaceMaterial(T,mat);
   geos=[crown(0),crown(1),crown(2)];trunkGeo=new T.CylinderGeometry(.42,.50,1,6,1);trunkGeo.rotateX(Math.PI/2);
   ambient=new T.HemisphereLight(0xe4f0ff,0xa69b7f,1.3);sun=new T.DirectionalLight(0xfff1d5,1.6);scene.add(ambient,sun);
   renderer=new T.WebGLRenderer({canvas:m.getCanvas(),context:gl});renderer.autoClear=false;setOpacity(opacity);
   worker=new Worker("canopy-landscape-worker.js?v=1");
   worker.onmessage=e=>{const job=pending.get(e.data.id);if(!job)return;pending.delete(e.data.id);if(e.data.error){errors++;console.warn("Via Eolica CHM data",e.data.error);notify();finish();return;}queue.push({job,mesh:e.data.mesh});if(!scheduled)scheduled=setTimeout(drain,0);};
   worker.onerror=e=>{console.warn("Via Eolica CHM worker",e.message);errors+=pending.size;pending.clear();finish();};
  },
  render(gl,matrixValue){
   if(!renderer||!visible()||!active.size||opacity<=0)return;
   const moving=map.isMoving(),s=window.veSolarScene?.state(map);
   if(s){const key=s.mode+"/"+s.minute+"/"+s.night;if(key!==lastLight){lastLight=key;sun.position.set(s.sun.east,s.sun.south,Math.max(.01,s.sun.up));sun.intensity=s.night?0:1.55;ambient.intensity=s.night?.34:1.1;ambient.color.set(s.night?0x7188b9:0xe4f0ff);}}
   for(const t of active.values())if(t.detail){t.full.visible=moving;t.detail.visible=!moving;t.crowns.visible=!moving;}
   projection.fromArray(matrixValue).multiply(originMatrix);camera.projectionMatrix.copy(projection);camera.projectionMatrixInverse.copy(projection).invert();renderer.resetState();renderer.render(scene,camera);
  },
  onRemove(){clear();worker?.terminate();worker=null;for(const r of [texture,material,crownMat,trunkMat,trunkGeo,...(geos||[]),renderer])r?.dispose();scene=renderer=null;lastLight="";}
 };
 function invalidateTerrain(){
   if(map.isMoving()||working||!scene)return;
   // Refresh at most one tile per task; skip unchanged DEM grids.
   const snapshot=[...active.values()];let i=0;
   function next(){if(!scene||map.isMoving()||working||i>=snapshot.length)return;const t=snapshot[i++];if(active.get(t.job.key)===t&&t.group){const ground=terrain(t.job);if(ground.values.some((v,j)=>Math.abs(v-t.ground.values[j])>.25)){const replacement=buildTile(t.job,t.mesh,ground);release(t);active.set(t.job.key,replacement);staged.set(t.job.key,replacement);if(replacement.group)scene.add(replacement.group);map.triggerRepaint();}}setTimeout(next,30);}
   next();
 }
 return {layer,setPlan,setOpacity,clear,invalidateTerrain};
};
})();
