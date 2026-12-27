/* GPL-3.0-or-later. Visual turbine shadows on actual receiver geometry.
   Rays are tested against the lightweight turbine silhouettes in model metres.
   No third-party data; DEM/CHM remain the map's existing sources.
   Not a shadow-flicker assessment. */
(function(root){
"use strict";
const MAX=16,WORLD=40075016.68557849,CELL=256/(WORLD*Math.cos(43*Math.PI/180)),LIMIT=6000;
const GLSL=`
uniform int veShadowCount;
uniform vec4 veShadowCaster[${MAX}];
uniform vec4 veShadowAngle[${MAX}];
uniform float veShadowVertical[${MAX}];
uniform vec2 veShadowTower[${MAX}];
uniform vec4 veShadowShape; // hub height, base radius, top radius, blade radius
uniform vec3 veShadowHub;
uniform vec3 veShadowRotor;
uniform vec2 veShadowTilt;
uniform vec3 veShadowSun;
uniform float veShadowStrength;
varying vec3 veShadowPosition;
vec2 veUnyaw(vec2 p,vec2 a){return vec2(a.x*p.x+a.y*p.y,-a.y*p.x+a.x*p.y);}
vec3 veUntilt(vec3 p){return vec3(p.x,veShadowTilt.x*p.y-veShadowTilt.y*p.z,veShadowTilt.y*p.y+veShadowTilt.x*p.z);}
float veBlade(vec2 p){
  float r=p.y/veShadowShape.w, c=p.x/veShadowShape.w;
  float lo=-mix(.025,.042,clamp((r-.13)/.23,0.,1.));
  lo*=min(clamp(r/.13,0.,1.),clamp((1.-r)/.30,0.,1.));
  float hi=.018*min(clamp(r/.21,0.,1.),clamp((1.-r)/.35,0.,1.));
  float edge=min(min(r,1.-r),min(c-lo,hi-c))*veShadowShape.w;
  return smoothstep(-.25,.25,edge);
}
float veBox(vec3 p,vec3 d,vec3 b){
  vec3 safeD=vec3(d.x>=0.?max(d.x,1.e-6):min(d.x,-1.e-6),d.y>=0.?max(d.y,1.e-6):min(d.y,-1.e-6),d.z);
  vec3 a=(-b-p)/safeD,c=(b-p)/safeD,l=min(a,c),h=max(a,c);
  return step(max(0.,max(l.x,max(l.y,l.z))),min(h.x,min(h.y,h.z)));
}
float veTurbineShade(){
  if(veShadowCount==0 || veShadowStrength<=0.)return 0.;
  float hit=0.;
  // The horizontal sunlight direction defines a conservative shadow corridor.
  // Any ray outside it cannot hit tower, nacelle or rotor, at ANY receiver height.
  float veHorizontal=length(veShadowSun.xy);
  vec2 veAxis=veShadowSun.xy/max(veHorizontal,1.e-6);
  for(int i=0;i<${MAX};i++){
    if(i>=veShadowCount)break;
    vec4 c=veShadowCaster[i],a=veShadowAngle[i];
    vec3 p=(veShadowPosition-c.xyz)/c.w;
    float v=max(.01,veShadowVertical[i]),h=veShadowShape.x*v;
    if(p.z > h+veShadowShape.w+10.)continue;
    if(dot(p.xy,p.xy)>64000000.)continue;
    float vePad=max(veShadowShape.w+10.,max(veShadowTower[i].x,veShadowShape.y)+4.);
    if(veHorizontal>1.e-6){
      float across=abs(p.x*veAxis.y-p.y*veAxis.x);
      float sunward=dot(p.xy,veAxis);
      if(across>vePad||sunward>vePad)continue;
    }
    vec3 d=veShadowSun;
    p.xy=veUnyaw(p.xy,a.xy);d.xy=veUnyaw(d.xy,a.xy);
    float t0=max(0.,-p.z/d.z),t1=(h-p.z)/d.z;
    if(t1>=t0){
      float t=clamp(-dot(p.xy,d.xy)/max(dot(d.xy,d.xy),1.e-8),t0,t1);
      vec2 tower=veShadowTower[i].x>0.?veShadowTower[i]:veShadowShape.yz;
      float r=mix(tower.x,tower.y,clamp((p.z+t*d.z)/h,0.,1.));
      hit=max(hit,1.-smoothstep(r-.25,r+.25,length(p.xy+t*d.xy)));
    }
    if(hit>.995)break;
    vec3 dz=vec3(0.,0.,h-veShadowShape.x);
    hit=max(hit,veBox(p-veShadowHub-dz-vec3(0.,1.5,0.),d,vec3(1.6,3.4,1.6*v)));
    vec3 rp=veUntilt(p-veShadowRotor-dz),rd=veUntilt(d);
    if(abs(rd.y)>1.e-6){
      float t=-rp.y/rd.y;
      if(t>=0.){
        vec2 q=rp.xz+t*rd.xz;
        q=vec2(a.z*q.x+a.w*q.y,-a.w*q.x+a.z*q.y);
        if(dot(q,q)<(veShadowShape.w+.4)*(veShadowShape.w+.4)){
          hit=max(hit,veBlade(q));
          hit=max(hit,veBlade(vec2(-.5*q.x-.866025404*q.y,.866025404*q.x-.5*q.y)));
          hit=max(hit,veBlade(vec2(-.5*q.x+.866025404*q.y,-.866025404*q.x-.5*q.y)));
        }
      }
    }
    if(hit>.995)break;
  }
  return hit*veShadowStrength;
}`;
let current={rows:[],revision:0,strength:0,sun:{east:0,south:0,up:1},shape:null},owner=null,animationFrame=0;
function animate(){animationFrame++;}
function intersects(row,b){
  if(row.bounds[0]>b[2]||row.bounds[1]>b[3]||row.bounds[2]<b[0]||row.bounds[3]<b[1])return false;
  const x=(b[0]+b[2])/2-row.x,y=(b[1]+b[3])/2-row.y,hx=(b[2]-b[0])/2,hy=(b[3]-b[1])/2;
  const along=x*row.dx+y*row.dy,cross=-x*row.dy+y*row.dx,ar=Math.abs(row.dx)*hx+Math.abs(row.dy)*hy,cr=Math.abs(row.dy)*hx+Math.abs(row.dx)*hy;
  return along+ar>=-row.pad&&along-ar<=row.range+row.pad&&Math.abs(cross)<=row.pad+cr;
}
function makeRow(d,sun,shape){
  const horizontal=Math.hypot(sun.east,sun.south),dx=horizontal>1.e-8?-sun.east/horizontal:1,dy=horizontal>1.e-8?-sun.south/horizontal:0;
   
   
  const pad=(shape.radius+10)*d.scale;
  const verticalScale=d.verticalScale??d.scale;
  const range=Math.min(LIMIT*d.groundScale,(shape.hub.z*verticalScale+(shape.radius+10)*d.scale+180*d.groundScale)*horizontal/Math.max(.035,sun.up));
  const x=d.anchor.x,y=d.anchor.y,ex=x+dx*range,ey=y+dy*range;
  return {x,y,z:d.baseZ,scale:d.scale,dx,dy,pad,range,bounds:[Math.min(x,ex)-pad,Math.min(y,ey)-pad,Math.max(x,ex)+pad,Math.max(y,ey)+pad],d};
}
function publish(token,displayed,solar,shape){
  owner=token;
  const sun=solar?.sun,strength=sun&&!solar.night&&sun.elevation>2?.30*Math.min(1,(sun.elevation-2)/6):0;
  current={rows:strength?displayed.map(d=>makeRow(d,sun,shape)):[],revision:current.revision+1,strength,sun:sun||{east:0,south:0,up:1},shape};
}
function clear(token){if(owner===token){owner=null;current={...current,rows:[],strength:0,revision:current.revision+1};}}
function select(bounds,rows=current.rows){
  const x=(bounds[0]+bounds[2])/2,y=(bounds[1]+bounds[3])/2;
  return rows.filter(r=>intersects(r,bounds)).sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y)).slice(0,MAX);
}
function receiver(T,origin,bounds){
  const uniforms={
    veShadowCount:{value:0},veShadowCaster:{value:Array.from({length:MAX},()=>new T.Vector4())},veShadowAngle:{value:Array.from({length:MAX},()=>new T.Vector4())},
    veShadowVertical:{value:new Float32Array(MAX).fill(1)},veShadowShape:{value:new T.Vector4()},veShadowHub:{value:new T.Vector3()},veShadowRotor:{value:new T.Vector3()},
    veShadowTower:{value:Array.from({length:MAX},()=>new T.Vector2(0,0))},
    veShadowTilt:{value:new T.Vector2()},veShadowSun:{value:new T.Vector3(0,0,1)},veShadowStrength:{value:0}
  };
  let rev=-1,frame=-1,rows=[];
  function update(){
    const u=uniforms;
    if(rev!==current.revision){
      rev=current.revision;rows=select(bounds);frame=-1;
      u.veShadowCount.value=rows.length;u.veShadowStrength.value=current.strength;
      const sun=current.sun,sh=current.shape;
      if(rows.length&&sh){
        u.veShadowSun.value.set(sun.east,sun.south,sun.up);
        u.veShadowShape.value.set(sh.hub.z,sh.base,sh.top,sh.radius);u.veShadowHub.value.copy(sh.hub);u.veShadowRotor.value.copy(sh.rotor);
        u.veShadowTilt.value.set(Math.cos(sh.tilt),Math.sin(sh.tilt));
        rows.forEach((r,i)=>{
          u.veShadowCaster.value[i].set(r.x-origin.x,r.y-origin.y,r.z,r.scale);
          u.veShadowVertical.value[i]=(r.d.verticalScale??r.scale)/r.scale;
          u.veShadowTower.value[i].set(...(r.d.towerRadii||[0,0]));
          const yaw=r.d.yaw;r.cosYaw=Math.cos(yaw);r.sinYaw=Math.sin(yaw);
        });
      }
    }
    if(frame===animationFrame)return;
    frame=animationFrame;
    rows.forEach((r,i)=>{const spin=r.d.shadowSpin||0;u.veShadowAngle.value[i].set(r.cosYaw,r.sinYaw,Math.cos(spin),Math.sin(spin));});
  }
  return {uniforms,update};
}
function vegetationMaterial(T,material,origin,bounds,sharedReceiver){
  const mat=material.clone(),state=sharedReceiver||receiver(T,origin,bounds);
  root.veSolarScene?.correctSurfaceMaterial(T,mat);
  const old=mat.onBeforeCompile,oldKey=mat.customProgramCacheKey?.();
  mat.onBeforeCompile=shader=>{
    old?.call(mat,shader);Object.assign(shader.uniforms,state.uniforms);
    shader.vertexShader="varying vec3 veShadowPosition;\n"+shader.vertexShader.replace("#include <project_vertex>",`#include <project_vertex>
      vec4 veP=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        veP=instanceMatrix*veP;
      #endif
      veShadowPosition=(modelMatrix*veP).xyz;`);
    shader.fragmentShader=GLSL+"\n"+shader.fragmentShader.replace("#include <opaque_fragment>","outgoingLight *= 1.0-veTurbineShade();\n#include <opaque_fragment>");
  };
  mat.customProgramCacheKey=()=>oldKey+"/ve-turbine-shadow-receiver-v5";
   
   
  mat.userData.veShadowReceiver=state;
  return mat;
}
function terrainMaterial(T,origin,bounds){
  const state=receiver(T,origin,bounds);
  const material=new T.ShaderMaterial({transparent:true,depthWrite:false,depthTest:true,side:T.DoubleSide,
    polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,uniforms:state.uniforms,
    vertexShader:`varying vec3 veShadowPosition;void main(){veShadowPosition=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:GLSL+`\nvoid main(){float a=veTurbineShade();if(a<.003)discard;gl_FragColor=vec4(.153,.192,.145,a);}`});
  return {material,state};
}
function cellBounds(x,y){return [x*CELL,y*CELL,(x+1)*CELL,(y+1)*CELL];}
function plannedCells(rows,center,extent){
  const keys=new Map();
  for(const r of rows){
    const b=r.bounds;
    for(let y=Math.floor(b[1]/CELL);y<=Math.floor(b[3]/CELL);y++)for(let x=Math.floor(b[0]/CELL);x<=Math.floor(b[2]/CELL);x++){
      const box=cellBounds(x,y),key=x+"/"+y;
      if(keys.has(key)||!intersects(r,box))continue;
      if(extent&&(box[2]<extent.min.x||box[0]>extent.max.x||box[3]<extent.min.y||box[1]>extent.max.y))continue;
      keys.set(key,{key,box,distance:Math.hypot((box[0]+box[2])/2-center.x,(box[1]+box[3])/2-center.y)});
    }
  }
  return [...keys.values()].sort((a,b)=>a.distance-b.distance).slice(0,192);
}
function terrainReceiver(T,ML,map,origin,scene){
  let cells=new Map(),pending=[],lastKey="",terrainRevision=0,lastRevision=0,terrainDirtyAt=0;
  function release(t){scene.remove(t.mesh);t.mesh.geometry.dispose();t.mesh.material.dispose();}
  function reset(){for(const t of cells.values())release(t);cells.clear();pending=[];lastKey="";}
  function invalidate(){terrainDirtyAt=performance.now()+240;map.triggerRepaint();}
  function build(job,n){
    const b=job.box,pos=[],idx=[],hasTerrain=!!map.getTerrain?.(),valid=[];
    let count=0;
    for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
      const xx=b[0]+(b[2]-b[0])*i/n,yy=b[1]+(b[3]-b[1])*j/n,m=new ML.MercatorCoordinate(xx,yy,0),ll=m.toLngLat();
      const e=hasTerrain?map.queryTerrainElevation(ll):0,meter=m.meterInMercatorCoordinateUnits();
      const ok=Number.isFinite(e);valid.push(ok);if(ok)count++;
       
      pos.push(xx-origin.x,yy-origin.y,((ok?e:0)+(hasTerrain?.8:0.03))*meter);
    }
    if(!count)return null;
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const a=j*(n+1)+i,b=a+1,c=a+n+1,d=c+1;
      if(valid[a]&&valid[b]&&valid[c])idx.push(a,b,c);
      if(valid[b]&&valid[c]&&valid[d])idx.push(b,d,c);
    }
    if(!idx.length)return null;
    const geo=new T.BufferGeometry();geo.setAttribute("position",new T.Float32BufferAttribute(pos,3));geo.setIndex(idx);geo.computeBoundingSphere();
    const {material,state}=terrainMaterial(T,origin,job.box),mesh=new T.Mesh(geo,material);
    mesh.userData.veTurbineShadowTerrain=true;mesh.renderOrder=1;mesh.onBeforeRender=()=>{state.update();material.uniformsNeedUpdate=true;};
    return {mesh,n,revision:terrainRevision};
  }
  function update(footprint){
    if(!current.strength||!current.rows.length){if(cells.size||pending.length)reset();return;}
    if(terrainDirtyAt&&performance.now()>=terrainDirtyAt){terrainDirtyAt=0;terrainRevision++;}
    const zoom=map.getZoom(),n=zoom>=16?20:zoom>=14?12:6;
    const center=ML.MercatorCoordinate.fromLngLat(map.getCenter()),extent=footprint?{min:{x:footprint.min.x+origin.x,y:footprint.min.y+origin.y},max:{x:footprint.max.x+origin.x,y:footprint.max.y+origin.y}}:null;
    if(lastRevision!==current.revision||lastKey!==n+"/"+terrainRevision){
      lastRevision=current.revision;lastKey=n+"/"+terrainRevision;
      const wanted=plannedCells(current.rows,center,extent),keys=new Set(wanted.map(t=>t.key));
      for(const [key,t] of cells)if(!keys.has(key)){release(t);cells.delete(key);}
      pending=wanted.filter(j=>{const t=cells.get(j.key);return !t||t.n!==n||t.revision!==terrainRevision;});
    }
    const start=performance.now();let built=0;
    while(pending.length&&built<6&&(built===0||performance.now()-start<5)){
      const job=pending.shift(),existing=cells.get(job.key),t=build(job,n);built++;
      if(t){if(existing)release(existing);cells.set(job.key,t);scene.add(t.mesh);}
    }
    if(pending.length)map.triggerRepaint();
  }
  return {update,invalidate,dispose:reset};
}
const api={GLSL,MAX,CELL,makeRow,intersects,plannedCells,select,publish,clear,animate,receiver,vegetationMaterial,terrainReceiver};
if(typeof module==="object"&&module.exports)module.exports=api;else root.VETurbineShadows=api;
})(typeof window!=="undefined"?window:globalThis);
