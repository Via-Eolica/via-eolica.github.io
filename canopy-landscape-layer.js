 

(function(){
"use strict";
window.veCreateCanopyLandscape=function(map,visible,onBusy){
 const T=window.THREE,C=window.VECanopyCore,ML=window.maplibregl;
 if(!T||!C)throw Error("3D CHM engine unavailable");
 let scene,camera,renderer,origin,worker,ambient,sun,texture,forestTexture,material,crownMat,geos,viewPose=null,viewMatrix=null;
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
 // Atlas of leaf silhouettes drawn on a canvas (no downloads). Top row: side
 // views of broadleaf, conifer, shrub and grove; bottom row: the same from above.
 function makeTexture(){
   const S=256,canvas=document.createElement("canvas");canvas.width=S*4;canvas.height=S*2;
   const ctx=canvas.getContext("2d");let k=0;const rnd=()=>C.hash(++k*7919+13)/4294967296;
   const grey=v=>{v=Math.max(40,Math.min(255,Math.round(v)));return "rgb("+v+","+v+","+v+")";};
   function leaf(x,y,rx,ry,v){ctx.fillStyle=grey(v);ctx.beginPath();ctx.ellipse(x,y,rx,ry,rnd()*Math.PI,0,Math.PI*2);ctx.fill();}
   // A ragged tuft of leaves, lighter towards the upper left.
   function tuft(cx,cy,r,light,count){
     for(let i=0;i<count;i++){const a=rnd()*Math.PI*2,d=Math.sqrt(rnd())*r,x=cx+Math.cos(a)*d,y=cy+Math.sin(a)*d*.85;
       const size=r*.11+rnd()*r*.09;leaf(x,y,size,size*.55,light+((cx-x)+(cy-y)*1.6)/r*42+(rnd()-.5)*66);}
   }
   function trunk(x,top,bottom,w){ctx.fillStyle="rgb(128,100,82)";ctx.beginPath();ctx.moveTo(x-w,bottom);ctx.lineTo(x-w*.45,top);ctx.lineTo(x+w*.45,top);ctx.lineTo(x+w,bottom);ctx.fill();
     ctx.strokeStyle="rgb(112,90,74)";ctx.lineWidth=w*.5;for(const side of [-1,1]){ctx.beginPath();ctx.moveTo(x,top+(bottom-top)*.35);ctx.lineTo(x+side*w*6,top-w*2);ctx.stroke();}}
   // cx, top and bottom of the crown, half width; the highest leaf reaches top.
   function broad(cx,top,bottom,half,light){
     const mid=(top+bottom)/2,high=(bottom-top)/2;
     tuft(cx,mid,Math.min(half,high)*.72,light-34,200);
     for(let i=0;i<17;i++){const a=i*2.399,d=Math.sqrt((i+.5)/17),r=half*(.25+.10*rnd());
       tuft(cx+Math.cos(a)*d*(half-r),mid-Math.sin(a)*d*(high-r),r,light-26+i*3,95);}
     tuft(cx,top+half*.24,half*.24,light+22,80);
   }
   function conifer(cx,top,bottom,half){
     trunk(cx,bottom-50,bottom,7);
     const tiers=13,span=bottom-top-24;
     for(let j=0;j<tiers;j++){
       const t=j/(tiers-1),y=bottom-22-span*t,w=half*(1-t*.9)*(.86+.24*rnd());
       for(let i=0;i<Math.round(38+w*.9);i++){
         const side=i%2?1:-1,d=rnd(),x=cx+side*d*w,yy=y+d*15-rnd()*20*(1-d*.6);
         ctx.strokeStyle=grey(128+(side<0?40:0)+t*45+(rnd()-.5)*90);ctx.lineWidth=2+rnd()*2.5;
         ctx.beginPath();ctx.moveTo(x-side*9,yy-7);ctx.lineTo(x+side*5,yy+5+rnd()*5);ctx.stroke();
       }
     }
     ctx.fillStyle=grey(190);ctx.beginPath();ctx.moveTo(cx,top);ctx.lineTo(cx+7,top+30);ctx.lineTo(cx-7,top+30);ctx.fill();
   }
   function above(x0,blobs){for(const [x,y,r] of blobs){tuft(x0+x,S+y,r,150,Math.round(r*3));tuft(x0+x-r*.2,S+y-r*.25,r*.55,212,Math.round(r*1.3));}}
   trunk(128,130,256,9);broad(128,2,200,122,190);
   conifer(S+128,2,256,118);
   tuft(2*S+128,196,58,140,200);
   for(const [x,y,r] of [[52,196,50],[104,150,66],[170,164,70],[214,204,42],[128,212,44],[128,66,60]])tuft(2*S+x,y,r,182+(200-y)*.3,190);
   for(const [x,top,half] of [[52,40,52],[204,26,52],[94,16,60],[146,2,62],[180,46,56]]){trunk(3*S+x,top+90,256,5);broad(3*S+x,top,Math.min(250,top+190),half,182);}
   above(0,[[128,128,70],[80,100,44],[176,92,46],[172,166,48],[84,170,44],[128,62,36],[130,196,36]]);
   for(let i=0;i<260;i++){const a=rnd()*Math.PI*2,d=rnd(),spoke=Math.round(a/(Math.PI/6))*Math.PI/6+(rnd()-.5)*.25;
     ctx.strokeStyle=grey(120+(1-d)*90+(rnd()-.5)*60);ctx.lineWidth=3+5*(1-d);
     ctx.beginPath();ctx.moveTo(S+128,S+128);ctx.lineTo(S+128+Math.cos(spoke)*d*118,S+128+Math.sin(spoke)*d*118);ctx.stroke();}
   above(2*S,[[128,128,72],[82,138,46],[170,112,48],[140,180,44],[112,80,42]]);
   above(3*S,[[70,76,52],[180,66,56],[128,128,60],[66,178,50],[184,180,54]]);
   const t=new T.CanvasTexture(canvas);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;
 }
 function makeForestTexture(){
   const size=256,canvas=document.createElement("canvas");canvas.width=canvas.height=size;
   const ctx=canvas.getContext("2d");ctx.fillStyle="#6a6a6a";ctx.fillRect(0,0,size,size);
   const grey=(v,alpha=1)=>{v=Math.max(0,Math.min(255,Math.round(v)));return "rgba("+v+","+v+","+v+","+alpha+")";};
   // Crown tops seen from afar: each lit from one side, with a shadow on the other.
   function around(x,y,r,draw){for(let dx=-size;dx<=size;dx+=size)for(let dy=-size;dy<=size;dy+=size){
     const X=x+dx,Y=y+dy;if(X+r*2>0&&Y+r*2>0&&X-r*2<size&&Y-r*2<size)draw(X,Y);}}
   for(let j=0;j<100;j++){
     const a=C.hash(j*17431+993),b=C.hash(j*23609+2749),cell=size/10;
     const x=(j%10+(a%1000)/1000)*cell,y=(Math.floor(j/10)+(b%1000)/1000)*cell,r=11+(a>>>10)%9,g=196+(b>>>11)%56;
     around(x,y,r,(X,Y)=>{
       ctx.fillStyle=grey(58,.8);ctx.beginPath();ctx.arc(X+r*.38,Y+r*.44,r*.95,0,Math.PI*2);ctx.fill();
       const grd=ctx.createRadialGradient(X-r*.4,Y-r*.45,0,X,Y,r);
       grd.addColorStop(0,grey(g+24));grd.addColorStop(.55,grey(g*.80));grd.addColorStop(.92,grey(g*.52,.95));grd.addColorStop(1,grey(g*.45,0));
       ctx.fillStyle=grd;ctx.fillRect(X-r,Y-r,2*r,2*r);
     });
   }
   for(let j=0;j<3200;j++){const a=C.hash(j*9929+28),b=C.hash(j*21341+39),g=70+(b>>>12)%186;ctx.fillStyle=grey(g,.28);ctx.fillRect(a%size,b%size,1+(a>>>10)%3,1+(b>>>10)%3);}
 const t=new T.CanvasTexture(canvas);t.wrapS=t.wrapT=T.RepeatWrapping;t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;
 }
 function cameraPose(){
    
    
   const c=map.getCenter(),g=Number(map.queryTerrainElevation?.(c))||0,anchor=ML.MercatorCoordinate.fromLngLat(c,g);
   if(viewPose)return {...viewPose,ground:anchor.z};
   const w=map.getCanvas().clientWidth,h=map.getCanvas().clientHeight,pitch=map.getPitch()*Math.PI/180,bearing=map.getBearing()*Math.PI/180;
   const f=Number(map.transform?.cameraToCenterDistance)||h*1.5,d=f/(512*2**map.getZoom());
   return {x:anchor.x-Math.sin(bearing)*d*Math.sin(pitch),y:anchor.y+Math.cos(bearing)*d*Math.sin(pitch),z:anchor.z+d*Math.cos(pitch),ground:anchor.z,focal:f};
 }
 // One shared mesh per kind (0 shrub, 1 broadleaf, 2 conifer, 3 grove), inside
 // a unit box (width 1, height 1): 3 or 2 upright leaf cards, each with both
 // sides, and one flat card for the view from above. 14 or 10 triangles.
 function crown(type,lod){
   const cell=type===1?0:type===2?1:type===0?2:3,planes=lod==="near"?3:2;
   const p=[],nrm=[],col=[],uv=[],idx=[];
   function vertex(x,y,z,u,v,shade){
     p.push(x,y,z);const nx=x*.9,ny=y*.9,nz=.8,l=Math.hypot(nx,ny,nz);nrm.push(nx/l,ny/l,nz/l);
     col.push(shade,shade,shade);uv.push((cell+.004+u*.992)/4,v);return p.length/3-1;
   }
   for(let k=0;k<planes;k++){
     const a=k*Math.PI/planes,dx=Math.cos(a)*.5,dy=Math.sin(a)*.5;
     const q=[vertex(-dx,-dy,0,0,.502,.70),vertex(dx,dy,0,1,.502,.70),vertex(dx,dy,1,1,.998,1.12),vertex(-dx,-dy,1,0,.998,1.12)];
     idx.push(q[0],q[1],q[2],q[0],q[2],q[3],q[2],q[1],q[0],q[3],q[2],q[0]);
   }
   const z=type===2?.30:type===0?.55:.66,r=type===2?.40:.47;
   const t=[vertex(-r,-r,z,0,.002,1.02),vertex(r,-r,z,1,.002,1.02),vertex(r,r,z,1,.498,1.02),vertex(-r,r,z,0,.498,1.02)];
   idx.push(t[0],t[1],t[2],t[0],t[2],t[3]);
   const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(p,3));g.setAttribute("normal",new T.Float32BufferAttribute(nrm,3));g.setAttribute("color",new T.Float32BufferAttribute(col,3));g.setAttribute("uv",new T.Float32BufferAttribute(uv,2));g.setIndex(idx);
   return g;
 }
 function terrain(job){
   // Height samples about every 25 m (coarser far away): with fewer, forests sink
   // into ridges and float over ravines.
   const n=job.distant?Math.max(9,Math.min(32,Math.ceil((job.metres||0)/250))):Math.max(8,Math.min(40,Math.ceil((job.metres||0)/25))),q=2**job.z,values=new Float32Array((n+1)**2);let sum=0,count=0;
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
   const surfaceMat=shadowMaterial(material),treeMat=shadowMaterial(crownMat);
   const receive=m=>{if(m.material.userData.veShadowReceiver)m.onBeforeRender=()=>m.material.userData.veShadowReceiver.update();return m;};
   function coords(u,v,h){const ll=C.lnglat(job.x+u,job.y+v,job.z),meter=1/(C.WORLD*Math.cos(ll[1]*Math.PI/180));return [(job.x+u)*side-origin.x,(job.y+v)*side-origin.y,(ground.at(u,v)+h)*meter,meter];}
   function surface(heights,kind){
     const n=heights.length,p=new Float32Array(n*3),uv=new Float32Array(n*2),unit=origin.meterInMercatorCoordinateUnits();
     for(let i=0;i<n;i++){const u=mesh.uv[i*2],v=mesh.uv[i*2+1],xyz=coords(u,v,heights[i]);p.set(xyz.slice(0,3),i*3);// Smooth grass, fine-grained shrubland, crown-sized texture for forest.
       const grain=mesh.full[i]<2.6?24:mesh.full[i]<4?8:1;uv[i*2]=xyz[0]/unit/48*grain;uv[i*2+1]=xyz[1]/unit/48*grain;}
     const g=new T.BufferGeometry();g.setAttribute("position",new T.BufferAttribute(p,3));g.setAttribute("uv",new T.BufferAttribute(uv,2));g.setAttribute("color",new T.BufferAttribute(mesh.colors,3));g.setIndex(new T.BufferAttribute(mesh.indices,1));g.computeVertexNormals();g.computeBoundingSphere();
     const m=receive(new T.Mesh(g,surfaceMat));m.userData={veCanopyRole:"surface",veCanopyLOD:lod,positive:mesh.positive};group.add(m);return m;
   }
   if(mesh.indices.length)tile.full=surface(mesh.trees.length?mesh.detail:mesh.full,mesh.trees.length?"detail":"full");
   if(mesh.trees.length){
     const plants=[[],[],[],[]];for(const p of mesh.trees)plants[p.grove?3:p.h<5?0:p.type===2?2:1].push(p);
     tile.crowns=new T.Group();group.add(tile.crowns);
     for(let type=0;type<4;type++){
       if(!plants[type].length)continue;
       const batch=receive(new T.InstancedMesh(geos[lod][type],treeMat,plants[type].length));
       batch.userData.veCanopyRole="crowns";batch.userData.veCanopyLOD=lod;batch.userData.veCanopyDistance=job.distanceM;
       plants[type].forEach((p,i)=>{
         // The card stands on the ground and ends at the height read from the canopy model.
         // A small step off the sampling lattice, so that the trees do not stand in rows.
         const off=shift=>(((p.seed>>>shift)%1024)/1023-.5)*.7/(job.size||mesh.n);
         const inside=v=>Math.max(0,Math.min(1,v));
         const [x,y,z,m]=coords(inside(p.u+off(3)),inside(p.v+off(13)),0),girth=.86+.14*((p.seed>>>10)%1024)/1023;
         position.set(x,y,z);scale.set(p.wx*girth*m,p.wy*girth*m,p.h*m);
         const rot=p.seed/4294967296*Math.PI*2;matrix.makeRotationZ(rot);matrix.premultiply(scaleMatrix.makeScale(scale.x,scale.y,scale.z));matrix.setPosition(position);batch.setMatrixAt(i,matrix);
         tint.setRGB(...C.leafColor(p.h,p.type,(p.seed%1024)/1024).map(v=>Math.min(1,v*1.45)));batch.setColorAt(i,tint);
       });
       batch.instanceMatrix.needsUpdate=true;batch.instanceColor.needsUpdate=true;batch.computeBoundingSphere();tile.crowns.add(batch);
     }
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
 function setOpacity(v){opacity=v;for(const m of [material,crownMat,...[...allTiles()].flatMap(t=>t.shadowMaterials||[])])if(m){m.opacity=v;const transparent=v<.999,side=m.userData.veClosedVegetation?(transparent?T.DoubleSide:T.FrontSide):m.side;if(transparent!==m.transparent||side!==m.side){m.transparent=transparent;m.depthWrite=!transparent;m.side=side;m.needsUpdate=true;}}map.triggerRepaint();}
 let lastLight="";
 const layer={id:"ve-chm-3d",type:"custom",renderingMode:"3d",
  onAdd(m,gl){
   scene=new T.Scene();camera=new T.Camera();origin=ML.MercatorCoordinate.fromLngLat(m.getCenter(),0);originMatrix.makeTranslation(origin.x,origin.y,0);
   texture=makeTexture();forestTexture=makeForestTexture();material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,map:forestTexture});
   // Leaf cards carry their own back faces, so that both sides are lit alike.
   crownMat=new T.MeshLambertMaterial({vertexColors:true,side:T.FrontSide,map:texture,alphaTest:.4});
   for(const mat of [material,crownMat])window.veSolarScene?.correctSurfaceMaterial(T,mat);
   geos=Object.fromEntries(["near","mid","far"].map(lod=>[lod,[0,1,2,3].map(type=>crown(type,lod))]));
   ambient=new T.HemisphereLight(0xe4f0ff,0xa69b7f,1.3);sun=new T.DirectionalLight(0xfff1d5,1.6);scene.add(ambient,sun);
   renderer=new T.WebGLRenderer({canvas:m.getCanvas(),context:gl});renderer.autoClear=false;setOpacity(opacity);
   worker=new Worker("canopy-landscape-worker.js?v=11");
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
  onRemove(){clear();meshCache.clear();cacheBytes=0;worker?.terminate();worker=null;for(const r of [texture,forestTexture,material,crownMat,...Object.values(geos||{}).flat(),renderer])r?.dispose();scene=renderer=null;lastLight="";viewPose=viewMatrix=null;}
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

