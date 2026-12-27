/* Via Eolica – zonal statistics from original polygons and computed viewshed cells. GPL-3.0-or-later. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.VeViewshedZonalCore=api;})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
const overlap=(a,b)=>a[0]<b[2]&&b[0]<a[2]&&a[1]<b[3]&&b[1]<a[3];
const positive=x=>Number.isFinite(x)&&x>0;
const tick=()=>new Promise(r=>setTimeout(r,0));
const areaFloor=1e-6;
const R=6378137,RAD=Math.PI/180;
// Exact line integral on the sphere for straight segments in lon/lat.
// Turf's trapezoidal spherical ring area changes slightly when one long edge
// is subdivided by cell boundaries. Integrating sin(latitude) along the edge
// is additive under that subdivision and preserves the original surface.
function sphericalArea(f){
 const geometry=f?.geometry||f,polygons=geometry.type==="Polygon"?[geometry.coordinates]:geometry.type==="MultiPolygon"?geometry.coordinates:null;
 if(!polygons)throw Error("Non-polygon geometry");
 function ringArea(ring){
  if(ring.length<4)throw Error("Invalid polygon ring");
  const ref=Math.sin(ring[0][1]*RAD);let sum=0;
  for(let i=1;i<ring.length;i++){
   const a=ring[i-1],b=ring[i],lat0=a[1]*RAD,lat1=b[1]*RAD,half=(lat1-lat0)/2;
   const sinc=Math.abs(half)<1e-7?1-half*half/6:Math.sin(half)/half;
   sum+=(b[0]-a[0])*RAD*(Math.sin((lat0+lat1)/2)*sinc-ref);
  }
  return Math.abs(sum)*R*R;
 }
 return polygons.reduce((sum,rings)=>sum+ringArea(rings[0])-rings.slice(1).reduce((a,r)=>a+ringArea(r),0),0);
}

function raster(result,C,t){
 const g=result?.extent,w=g?.width,h=g?.height,p=g?.pixel;
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||!positive(p)||w*h>400000||![g.minX,g.minY,g.maxX,g.maxY].every(Number.isFinite)||![result.covered,result.visible,result.unknown].every(a=>a?.length===w*h))throw Error("Invalid viewshed grid");
 // Three mutually exclusive integral images. Confirmed visibility to >=1 WTG
 // wins even if other WTGs have unknown sight lines. Unknown never becomes zero.
 const stride=w+1,prefix=[null,...[1,2,3].map(()=>new Uint32Array((w+1)*(h+1)))];
 for(let y=0;y<h;y++){const sums=[0,0,0,0];for(let x=0;x<w;x++){
  const i=y*w+x,c=result.covered[i]?(result.visible[i]>0?1:result.unknown[i]>0?3:2):0;
  if(c)sums[c]++;
  for(let k=1;k<=3;k++)prefix[k][(y+1)*stride+x+1]=prefix[k][y*stride+x+1]+sums[k];
 }}
 const sum=(k,x0,y0,x1,y1)=>{const a=prefix[k];return a[y1*stride+x1]-a[y0*stride+x1]-a[y1*stride+x0]+a[y0*stride+x0];};
 const xs=Array.from({length:w+1},(_,x)=>C.unproject(g.minX+x*p,g.minY)[0]);
 const ys=Array.from({length:h+1},(_,y)=>C.unproject(g.minX,g.minY+y*p)[1]);
 const bbox=[xs[0],ys[h],xs[w],ys[0]];
 const rect=(x0,y0,x1,y1)=>[xs[x0],ys[y1],xs[x1],ys[y0]];
 function measure(f,bb=t.bbox(f)){
  const out={visible:0,screened:0,unknown:0,total:0};
  if(!overlap(bb,bbox))return out;
  const a=C.project(bb[0],bb[3]),b=C.project(bb[2],bb[1]);
  const x0=Math.max(0,Math.floor((a[0]-g.minX)/p)),x1=Math.min(w,Math.ceil((b[0]-g.minX)/p));
  const y0=Math.max(0,Math.floor((a[1]-g.minY)/p)),y1=Math.min(h,Math.ceil((b[1]-g.minY)/p));
  if(x1<=x0||y1<=y0)return out;
  const parts=[0,0,0,0];let total=null;
  function cut(i,j,k,l){
   const q=rect(i,j,k,l);
   if(!overlap(bb,q))return;
   const n=(k-i)*(l-j),v=sum(1,i,j,k,l),s=sum(2,i,j,k,l),u=sum(3,i,j,k,l);
   if(v+s+u===0)return;
   const state=v===n?1:s===n?2:u===n?3:0;
   if(state){
    let area;
    if(q[0]<=bb[0]&&q[1]<=bb[1]&&q[2]>=bb[2]&&q[3]>=bb[3])area=total??=sphericalArea(f);
    else{const clipped=t.intersect(f,t.bboxPolygon(q));area=clipped?sphericalArea(clipped):0;}
    if(!Number.isFinite(area)||area<0)throw Error("Invalid intersection area");
    parts[state]+=area;return;
   }
   if(k-i>=l-j&&k-i>1){const mid=(i+k)>>1;cut(i,j,mid,l);cut(mid,j,k,l);}
   else if(l-j>1){const mid=(j+l)>>1;cut(i,j,k,mid);cut(i,mid,k,l);}
   else throw Error("Inconsistent viewshed cell");
  }
  cut(x0,y0,x1,y1);
  const inside=parts[1]+parts[2]+parts[3];
  if(inside<=areaFloor)return out;
  total??=sphericalArea(f);
  if(!positive(total)||inside>total+Math.max(.05,total*1e-6))throw Error("Intersection exceeds original polygon area: "+JSON.stringify({id:f.properties?.PHBIDENT||f.properties?.cadnum,geometry:f.geometry?.type,inside,total,parts}));
  const scale=inside>total?total/inside:1;
  return {visible:parts[1]*scale,screened:parts[2]*scale,unknown:parts[3]*scale,total};
 }
 return {bbox,measure,cell:g.cell,statistics:{visibleCells:sum(1,0,0,w,h),screenedCells:sum(2,0,0,w,h),unknownCells:sum(3,0,0,w,h)}};
}
function scopeKey(land,level){
 return level==="land"?land.code:level==="municipality"?land.municipalityKey:land.provinceKey;
}
function scopeTitle(land,level){
 return {key:scopeKey(land,level),name:level==="land"?land.land:level==="municipality"?land.municipality:land.province,
  en:level==="land"?land.landEn:level==="municipality"?land.municipalityEn:land.provinceEn,
  province:land.province,municipality:level==="province"?"":land.municipality,ekatte:level==="land"?land.code:""};
}
function totals(lands,level){
 const groups=new Map();
 for(const land of lands){
  if(!Number.isSafeInteger(land.n)||land.n<0||!Number.isFinite(land.a)||land.a<0)throw Error("Invalid scope totals");
  const key=scopeKey(land,level);if(!key)throw Error("Missing administrative scope");
  if(!groups.has(key))groups.set(key,{...scopeTitle(land,level),total_count:0,total_area_m2:0,missing_area:0,land_count:0,in_radius_count:0,visible_count:0,unknown_count:0,visible_m2:0,screened_m2:0,unknown_m2:0,visible_basis_m2:0,screened_basis_m2:0,unknown_basis_m2:0});
  const r=groups.get(key);r.total_count+=land.n;r.total_area_m2+=land.a;r.missing_area+=land.missing||0;r.land_count++;
 }
 return groups;
}
async function calculate({raster,source,level,progress,signal,t}){
 if(!["land","municipality","province"].includes(level))throw Error("Invalid administrative grouping");
 const cancelled=()=>{if(signal?.aborted)throw new DOMException("Aborted","AbortError");};
 const lands=new Map(source.lands.map(x=>[x.code,x])),groups=totals(source.lands,level),classes=new Map();
 let visited=0,intersected=0;
 await source.scan({bbox:raster.bbox,signal,progress,t,consume:async(f,bbox)=>{
  cancelled();visited++;
  if(visited%250===0){progress?.({phase:"intersection",visited,intersected});await tick();cancelled();}
  const b=bbox;
  if(!overlap(b,raster.bbox))return;
  const h=raster.measure(f,b);
  if(h.visible+h.screened+h.unknown<=areaFloor)return;
  const code=source.code(f),land=lands.get(code);
  if(!land)throw Error("Invalid or unassigned administrative code: "+String(code));
  const row=groups.get(scopeKey(land,level));
  const recorded=source.basis==="recorded"?Number(f.properties?.AREA):t.area(f);
  const ratio=positive(recorded)?recorded/h.total:0;
  row.in_radius_count++;intersected++;
  if(h.visible>areaFloor)row.visible_count++;
  if(h.unknown>areaFloor)row.unknown_count++;
  for(const k of ["visible","screened","unknown"]){row[k+"_m2"]+=h[k];row[k+"_basis_m2"]+=h[k]*ratio;}
  if(h.visible>areaFloor){
   const c=source.category(f.properties||{});const key=JSON.stringify([row.key,c.label]);
   let group=classes.get(key);if(!group){group={scope:row.key,category:c.label,color:c.color||null,visible_m2:0,count:0};classes.set(key,group);}
   group.visible_m2+=h.visible;group.count++;
  }
 }});
 cancelled();
 const rows=finalize(groups);
 return {rows,classes:[...classes.values()],visited,intersected,basis:source.basis,source:source.id,revision:source.revision};
}
function finalize(groups){
 const rows=[...groups.values()].filter(r=>r.in_radius_count>0);
 for(const r of rows){
  r.radius_m2=r.visible_m2+r.screened_m2+r.unknown_m2;
  r.radius_basis_m2=r.visible_basis_m2+r.screened_basis_m2+r.unknown_basis_m2;
  if(r.in_radius_count>r.total_count||r.radius_basis_m2>r.total_area_m2+Math.max(.5,r.total_area_m2*1e-5))throw Error("Scope totals do not reconcile: "+r.name);
  r.visible_percent=r.total_area_m2>0?100*r.visible_basis_m2/r.total_area_m2:null;
  r.radius_percent=r.total_area_m2>0?100*r.radius_basis_m2/r.total_area_m2:null;
  r.unknown_percent=r.total_area_m2>0?100*r.unknown_basis_m2/r.total_area_m2:null;
  r.visible_in_radius_percent=r.radius_m2>0?100*r.visible_m2/r.radius_m2:null;
 }
 rows.sort((a,b)=>b.visible_m2-a.visible_m2||b.radius_m2-a.radius_m2||String(a.key).localeCompare(String(b.key)));
 return rows;
}

function regroup(landReport,source,level){
 if(level==="land")return landReport;
 if(!["municipality","province"].includes(level))throw Error("Invalid grouping");
 const lands=new Map(source.lands.map(x=>[x.code,x])),groups=totals(source.lands,level),classes=new Map();
 for(const r of landReport.rows){
  const land=lands.get(r.key),target=groups.get(scopeKey(land,level));
  for(const key of ["in_radius_count","visible_count","unknown_count","visible_m2","screened_m2","unknown_m2","visible_basis_m2","screened_basis_m2","unknown_basis_m2"])target[key]+=r[key];
 }
 for(const c of landReport.classes){
  const scope=scopeKey(lands.get(c.scope),level),key=JSON.stringify([scope,c.category]);
  let v=classes.get(key);if(!v){v={...c,scope,count:0,visible_m2:0};classes.set(key,v);}v.count+=c.count;v.visible_m2+=c.visible_m2;
 }
 return {...landReport,rows:finalize(groups),classes:[...classes.values()]};
}
return {raster,calculate,regroup,totals,scopeKey,sphericalArea};

});
