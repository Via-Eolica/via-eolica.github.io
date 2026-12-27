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
 // Encode the actual count and whether any other sight lines are unknown.
 // 0 is outside the analysed radius; 1 means exactly zero visible, 2 means
 // zero confirmed but unknown sight lines, 3 exactly one, 4 at least one, etc.
 // Sum and sum-of-squares integral images detect uniform rectangles in O(1).
 // The largest possible uint16-derived code squared times 400,000 is <2^53.
 const stride=w+1,counts=new Float64Array((w+1)*(h+1)),squares=new Float64Array(counts.length);
 const statistics={visibleCells:0,screenedCells:0,unknownCells:0};
 for(let y=0;y<h;y++){let sum=0,sq=0;for(let x=0;x<w;x++){
  const i=y*w+x,n=result.visible[i],u=result.unknown[i],covered=result.covered[i];
  if(!Number.isInteger(n)||n<0||n>65535||!Number.isInteger(u)||u<0||!Number.isInteger(covered)||covered<0||n+u>covered)throw Error("Invalid viewshed counts");
  const code=covered?1+2*n+Number(u>0):0;
  if(covered)statistics[n>0?"visibleCells":u>0?"unknownCells":"screenedCells"]++;
  sum+=code;sq+=code*code;
  counts[(y+1)*stride+x+1]=counts[y*stride+x+1]+sum;
  squares[(y+1)*stride+x+1]=squares[y*stride+x+1]+sq;
 }}
 const sumRect=(array,x0,y0,x1,y1)=>array[y1*stride+x1]-array[y0*stride+x1]-array[y1*stride+x0]+array[y0*stride+x0];
 const xs=Array.from({length:w+1},(_,x)=>C.unproject(g.minX+x*p,g.minY)[0]);
 const ys=Array.from({length:h+1},(_,y)=>C.unproject(g.minX,g.minY+y*p)[1]);
 const bbox=[xs[0],ys[h],xs[w],ys[0]];
 const rect=(x0,y0,x1,y1)=>[xs[x0],ys[y1],xs[x1],ys[y0]];
 function measure(f,bb=t.bbox(f)){
  const out={visible:0,screened:0,unknown:0,total:0,bands:[]};
  if(!overlap(bb,bbox))return out;
  const a=C.project(bb[0],bb[3]),b=C.project(bb[2],bb[1]);
  const x0=Math.max(0,Math.floor((a[0]-g.minX)/p)),x1=Math.min(w,Math.ceil((b[0]-g.minX)/p));
  const y0=Math.max(0,Math.floor((a[1]-g.minY)/p)),y1=Math.min(h,Math.ceil((b[1]-g.minY)/p));
  if(x1<=x0||y1<=y0)return out;
  const parts=new Map();let total=null;
  function cut(i,j,k,l){
   const q=rect(i,j,k,l);
   if(!overlap(bb,q))return;
   const n=(k-i)*(l-j),sum=sumRect(counts,i,j,k,l);
   if(sum===0)return;
   const code=sum/n;
   if(Number.isInteger(code)&&sumRect(squares,i,j,k,l)===n*code*code){
    let area;
    if(q[0]<=bb[0]&&q[1]<=bb[1]&&q[2]>=bb[2]&&q[3]>=bb[3])area=total??=sphericalArea(f);
    else{const clipped=t.intersect(f,t.bboxPolygon(q));area=clipped?sphericalArea(clipped):0;}
    if(!Number.isFinite(area)||area<0)throw Error("Invalid intersection area");
    if(area>0)parts.set(code,(parts.get(code)||0)+area);return;
   }
   if(k-i>=l-j&&k-i>1){const mid=(i+k)>>1;cut(i,j,mid,l);cut(mid,j,k,l);}
   else if(l-j>1){const mid=(j+l)>>1;cut(i,j,k,mid);cut(i,mid,k,l);}
   else throw Error("Inconsistent viewshed cell");
  }
  cut(x0,y0,x1,y1);
  const inside=[...parts.values()].reduce((a,b)=>a+b,0);
  if(inside<=areaFloor)return out;
  total??=sphericalArea(f);
  if(!positive(total)||inside>total+Math.max(.05,total*1e-6))throw Error("Intersection exceeds original polygon area: "+JSON.stringify({id:f.properties?.PHBIDENT||f.properties?.cadnum,geometry:f.geometry?.type,inside,total,parts:[...parts]}));
  const scale=inside>total?total/inside:1;
  const bands=[...parts].map(([code,area])=>({visible_turbines:Math.floor((code-1)/2),uncertain:(code-1)%2===1,area_m2:area*scale}));
  return {visible:bands.reduce((a,b)=>a+(b.visible_turbines>0?b.area_m2:0),0),screened:bands.reduce((a,b)=>a+(b.visible_turbines===0&&!b.uncertain?b.area_m2:0),0),unknown:bands.reduce((a,b)=>a+(b.visible_turbines===0&&b.uncertain?b.area_m2:0),0),total,bands};
 }
 return {bbox,measure,cell:g.cell,statistics};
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
 const lands=new Map(source.lands.map(x=>[x.code,x])),groups=totals(source.lands,level),classes=new Map(),bands=new Map();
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
  for(const band of h.bands)addBand(bands,{...band,scope:row.key,basis_m2:band.area_m2*ratio});
  if(h.visible>areaFloor){
   const c=source.category(f.properties||{});const key=JSON.stringify([row.key,c.label]);
   let group=classes.get(key);if(!group){group={scope:row.key,category:c.label,color:c.color||null,visible_m2:0,count:0};classes.set(key,group);}
   group.visible_m2+=h.visible;group.count++;
  }
 }});
 cancelled();
 const rows=finalize(groups, bands);
 return {rows,bands:[...bands.values()],classes:[...classes.values()],visited,intersected,basis:source.basis,source:source.id,revision:source.revision};
}
function addBand(bands,b){
 const key=JSON.stringify([b.scope,b.visible_turbines,b.uncertain]);
 let row=bands.get(key);
 if(!row){row={scope:b.scope,visible_turbines:b.visible_turbines,uncertain:b.uncertain,area_m2:0,basis_m2:0};bands.set(key,row);}
 row.area_m2+=b.area_m2;row.basis_m2+=b.basis_m2;
}
function finalize(groups,bands){
 const perScope=new Map();
 for(const b of bands.values()){
  let r=perScope.get(b.scope);if(!r){r={total:0,basis:0,visible:0,uncertain:0,max:0,weighted:0};perScope.set(b.scope,r);}
  r.total+=b.area_m2;r.basis+=b.basis_m2;
  if(b.visible_turbines>0)r.visible+=b.area_m2;
  if(b.uncertain)r.uncertain+=b.area_m2;
  r.max=Math.max(r.max,b.visible_turbines);r.weighted+=b.area_m2*b.visible_turbines;
 }

 const rows=[...groups.values()].filter(r=>r.in_radius_count>0);
 for(const r of rows){
  r.radius_m2=r.visible_m2+r.screened_m2+r.unknown_m2;
  r.radius_basis_m2=r.visible_basis_m2+r.screened_basis_m2+r.unknown_basis_m2;
  const band=perScope.get(r.key),tol=Math.max(.05,r.radius_m2*1e-8);
  if(!band||Math.abs(band.total-r.radius_m2)>tol||Math.abs(band.visible-r.visible_m2)>tol||Math.abs(band.basis-r.radius_basis_m2)>Math.max(.05,r.radius_basis_m2*1e-8))throw Error("Turbine count distribution does not reconcile: "+r.name);
  r.max_visible_turbines=band.max;r.mean_confirmed_turbines=band.weighted/band.total;r.uncertain_count_m2=band.uncertain;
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
 const lands=new Map(source.lands.map(x=>[x.code,x])),groups=totals(source.lands,level),classes=new Map(),bands=new Map();
 for(const r of landReport.rows){
  const land=lands.get(r.key),target=groups.get(scopeKey(land,level));
  for(const key of ["in_radius_count","visible_count","unknown_count","visible_m2","screened_m2","unknown_m2","visible_basis_m2","screened_basis_m2","unknown_basis_m2"])target[key]+=r[key];
 }
 for(const c of landReport.classes){
  const scope=scopeKey(lands.get(c.scope),level),key=JSON.stringify([scope,c.category]);
  let v=classes.get(key);if(!v){v={...c,scope,count:0,visible_m2:0};classes.set(key,v);}v.count+=c.count;v.visible_m2+=c.visible_m2;
 }
 for(const b of landReport.bands)addBand(bands,{...b,scope:scopeKey(lands.get(b.scope),level)});
 return {...landReport,rows:finalize(groups,bands),bands:[...bands.values()],classes:[...classes.values()]};
}
return {raster,calculate,regroup,totals,scopeKey,sphericalArea};

});
