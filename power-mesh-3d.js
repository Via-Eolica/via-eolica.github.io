/* GPL-3.0-or-later. 3D electricity network: spatially batched static meshes and continuous conductors. */
(function(){
"use strict";
// Continuous six-sided tube with the original 24 parabolic sag subdivisions.
// Shared rings remove the redundant internal end caps of individual cylinders.
function appendWire(out,A,B,radius,sag,n=24,sides=6){
 const dx=B.x-A.x,dy=B.y-A.y,dz=B.z-A.z,d=Math.hypot(dx,dy);
 if(!(d>0&&radius>0))return false;
 const base=out.vertices.length/3,ux=-dy/d,uy=dx/d;
 for(let j=0;j<=n;j++){
   const t=j/n,x=A.x+dx*t,y=A.y+dy*t,z=A.z+dz*t-4*sag*t*(1-t);
   const tz=dz-4*sag*(1-2*t),length=Math.hypot(d,tz),vx=-tz*dx/(d*length),vy=-tz*dy/(d*length),vz=d/length;
   for(let side=0;side<sides;side++){
     const a=2*Math.PI*side/sides,c=radius*Math.cos(a),q=radius*Math.sin(a);
     out.vertices.push(x+c*ux+q*vx,y+c*uy+q*vy,z+q*vz);
   }
 }
 for(let j=0;j<n;j++)for(let side=0;side<sides;side++){
   const a=base+j*sides+side,b=base+j*sides+(side+1)%sides,c=a+sides,e=b+sides;
   out.indices.push(a,b,c,b,e,c);
 }
 const first=out.vertices.length/3;out.vertices.push(A.x,A.y,A.z,B.x,B.y,B.z);
 for(let side=0;side<sides;side++){
   const next=(side+1)%sides;
   out.indices.push(first,base+next,base+side,first+1,base+n*sides+side,base+n*sides+next);
 }
 return true;
}
function cellKey(x,y,chunk){return Math.floor(x/chunk)+"/"+Math.floor(y/chunk);}
// Error of the parabolic sag between shared rings is sag/n². Use a conservative
// screen-space multiplier at high pitch, and retain every original subdivision close up.
function sagSegments(sag,zoom,pitch){if(zoom>=17)return 24;const pixelsPerMercator=512*2**Math.ceil(zoom),perspective=pitch>65?8:4;return Math.min(24,Math.max(4,Math.ceil(Math.sqrt(sag*pixelsPerMercator*perspective/.20))));}
if(typeof module==="object"&&module.exports){module.exports={appendWire,cellKey,sagSegments};return;}
// Buildings are independent of the electrical infrastructure. They were previously
// enabled implicitly by the grid switch, adding a large native-rendering workload.
let buildingsEnabled=false;
try{buildingsEnabled=localStorage.getItem("veBuildings3D")==="1";}catch(_){}
window.veBuildings3DEnabled=()=>buildingsEnabled;
window.veSyncBuildings3D=()=>{
 if(!map.getLayer("buildings"))return;
 const visibility=buildingsEnabled&&window.wxMode==="3d"?"visible":"none";
 if(map.getLayoutProperty("buildings","visibility")!==visibility)map.setLayoutProperty("buildings","visibility",visibility);
};
window.veSetBuildings3D=enabled=>{buildingsEnabled=!!enabled;try{localStorage.setItem("veBuildings3D",buildingsEnabled?"1":"0");}catch(_){}window.veSyncBuildings3D();};
map.on("style.load",window.veSyncBuildings3D);
map.on("load",window.veSyncBuildings3D);
if(!window.THREE)return;
var T=window.THREE, layer, ready=false, items=[], scene, renderer, camera, meshes=[], origin, rebuildTimer=0, chunk=0;
var projectionOffset=new T.Matrix4(),wireMaterial=new T.MeshBasicMaterial({color:0x808080});
var geom=new T.BoxGeometry(1,1,1), mats=[new T.MeshLambertMaterial({color:0x888888}),new T.MeshLambertMaterial({color:0xb0b0b0}),new T.MeshLambertMaterial({color:0x777777})];
function eligible(p){return ['tower','pole','upole'].indexOf(p.k)>=0&&[20,110,220,400].indexOf(obsCls(+p.v))>=0&&Math.abs(p.h)>0;}
var spans=[];
function collectWires(keys,W,E,Sb,N,out){
 spans=[];
 var supports={},S=OBS.idx.scale,seen={},key=function(co){return Math.round(co[0]*S)+','+Math.round(co[1]*S);};
 keys.forEach(function(k){var cell=OBS.cells[k]||[];cell.forEach(function(f){if(f.geometry.type==='Point'&&eligible(f.properties))supports[key(f.geometry.coordinates)]={f:f,th:(cell.dir||{})[key(f.geometry.coordinates)]||0};});});
 keys.forEach(function(k){(OBS.cells[k]||[]).forEach(function(f){if(f.geometry.type!=='LineString'||['line','minor'].indexOf(f.properties.k)<0)return;var co=f.geometry.coordinates;for(var i=1;i<co.length;i++){var a=co[i-1],b=co[i],ka=key(a),kb=key(b),id=[ka,kb].sort().join('|');if(seen[id])continue;seen[id]=true;if(Math.max(a[0],b[0])<W||Math.min(a[0],b[0])>E||Math.max(a[1],b[1])<Sb||Math.min(a[1],b[1])>N)continue;var A=supports[ka],B=supports[kb];if(A&&B&&obsCls(+A.f.properties.v)===obsCls(+B.f.properties.v))spans.push([A,B]);else {var p=f.properties;var za=obsWireZ(p.k,p.v,A&&A.f.properties),zb=obsWireZ(p.k,p.v,B&&B.f.properties);spans.push([{f:{geometry:{coordinates:a},properties:{h:za,v:0}},th:0},{f:{geometry:{coordinates:b},properties:{h:zb,v:0}},th:0}]);}}});});
}
function terminals(it){var p=it.f.properties,H=Math.abs(p.h),v=obsCls(+p.v),co=it.f.geometry.coordinates,th=it.th,el=map.queryTerrainElevation?map.queryTerrainElevation(co):0,mc=maplibregl.MercatorCoordinate.fromLngLat(co,Number.isFinite(el)?el:0),s=mc.meterInMercatorCoordinateUnits(),out=[];
 function add(y,z){out.push(new T.Vector3(mc.x-origin.x-s*y*Math.sin(th),mc.y-origin.y-s*y*Math.cos(th),mc.z+z*s));}
 if(v===20){[-1.2,0,1.2].forEach(function(y){add(y,H*.92+.28);});}else if(v){var spec=(OBS.idx.towers||{})[String(v)]||{h:27.5,low:16},q=H/(spec.h||H),low=Math.min(spec.low*q,H*.75),arms=v===400?[[0,15],[(H-low)*.6/q,12]]:v===220?[[0,12],[6,9.6]]:[[0,7],[3.5,9],[7,7]];arms.forEach(function(a){var z=low+a[0]*q;if(z<H){add(-a[1]*q/2,z-.65*q);add(a[1]*q/2,z-.65*q);}});}else add(0,H);return out;}
function drawWires(){
 var cells=new Map(),cache=new Map(),radius=origin.meterInMercatorCoordinateUnits()*.1;
 function cachedTerminals(it){var key=it.f.geometry.coordinates.join(",")+"/"+it.f.properties.h+"/"+it.f.properties.v+"/"+it.th,points=cache.get(key);if(!points){points=terminals(it);cache.set(key,points);}return points.slice();}
 spans.forEach(function(pair){
   var a=cachedTerminals(pair[0]),b=cachedTerminals(pair[1]);if(a.length!==b.length)return;
   for(var i=0;i<a.length;i+=2){if(i+1<a.length&&a.length!==3&&a[i].distanceToSquared(b[i])+a[i+1].distanceToSquared(b[i+1])>a[i].distanceToSquared(b[i+1])+a[i+1].distanceToSquared(b[i])){var tmp=b[i];b[i]=b[i+1];b[i+1]=tmp;}}
   if(a.length===3&&a[0].distanceToSquared(b[0])>a[0].distanceToSquared(b[2]))b.reverse();
   a.forEach(function(A,i){
     var B=b[i],d=Math.hypot(B.x-A.x,B.y-A.y),sag=Math.min(d*.035,Math.max(0,Math.min(A.z,B.z))*.15);
     var key=cellKey((A.x+B.x)/2,(A.y+B.y)/2,chunk),out=cells.get(key);
     if(!out){out={vertices:[],indices:[]};cells.set(key,out);}
     appendWire(out,A,B,radius,sag,sagSegments(sag,map.getZoom(),map.getPitch()));
   });
 });
 for(const out of cells.values()){
   if(!out.indices.length)continue;
   const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(out.vertices,3));g.setIndex(out.indices);g.computeBoundingSphere();
   const m=new T.Mesh(g,wireMaterial);m.userData.vePowerRole="conductors";m.dispose=function(){g.dispose();};scene.add(m);meshes.push(m);
 }
}
var oldWires=obsWires;obsWires=function(keys,W,E,Sb,N,out){if(ready)collectWires(keys,W,E,Sb,N,out);else oldWires(keys,W,E,Sb,N,out);};

function rebuild(){
 if(!ready)return;
 meshes.forEach(function(m){scene.remove(m);m.dispose();});meshes=[];
 if(!items.length&&!spans.length)return;
 origin=maplibregl.MercatorCoordinate.fromLngLat((items[0]||spans[0][0]).f.geometry.coordinates,0);
 chunk=origin.meterInMercatorCoordinateUnits()*900;projectionOffset.makeTranslation(origin.x,origin.y,0);
 var lists=new Map(), dummy=new T.Object3D(), axis=new T.Vector3(0,0,1);
 items.forEach(function(it){var f=it.f,p=f.properties,H=Math.abs(p.h),v=obsCls(+p.v),co=f.geometry.coordinates,el=map.queryTerrainElevation?map.queryTerrainElevation(co):0;
 var mc=maplibregl.MercatorCoordinate.fromLngLat(co,Number.isFinite(el)?el:0),scale=mc.meterInMercatorCoordinateUnits(),th=it.th;
 function point(a){return new T.Vector3(mc.x-origin.x+scale*(a[0]*Math.cos(th)-a[1]*Math.sin(th)),mc.y-origin.y-scale*(a[0]*Math.sin(th)+a[1]*Math.cos(th)),mc.z+a[2]*scale);}
 var key=cellKey(mc.x-origin.x,mc.y-origin.y,chunk),bucket=lists.get(key);if(!bucket){bucket=[[],[],[]];lists.set(key,bucket);}
 function beam(a,b,w,mat){var A=point(a),B=point(b),d=B.clone().sub(A);if(!d.length())return;dummy.position.copy(A).add(B).multiplyScalar(.5);dummy.quaternion.setFromUnitVectors(axis,d.clone().normalize());dummy.scale.set(w*scale,w*scale,d.length());dummy.updateMatrix();bucket[mat].push(dummy.matrix.clone());}
 if(v===20){beam([0,0,0],[0,0,H],.36,1);beam([0,-1.5,H*.92],[0,1.5,H*.92],.14,0);[-1.2,0,1.2].forEach(function(y){beam([0,y,H*.92],[0,y,H*.92+.28],.13,2);});return;}
 var spec=(OBS.idx.towers||{})[String(v)]||{h:27.5,low:16},s=H/(spec.h||H),base=(v===400?3.5:v===220?2.8:2.1)*s,top=.38*s,n=7,w=.13*s;
 function corners(j){var z=H*j/n,r=base+(top-base)*j/n;return [[-r,-r,z],[r,-r,z],[r,r,z],[-r,r,z]];}
 for(var j=0;j<n;j++){var a=corners(j),b=corners(j+1);for(var k=0;k<4;k++){var l=(k+1)%4;beam(a[k],b[k],w*1.6,0);beam(a[k],a[l],w,0);beam(a[k],b[l],w*.75,0);beam(a[l],b[k],w*.75,0);}}
 var low=Math.min(spec.low*s,H*.75),arms=v===400?[[0,15],[(H-low)*.6/s,12]]:v===220?[[0,12],[6,9.6]]:[[0,7],[3.5,9],[7,7]];
 arms.forEach(function(a){var z=low+a[0]*s;if(z>=H)return;var r=base+(top-base)*z/H,L=a[1]*s/2;[-1,1].forEach(function(sign){var tip=[0,sign*L,z];[-1,1].forEach(function(side){beam([side*r,sign*r,z],tip,w*1.4,0);beam([side*r,sign*r,Math.min(H,z+1.5*s)],tip,w,0);});beam(tip,[0,sign*L,z-.65*s],w*1.2,2);});});
 });
 lists.forEach(function(bucket){bucket.forEach(function(list,i){if(!list.length)return;var m=new T.InstancedMesh(geom,mats[i],list.length);list.forEach(function(a,j){m.setMatrixAt(j,a);});m.instanceMatrix.needsUpdate=true;m.computeBoundingSphere();m.userData.vePowerRole="supports";scene.add(m);meshes.push(m);});});
 drawWires(); map.triggerRepaint();
}
// Incoming network tiles often arrive together; coalesce their CPU work.
function scheduleRebuild(){if(!ready||rebuildTimer)return;rebuildTimer=setTimeout(function(){rebuildTimer=0;rebuild();},80);}
layer={id:'via-power-mesh',type:'custom',renderingMode:'3d',onAdd:function(m,gl){scene=new T.Scene();camera=new T.Camera();scene.add(new T.AmbientLight(0xffffff,1.4));var light=new T.DirectionalLight(0xffffff,2);light.position.set(-1,-1,2);scene.add(light);renderer=new T.WebGLRenderer({canvas:m.getCanvas(),context:gl,antialias:true});renderer.autoClear=false;ready=true;rebuild();},render:function(gl,matrix){if(!origin||!meshes.length||!OBS.on||window.wxMode!=='3d'||map.getZoom()<OBS_Z_3D-.5)return;matrix=matrix&&matrix.defaultProjectionData?matrix.defaultProjectionData.mainMatrix:matrix;if(!matrix||matrix.length!==16)return;camera.projectionMatrix.fromArray(matrix).multiply(projectionOffset);renderer.resetState();renderer.render(scene,camera);},onRemove:function(){ready=false;clearTimeout(rebuildTimer);rebuildTimer=0;meshes.forEach(function(m){scene.remove(m);m.dispose();});meshes=[];renderer?.dispose();scene=renderer=null;}};
var old=obsShape;obsShape=function(f,dir,out){if(ready&&eligible(f.properties)){var co=f.geometry.coordinates,S=OBS.idx.scale;items.push({f:f,th:dir[Math.round(co[0]*S)+','+Math.round(co[1]*S)]||0});return;}old(f,dir,out);};
var push=obs3dPush,qualityKey='';obs3dPush=function(keys){if(OBS.on&&window.wxMode==='3d'&&map.getZoom()>=OBS_Z_3D-.5&&!map.getLayer(layer.id)){try{map.addLayer(layer);OBS.shown3d='';}catch(e){console.warn('Power mesh unavailable',e);}}
 var prev=OBS.shown3d, prior=items, priorSpans=spans;items=[];spans=[];push(keys);var quality=(map.getZoom()>=17?'near':Math.ceil(map.getZoom()))+'/'+(map.getPitch()>65);if(prev===OBS.shown3d){items=prior;spans=priorSpans;if(quality!==qualityKey){qualityKey=quality;scheduleRebuild();}return;}qualityKey=quality;scheduleRebuild();};
map.on('moveend',function(){if(!OBS.on||window.wxMode!=='3d'){items=[];spans=[];scheduleRebuild();}});
})();

