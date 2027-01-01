 

(function(){
"use strict";
window.veCreateCanopyLandscape=function(map,visible,onBusy){
 const T=window.THREE,C=window.VECanopyCore,ML=window.maplibregl;
 if(!T||!C)throw Error("3D CHM engine unavailable");
 let scene,camera,renderer,origin,worker,ambient,sun,texture,forestTexture,material,crownMat,trunkMat,trunkGeo,geos,viewPose=null,viewMatrix=null;
 let active=new Map(),staged=new Map(),pending=new Map(),queue=[],plan=[],signature="",serial=0,opacity=1,errors=0,working=false,scheduled=0,retryTimer=0,retries=0,terrainEpoch=0;
 const meshCache=new Map();let cacheBytes=0;
 const mobile=()=>map.getCanvas().clientWidth<700||window.matchMedia?.("(pointer:coarse)").matches;
 const limitBytes=()=> (mobile()?16:32)*1024*1024;
 function cacheDelete(key){const old=meshCache.get(key);if(old){cacheBytes-=old.bytes;meshCache.delete(key);}}
 function cacheMesh(key,mesh){
   const bytes=[mesh.uv,mesh.full,mesh.detail,mesh.colors,mesh.indices].reduce((n,a)=>n+a.byteLength,0)+mesh.trees.length*160;
   if(bytes>limitBytes())return;cacheDelete(key);
   meshCache.set(key,{mesh,bytes,expires:Date.now()+(mesh.source==="10m"||!mesh.positive?600000:60000)});cacheBytes+=bytes;
   while(cacheBytes>limitBytes()||meshCache.size>(mobile()?100:160))cacheDelete(meshCache.keys().next().value);
 }
 function cachedMesh(key){const entry=meshCache.get(key);if(!entry)return null;if(entry.expires<Date.now()){cacheDelete(key);return null;}meshCache.delete(key);meshCache.set(key,entry);return entry.mesh;}
 function orderQueue(){const order=new Map(plan.map((job,i)=>[job.key,i]));queue.sort((a,b)=>(order.get(a.job.key)??Infinity)-(order.get(b.job.key)??Infinity));}
 function priority(){const rank=new Map(plan.map((j,i)=>[j.key,i]));worker?.postMessage({priority:[...pending].sort((a,b)=>(rank.get(a[1].key)??Infinity)-(rank.get(b[1].key)??Infinity)).map(([id])=>id)});}
 function scheduleDrain(delay=0){if(!scheduled&&queue.length)scheduled=setTimeout(drain,delay);}
 const projection=new T.Matrix4(),originMatrix=new T.Matrix4(),matrix=new T.Matrix4(),scaleMatrix=new T.Matrix4(),position=new T.Vector3(),scale=new T.Vector3(),tint=new T.Color();
 function release(tile){if(!tile?.group)return;scene?.remove(tile.group);tile.group.traverse(m=>{if(m.isInstancedMesh)m.dispose();else if(m.isMesh)m.geometry.dispose();});for(const mat of tile.shadowMaterials||[])mat.dispose();}
 function allTiles(){return new Set([...active.values(),...staged.values()]);}
 function notify(){const rows=[...staged.values()];onBusy({busy:working,total:plan.length,completed:rows.length+errors,errors,positive:rows.reduce((n,t)=>n+t.mesh.positive,0),crowns:rows.reduce((n,t)=>n+t.mesh.trees.length,0),classified:rows.reduce((n,t)=>n+t.mesh.classified,0),source:rows.some(t=>t.mesh.source==="10m")?"10m":rows.some(t=>t.mesh.source==="100m")?"100m":"none"});}
 function resetPending(){for(const id of pending.keys())worker?.postMessage({id,cancel:true});pending.clear();queue=[];clearTimeout(scheduled);scheduled=0;clearTimeout(retryTimer);retryTimer=0;terrainEpoch++;}
 function finish(){
   if(pending.size||queue.length||!working)return;
   // Retain a parent/child from the previous complete view when a new CHM request failed.
   // A missing network response must not erase already drawn vegetation.
   promote();
   for(const [k,t] of active)if(!plan.some(job=>overlaps(job,t.job))){release(t);active.delete(k);}
   working=false;notify();map.triggerRepaint();
   if(errors&&retries<1){const sig=signature;retryTimer=setTimeout(()=>{retryTimer=0;if(!working&&signature===sig&&visible()&&!map.isMoving()){retries++;setPlan(plan,true);}},15000);}
 }
 function makeTexture(){
    
    
   const size=128,canvas=document.createElement("canvas");canvas.width=canvas.height=size;
   const ctx=canvas.getContext("2d");ctx.fillStyle="#c5c5c5";ctx.fillRect(0,0,size,size);
   // Two scales of foliage detail, baked into the same 128px texture (no extra geometry or downloads).
   for(let j=0;j<1100;j++){
     const a=C.hash(j*11213+17),b=C.hash(j*9973+19),x=a%size,y=b%size,r=1.1+(a>>>10)%100/30,g=155+(b>>>11)%96;
     ctx.fillStyle="rgb("+g+","+g+","+g+")";ctx.beginPath();ctx.ellipse(x,y,r,r*.60,(b%314)/100,0,Math.PI*2);ctx.fill();
     if(j%3===0){ctx.fillStyle="rgba(248,248,248,.26)";ctx.beginPath();ctx.ellipse(x-r*.23,y-r*.19,r*.55,r*.28,(b%314)/100,0,Math.PI*2);ctx.fill();}
   }
   const t=new T.CanvasTexture(canvas);t.wrapS=t.wrapT=T.RepeatWrapping;t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;
 }
  
  
  
 function makeForestTexture(){
   const size=256,canvas=document.createElement("canvas");canvas.width=canvas.height=size;
   const ctx=canvas.getContext("2d");ctx.fillStyle="#999";ctx.fillRect(0,0,size,size);
   for(let j=0;j<90;j++){
     const a=C.hash(j*17431+993),b=C.hash(j*23609+2749),x=a%size,y=b%size,r=12+(a>>>10)%19,g=182+(b>>>11)%58;
     for(let dx=-size;dx<=size;dx+=size)for(let dy=-size;dy<=size;dy+=size){
       const X=x+dx,Y=y+dy;if(X+r<0||Y+r<0||X-r>size||Y-r>size)continue;
       const grd=ctx.createRadialGradient(X-r*.16,Y-r*.18,0,X,Y,r);
       grd.addColorStop(0,"rgb("+g+","+g+","+g+")");grd.addColorStop(.52,"rgb("+Math.round(g*.94)+","+Math.round(g*.94)+","+Math.round(g*.94)+")");grd.addColorStop(.87,"rgba(145,145,145,.65)");grd.addColorStop(1,"rgba(117,117,117,0)");
       ctx.fillStyle=grd;ctx.fillRect(X-r,Y-r,2*r,2*r);
     }
   }
   for(let j=0;j<2800;j++){const a=C.hash(j*9929+28),b=C.hash(j*21341+39),g=155+(b>>>12)%101;ctx.fillStyle="rgba("+g+","+g+","+g+",.26)";ctx.fillRect(a%size,b%size,1+(a>>>10)%3,1+(b>>>10)%3);}
   const t=new T.CanvasTexture(canvas);t.wrapS=t.wrapT=T.RepeatWrapping;t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;
 }
 function cameraPose(){
    
    
   const c=map.getCenter(),g=Number(map.queryTerrainElevation?.(c))||0,anchor=ML.MercatorCoordinate.fromLngLat(c,g);
   if(viewPose)return {...viewPose,ground:anchor.z};
   const w=map.getCanvas().clientWidth,h=map.getCanvas().clientHeight,pitch=map.getPitch()*Math.PI/180,bearing=map.getBearing()*Math.PI/180;
   const f=Number(map.transform?.cameraToCenterDistance)||h*1.5,d=f/(512*2**map.getZoom());
   return {x:anchor.x-Math.sin(bearing)*d*Math.sin(pitch),y:anchor.y+Math.cos(bearing)*d*Math.sin(pitch),z:anchor.z+d*Math.cos(pitch),ground:anchor.z,focal:f};
 }
 function crown(type,lod){
   const shrub=type===0,conifer=type===2;
   // Rounded profiles for each level of detail (height, radius).
   const levels=shrub?{near:[[.06,.30],[.24,.47],[.48,.50],[.72,.43],[.90,.26]],mid:[[.10,.37],[.36,.50],[.64,.47],[.88,.29]],far:[[.14,.41],[.48,.50],[.82,.36]]}[lod]
     :conifer?{near:[[.04,.42],[.25,.47],[.48,.36],[.70,.24],[.89,.11]],mid:[[.05,.44],[.33,.43],[.62,.28],[.86,.13]],far:[[.08,.46],[.43,.37],[.78,.18]]}[lod]
     :{near:[[.07,.24],[.25,.43],[.49,.50],[.73,.43],[.91,.25]],mid:[[.10,.30],[.36,.48],[.65,.47],[.88,.27]],far:[[.16,.38],[.50,.50],[.83,.34]]}[lod];
   const p=[],col=[],uv=[],idx=[],N=lod==="near"?12:lod==="mid"?8:6,rows=levels.length;
   for(let j=0;j<rows;j++)for(let i=0;i<N;i++){
     // Every other ring is turned half a step, which hides the vertical facets.
     const a=(i+(j%2)/2)*Math.PI*2/N,noise=C.hash(i*113+j*791+type*39)/4294967296;
      
     const lobe=conifer?.87+.08*Math.sin(5*a+j*.65)+.05*noise:.82+.11*Math.sin(3*a+j*.9)+.07*noise;
     const r=levels[j][1]*lobe,h=Math.max(.015,Math.min(.975,levels[j][0]+(noise-.5)*.07));
     p.push(Math.cos(a)*r,Math.sin(a)*r,h);const v=.73+.09*levels[j][0]+noise*.18;col.push(v,v,v);
     uv.push(Math.cos(a)*r+.5,Math.sin(a)*r+.5+j*.23);
   }
   p.push(0,0,1,0,0,0);col.push(1,1,1,.65,.65,.65);uv.push(.5,.5,.5,0);
   for(let j=0;j<rows-1;j++)for(let i=0;i<N;i++){const a=j*N+i,b=j*N+(i+1)%N;idx.push(a,b,b+N,a,b+N,a+N);}
   const top=(rows-1)*N;
   for(let i=0;i<N;i++){idx.push(top+i,top+(i+1)%N,rows*N,rows*N+1,(i+1)%N,i);}
   const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(p,3));g.setAttribute("color",new T.Float32BufferAttribute(col,3));g.setAttribute("uv",new T.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();
   // Blend the facet normals towards a sphere so that light wraps softly.
   const nrm=g.attributes.normal;if(nrm)for(let k=0;k<nrm.count;k++){
     const sx=p[k*3]*2,sy=p[k*3+1]*2,sz=(p[k*3+2]-.5)*2,sl=Math.hypot(sx,sy,sz)||1;
     const x=nrm.getX(k)*.35+sx/sl*.65,y=nrm.getY(k)*.35+sy/sl*.65,z=nrm.getZ(k)*.35+sz/sl*.65,l=Math.hypot(x,y,z)||1;
     nrm.setXYZ(k,x/l,y/l,z/l);
   }
   return g;
 }
 function terrain(job){
   const n=job.lod==="near"?5:job.lod==="mid"?7:9,q=2**job.z,values=new Float32Array((n+1)**2);let sum=0,count=0;
   for(let y=0;y<=n;y++)for(let x=0;x<=n;x++){const c=C.lnglat(job.x+x/n,job.y+y/n,job.z),h=map.queryTerrainElevation?.(c);const i=y*(n+1)+x;values[i]=Number.isFinite(h)?h:NaN;if(Number.isFinite(h)){sum+=h;count++;}}
   const mean=count?sum/count:0;for(let i=0;i<values.length;i++)if(!Number.isFinite(values[i]))values[i]=mean;
   return {values,n,at(u,v){const x=Math.min(n-1,Math.floor(u*n)),y=Math.min(n-1,Math.floor(v*n)),a=u*n-x,b=v*n-y,i=y*(n+1)+x;
     return (values[i]*(1-a)+values[i+1]*a)*(1-b)+(values[i+n+1]*(1-a)+values[i+n+2]*a)*b;}};
 }
 function buildTile(job,mesh,ground=terrain(job)){
   const lod=job.lod||"near",tile={job,mesh,ground,group:null};if(!mesh.indices.length&&!mesh.trees.length)return tile;
   const group=tile.group=new T.Group(),q=2**job.z,side=1/q;
   const box=[job.x*side,job.y*side,(job.x+1)*side,(job.y+1)*side];
   const shadows=window.VETurbineShadows,sharedReceiver=shadows?.receiver(T,origin,box);
   const shadowMaterial=mat=>{if(!shadows)return mat;const copy=shadows.vegetationMaterial(T,mat,origin,box,sharedReceiver);(tile.shadowMaterials??=[]).push(copy);return copy;};
   const surfaceMat=shadowMaterial(material),treeMat=shadowMaterial(crownMat),stemMat=shadowMaterial(trunkMat);
   const receive=m=>{if(m.material.userData.veShadowReceiver)m.onBeforeRender=()=>m.material.userData.veShadowReceiver.update();return m;};
   function coords(u,v,h){const ll=C.lnglat(job.x+u,job.y+v,job.z),meter=1/(C.WORLD*Math.cos(ll[1]*Math.PI/180));return [(job.x+u)*side-origin.x,(job.y+v)*side-origin.y,(ground.at(u,v)+h)*meter,meter];}
   function surface(heights,kind){
     const n=heights.length,p=new Float32Array(n*3),uv=new Float32Array(n*2),unit=origin.meterInMercatorCoordinateUnits();
     for(let i=0;i<n;i++){const u=mesh.uv[i*2],v=mesh.uv[i*2+1],xyz=coords(u,v,heights[i]);p.set(xyz.slice(0,3),i*3);uv[i*2]=xyz[0]/unit/24;uv[i*2+1]=xyz[1]/unit/24;}
     const g=new T.BufferGeometry();g.setAttribute("position",new T.BufferAttribute(p,3));g.setAttribute("uv",new T.BufferAttribute(uv,2));g.setAttribute("color",new T.BufferAttribute(mesh.colors,3));g.setIndex(new T.BufferAttribute(mesh.indices,1));g.computeVertexNormals();g.computeBoundingSphere();
     const m=receive(new T.Mesh(g,surfaceMat));m.userData={veCanopyRole:"surface",veCanopyLOD:lod,positive:mesh.positive};group.add(m);return m;
   }
   if(mesh.indices.length)tile.full=surface(mesh.trees.length?mesh.detail:mesh.full,mesh.trees.length?"detail":"full");
   if(mesh.trees.length){
     const plants=[[],[],[]];for(const p of mesh.trees)plants[p.h<5?0:p.type===2?2:1].push(p);
     tile.crowns=new T.Group();group.add(tile.crowns);
     const trunks=lod==="near"?mesh.trees.filter(p=>p.h>=5):[],stems=trunks.length?receive(new T.InstancedMesh(trunkGeo,stemMat,trunks.length)):null;
     for(let type=0;type<3;type++){
       if(!plants[type].length)continue;
       const batch=receive(new T.InstancedMesh(geos[lod][type],treeMat,plants[type].length));
       batch.userData.veCanopyRole="crowns";batch.userData.veCanopyLOD=lod;batch.userData.veCanopyDistance=job.distanceM;
       plants[type].forEach((p,i)=>{
         const [x,y,z,m]=coords(p.u,p.v,0),base=type===0?0:p.h*(lod==="far"?.52:lod==="mid"?.44:type===2?.24:.40);
          
         position.set(x,y,z+base*m);scale.set(p.wx*m,p.wy*m,(p.h-base)*m);
         const rot=p.seed/4294967296*Math.PI*2;matrix.makeRotationZ(rot);matrix.premultiply(scaleMatrix.makeScale(scale.x,scale.y,scale.z));matrix.setPosition(position);batch.setMatrixAt(i,matrix);
         tint.setRGB(...C.leafColor(p.h,p.type,(p.seed%1024)/1024));batch.setColorAt(i,tint);
       });
       batch.instanceMatrix.needsUpdate=true;batch.instanceColor.needsUpdate=true;batch.computeBoundingSphere();tile.crowns.add(batch);
     }
     if(stems){trunks.forEach((p,i)=>{const [x,y,z,m]=coords(p.u,p.v,0),h=p.h*.46*m,w=Math.max(.08,Math.min(p.wx*.18,p.h*.028))*m;matrix.makeScale(w,w,h);matrix.setPosition(x,y,z+h/2);stems.setMatrixAt(i,matrix);});stems.instanceMatrix.needsUpdate=true;stems.computeBoundingSphere();tile.crowns.add(stems);}
   }
   return tile;
 }
 function overlaps(a,b){const z=Math.min(a.z,b.z),da=2**(a.z-z),db=2**(b.z-z);return Math.floor(a.x/da)===Math.floor(b.x/db)&&Math.floor(a.y/da)===Math.floor(b.y/db);}
 function promote(){
    
    
   for(const [key,old] of [...active]){
     if(staged.has(key))continue;
     const replacements=plan.filter(job=>overlaps(job,old.job));
     if(replacements.length&&replacements.every(job=>staged.has(job.key))){release(old);active.delete(key);}
   }
   for(const [key,t] of staged)if(!active.has(key)&&![...active.values()].some(old=>overlaps(t.job,old.job))){
     active.set(key,t);if(t.group&&!t.group.parent)scene.add(t.group);
   }
   map.triggerRepaint();
 }
 function drain(){
   scheduled=0;if(!scene||!working)return;
   if(map.isMoving()){scheduleDrain(100);return;}
   const started=performance.now();
   // Use short CPU batches to leave time for MapLibre's own rendering and gestures.
   do{
     if(!queue.length)break;
     const {job,mesh}=queue.shift();
     try{const tile=buildTile(job,mesh);staged.set(job.key,tile);promote();}catch(e){errors++;console.warn("Via Eolica CHM tile",e);}
     notify();
   }while(queue.length&&performance.now()-started<5);
   if(queue.length)scheduleDrain(8);else finish();
 }
 function setPlan(jobs,force=false){
   if(!worker||!scene)return;const sig=jobs.map(j=>j.key).sort().join("|");if(sig===signature&&!force)return;
   if(sig!==signature){retries=0;clearTimeout(retryTimer);retryTimer=0;}
   signature=sig;plan=jobs;terrainEpoch++;
   const wanted=new Set(jobs.map(j=>j.key));
   // Reconcile instead of aborting every request when the camera moves.
   for(const [id,job] of pending)if(!wanted.has(job.key)){worker.postMessage({id,cancel:true});pending.delete(id);}
   queue=queue.filter(q=>wanted.has(q.job.key));
   if(scheduled){clearTimeout(scheduled);scheduled=0;}
   for(const [k,t] of staged)if(!wanted.has(k)&&!active.has(k))release(t);
   staged=new Map([...staged].filter(([k])=>wanted.has(k)));
   for(const [k,t] of active)if(!jobs.some(job=>overlaps(job,t.job))){release(t);active.delete(k);}
   errors=0;working=true;
   const pendingKeys=new Set([...pending.values()].map(j=>j.key)),queuedKeys=new Set(queue.map(q=>q.job.key));
   for(const job of jobs){
     if(active.has(job.key)){staged.set(job.key,active.get(job.key));continue;}
     if(staged.has(job.key)||pendingKeys.has(job.key)||queuedKeys.has(job.key))continue;
     const mesh=cachedMesh(job.key);
     if(mesh){queue.push({job,mesh});continue;}
     const id=++serial;pending.set(id,job);worker.postMessage({id,job});
   }
   orderQueue();priority();notify();promote();scheduleDrain();finish();
 }
 function clear(){resetPending();for(const t of allTiles())release(t);active.clear();staged.clear();plan=[];signature="";working=false;errors=0;retries=0;map.triggerRepaint();}
 function setOpacity(v){opacity=v;for(const m of [material,crownMat,trunkMat,...[...allTiles()].flatMap(t=>t.shadowMaterials||[])])if(m){m.opacity=v;const transparent=v<.999,side=m.userData.veClosedVegetation?(transparent?T.DoubleSide:T.FrontSide):m.side;if(transparent!==m.transparent||side!==m.side){m.transparent=transparent;m.depthWrite=!transparent;m.side=side;m.needsUpdate=true;}}map.triggerRepaint();}
 let lastLight="";
 const layer={id:"ve-chm-3d",type:"custom",renderingMode:"3d",
  onAdd(m,gl){
   scene=new T.Scene();camera=new T.Camera();origin=ML.MercatorCoordinate.fromLngLat(m.getCenter(),0);originMatrix.makeTranslation(origin.x,origin.y,0);
   texture=makeTexture();forestTexture=makeForestTexture();material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,map:forestTexture});
   // Crowns and trunks are closed meshes with outward winding. Do not shade invisible back faces.
   crownMat=new T.MeshLambertMaterial({vertexColors:true,side:T.FrontSide,map:texture});trunkMat=new T.MeshLambertMaterial({color:0x705038,side:T.FrontSide});
   crownMat.userData.veClosedVegetation=trunkMat.userData.veClosedVegetation=true;
   for(const mat of [material,crownMat,trunkMat])window.veSolarScene?.correctSurfaceMaterial(T,mat);
   geos=Object.fromEntries(["near","mid","far"].map(lod=>[lod,[crown(0,lod),crown(1,lod),crown(2,lod)]]));trunkGeo=new T.CylinderGeometry(.42,.50,1,6,1);trunkGeo.rotateX(Math.PI/2);
   ambient=new T.HemisphereLight(0xe4f0ff,0xa69b7f,1.3);sun=new T.DirectionalLight(0xfff1d5,1.6);scene.add(ambient,sun);
   renderer=new T.WebGLRenderer({canvas:m.getCanvas(),context:gl});renderer.autoClear=false;setOpacity(opacity);
   worker=new Worker("canopy-landscape-worker.js?v=5");
   worker.onmessage=e=>{const job=pending.get(e.data.id);if(!job)return;pending.delete(e.data.id);if(e.data.error){errors++;console.warn("Via Eolica CHM data",e.data.error);notify();finish();return;}cacheMesh(job.key,e.data.mesh);queue.push({job,mesh:e.data.mesh});orderQueue();scheduleDrain();};
   worker.onerror=e=>{console.warn("Via Eolica CHM worker",e.message);errors+=pending.size;pending.clear();finish();};
  },
  render(gl,matrixValue){
   if(!renderer||!visible()||opacity<=0)return;
   matrixValue=matrixValue?.defaultProjectionData?.mainMatrix||matrixValue;if(!matrixValue||matrixValue.length!==16)return;
   if(!viewMatrix||matrixValue.some((v,i)=>v!==viewMatrix[i])){
     const canvas=map.getCanvas();viewPose=C.cameraFromMatrix(matrixValue,canvas.clientWidth,canvas.clientHeight);viewMatrix=Array.from(matrixValue);
     projection.fromArray(matrixValue).multiply(originMatrix);camera.projectionMatrix.copy(projection);camera.projectionMatrixInverse.copy(projection).invert();
   }
   if(!active.size)return;
   const s=window.veSolarScene?.state(map);
   if(s){const key=s.mode+"/"+s.minute+"/"+s.night;if(key!==lastLight){lastLight=key;sun.position.set(s.sun.east,s.sun.south,Math.max(.01,s.sun.up));sun.intensity=s.night?0:1.55;ambient.intensity=s.night?.34:1.35;ambient.color.set(s.night?0x7188b9:0xe4f0ff);}}
   renderer.resetState();renderer.render(scene,camera);
  },
  onRemove(){clear();meshCache.clear();cacheBytes=0;worker?.terminate();worker=null;for(const r of [texture,forestTexture,material,crownMat,trunkMat,trunkGeo,...Object.values(geos||{}).flat(),renderer])r?.dispose();scene=renderer=null;lastLight="";viewPose=viewMatrix=null;}
 };
 function invalidateTerrain(){
   if(map.isMoving()||working||!scene)return;
    
   const snapshot=[...active.values()],epoch=++terrainEpoch;let i=0;
   function next(){if(epoch!==terrainEpoch||!scene||map.isMoving()||working||i>=snapshot.length)return;const t=snapshot[i++];if(active.get(t.job.key)===t&&t.group){const ground=terrain(t.job);if(ground.values.some((v,j)=>Math.abs(v-t.ground.values[j])>.25)){const replacement=buildTile(t.job,t.mesh,ground);release(t);active.set(t.job.key,replacement);if(staged.has(t.job.key))staged.set(t.job.key,replacement);if(replacement.group)scene.add(replacement.group);map.triggerRepaint();}}setTimeout(next,30);}
   next();
 }
 return {layer,setPlan,setOpacity,clear,invalidateTerrain,cameraPose,metrics:()=>({active:active.size,staged:staged.size,pending:pending.size,queued:queue.length,cacheEntries:meshCache.size,cacheBytes,working,errors})};
};
})();

