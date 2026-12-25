/* Via Eolica - vector intersections and spatial indexing. GPL-3.0-or-later. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.VeSpatialStatistics=api;})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
const EPS=1e-10,MAX_FEATURES=120000,MAX_CANDIDATES=750000,MAX_DETAILS=200000;
const overlap=(a,b)=>a&&b&&a[0]<=b[2]+EPS&&a[2]+EPS>=b[0]&&a[1]<=b[3]+EPS&&a[3]+EPS>=b[1];
function bounds(g){
 if(g?.type==="Feature")g=g.geometry;
 if(!g)return null;
 let box=[Infinity,Infinity,-Infinity,-Infinity];
 function add(a){if(!Array.isArray(a))return;if(Number.isFinite(a[0])&&Number.isFinite(a[1])){
  box[0]=Math.min(box[0],a[0]);box[1]=Math.min(box[1],a[1]);box[2]=Math.max(box[2],a[0]);box[3]=Math.max(box[3],a[1]);
 }else a.forEach(add);}
 if(g.type==="GeometryCollection"){for(const part of g.geometries||[]){const b=bounds(part);if(b)box=merge(box,b);}}
 else add(g.coordinates);
 return box.every(Number.isFinite)?box:null;
}
function merge(a,b){return [Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[2],b[2]),Math.max(a[3],b[3])];}
function extent(items){return items.reduce((b,x)=>b?merge(b,x.box):x.box,null);}
function buildIndex(items){
 if(!items.length)return null;
 const box=extent(items);
 if(items.length<=16)return {box,items};
 const axis=box[2]-box[0]>=box[3]-box[1]?0:1;
 const sorted=items.slice().sort((a,b)=>(a.box[axis]+a.box[axis+2])-(b.box[axis]+b.box[axis+2]));
 const mid=sorted.length>>1;
 return {box,left:buildIndex(sorted.slice(0,mid)),right:buildIndex(sorted.slice(mid))};
}
function search(node,box,visit){
 if(!node||!overlap(node.box,box))return;
 if(node.items){for(const x of node.items)if(overlap(x.box,box))visit(x);}
 else{search(node.left,box,visit);search(node.right,box,visit);}
}
function parts(f){
 const g=f?.geometry;if(!g)return [];
 if(g.type==="GeometryCollection")return (g.geometries||[]).flatMap(geometry=>parts({...f,geometry}));
 return [f];
}
const isPoly=f=>/^(Multi)?Polygon$/.test(f.geometry.type);
const isLine=f=>/^(Multi)?LineString$/.test(f.geometry.type);
const isPoint=f=>/^(Multi)?Point$/.test(f.geometry.type);
const coordinates=f=>f.geometry.type==="Point"?[f.geometry.coordinates]:f.geometry.coordinates;
const lines=f=>f.geometry.type==="LineString"?[f.geometry.coordinates]:f.geometry.coordinates;
const rings=f=>f.geometry.type==="Polygon"?f.geometry.coordinates:f.geometry.coordinates.flat();
function segments(arrays){
 const out=[];
 for(const a of arrays||[])for(let i=1;i<a.length;i++){const p=a[i-1],q=a[i];if(p[0]===q[0]&&p[1]===q[1])continue;
  out.push({p,q,box:[Math.min(p[0],q[0]),Math.min(p[1],q[1]),Math.max(p[0],q[0]),Math.max(p[1],q[1])]});}
 return out;
}
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const interp=(s,u)=>[s.p[0]+(s.q[0]-s.p[0])*u,s.p[1]+(s.q[1]-s.p[1])*u];
const clamp=u=>Math.max(0,Math.min(1,u));
// Intersect two straight segments in the source lon/lat plane (as used by polygon clipping).
// Return fractions on A; collinear overlaps include both limits, a touch one fraction.
function segmentHits(a,b){
 const r=sub(a.q,a.p),s=sub(b.q,b.p),v=sub(b.p,a.p);
 const lr=Math.hypot(...r),ls=Math.hypot(...s),den=cross(r,s);
 if(!lr||!ls)return [];
 if(Math.abs(den)<=EPS*lr*ls){
  if(Math.abs(cross(v,r))>EPS*lr)return [];
  const d=dot(r,r),l=dot(v,r)/d,h=dot(sub(b.q,a.p),r)/d;
  const start=Math.max(0,Math.min(l,h)),end=Math.min(1,Math.max(l,h));
  return end<start-EPS?[]:end-start<=EPS?[clamp((start+end)/2)]:[clamp(start),clamp(end)];
 }
 const u=cross(v,s)/den,w=cross(v,r)/den;
 return u>=-EPS&&u<=1+EPS&&w>=-EPS&&w<=1+EPS?[clamp(u)]:[];
}
function distance(t,a,b){return t.distance(t.point(a),t.point(b),{units:"kilometers"})*1000;}
function linePolygon(line,poly,t){
 const index=buildIndex(segments(rings(poly)));let length=0,touch=false;
 for(const seg of segments(lines(line))){
  const fractions=[0,1];
  search(index,seg.box,b=>{const hits=segmentHits(seg,b);if(hits.length)touch=true;fractions.push(...hits);});
  fractions.sort((a,b)=>a-b);
  const u=fractions.filter((x,i)=>i===0||Math.abs(x-fractions[i-1])>EPS);
  for(let i=1;i<u.length;i++)if(t.booleanPointInPolygon(t.point(interp(seg,(u[i-1]+u[i])/2)),poly))
   length+=distance(t,interp(seg,u[i-1]),interp(seg,u[i]));
 }
 return length>0||touch?{area:0,length,points:0,touch:length===0}:null;
}
const coordKey=c=>Math.round(c[0]/EPS)+":"+Math.round(c[1]/EPS);
function lineLine(a,b,t){
 const index=buildIndex(segments(lines(b)));let length=0;const points=new Map(),covered=[];
 for(const seg of segments(lines(a))){
  const spans=[];
  search(index,seg.box,s=>{
   const hits=segmentHits(seg,s);if(hits.length===1){const p=interp(seg,hits[0]);points.set(coordKey(p),p);}
   else if(hits.length===2)spans.push(hits);
  });
  spans.sort((x,y)=>x[0]-y[0]);let last=null;
  function keep(r){const p=interp(seg,r[0]),q=interp(seg,r[1]);length+=distance(t,p,q);covered.push({p,q,box:[Math.min(p[0],q[0]),Math.min(p[1],q[1]),Math.max(p[0],q[0]),Math.max(p[1],q[1])]});}
  for(const s of spans){if(last&&s[0]<=last[1]+EPS)last[1]=Math.max(last[1],s[1]);else{if(last)keep(last);last=[...s];}}
  if(last)keep(last);
 }
 const coveredIndex=buildIndex(covered);
 for(const [key,p] of points){let on=false;search(coveredIndex,[p[0],p[1],p[0],p[1]],s=>{const v=sub(p,s.p),r=sub(s.q,s.p),d=dot(r,r),u=dot(v,r)/d;if(u>=-EPS&&u<=1+EPS&&Math.abs(cross(v,r))<=EPS*Math.sqrt(d))on=true;});if(on)points.delete(key);}
 return length>0||points.size?{area:0,length,points:points.size,touch:false}:null;
}
function pointOther(a,b,t){
 const set=new Set();
 for(const c of coordinates(a)){
  if(isPoly(b)?t.booleanPointInPolygon(t.point(c),b):
     isLine(b)?lines(b).some(l=>t.booleanPointOnLine(t.point(c),t.lineString(l),{epsilon:EPS})):
     isPoint(b)?coordinates(b).some(q=>Math.abs(c[0]-q[0])<=EPS&&Math.abs(c[1]-q[1])<=EPS):false) set.add(coordKey(c));
 }
 return set.size?{area:0,length:0,points:set.size,touch:false}:null;
}
function simpleHit(a,b,t){
 if(isPoint(a))return pointOther(a,b,t);
 if(isPoint(b))return pointOther(b,a,t);
 if(isPoly(a)&&isPoly(b)){
  const cut=t.intersect(a,b);const area=cut?t.area(cut):0;
  return area>0?{area,length:0,points:0,touch:false}:t.booleanIntersects(a,b)?{area:0,length:0,points:0,touch:true}:null;
 }
 if(isLine(a)&&isPoly(b))return linePolygon(a,b,t);
 if(isPoly(a)&&isLine(b))return linePolygon(b,a,t);
 if(isLine(a)&&isLine(b))return lineLine(a,b,t);
 throw Error("Неподдържан тип геометрия: "+a.geometry.type+" / "+b.geometry.type);
}
function intersect(a,b,t){
 let hit=null;for(const x of parts(a))for(const y of parts(b)){
  if(!overlap(bounds(x),bounds(y)))continue;const h=simpleHit(x,y,t);if(!h)continue;
  if(!hit)hit={...h};else{hit.area+=h.area;hit.length+=h.length;hit.points+=h.points;hit.touch=hit.touch&&h.touch;}
 }
 return hit;
}
function area(f,t){return parts(f).reduce((sum,p)=>sum+(isPoly(p)?t.area(p):0),0);}
function length(f,t){return parts(f).reduce((sum,p)=>sum+(isLine(p)?t.length(p,{units:"kilometers"})*1000:0),0);}
function clip(f,box,t){
 if(!box)return f;const b=bounds(f);if(!overlap(b,box))return null;
 if(b[0]>=box[0]&&b[1]>=box[1]&&b[2]<=box[2]&&b[3]<=box[3])return f;
 const geoms=[];
 for(const p of parts(f)){
  if(isPoly(p)){const cut=t.intersect(p,t.bboxPolygon(box));if(cut)geoms.push(cut.geometry);}
  else if(isLine(p)){const c=t.bboxClip(p,box);if(lines(c).some(l=>l.length>=2))geoms.push(c.geometry);}
  else if(isPoint(p)){const pts=coordinates(p).filter(c=>c[0]>=box[0]&&c[0]<=box[2]&&c[1]>=box[1]&&c[1]<=box[3]);if(pts.length)geoms.push(pts.length===1?{type:"Point",coordinates:pts[0]}:{type:"MultiPoint",coordinates:pts});}
 }
 if(!geoms.length)return null;return {...f,geometry:geoms.length===1?geoms[0]:{type:"GeometryCollection",geometries:geoms}};
}
const tick=()=>new Promise(r=>setTimeout(r,0));
async function prepare(data,{filter,scope,filterBounds,t,progress}={}){
 if(data?.type!=="FeatureCollection"||!Array.isArray(data.features))throw Error("Невалиден GeoJSON.");
 const items=[];let invalid=0;
 for(let i=0;i<data.features.length;i++){
  if(i%500===0)await tick();
  let f=data.features[i];if(filter&&!filter(f?.properties||{}))continue;
  if(!f?.geometry||!bounds(f)){invalid++;continue;}
  if(filterBounds&&!overlap(bounds(f),filterBounds))continue;
  if(scope){try{f=clip(f,scope,t);}catch(e){invalid++;continue;}if(!f)continue;}
  items.push({f,box:bounds(f),index:i});if(items.length>MAX_FEATURES)throw Error("Над 120 000 обекта. Избери по-малък текущ изглед.");
 }
 progress?.(items.length);return {items,invalid};
}
async function pairs(A,B,t,{consume,progress,candidateLimit=MAX_CANDIDATES,detailLimit=MAX_DETAILS}={}){
 const tree=buildIndex(B);let candidates=0,hits=0,failures=0;
 for(let i=0;i<A.length;i++){
  if(i%100===0){progress?.(i,A.length,candidates);await tick();}
  const a=A[i],matches=[];search(tree,a.box,b=>{matches.push(b);});
  for(const b of matches){
   if(++candidates>candidateLimit)throw Error("Твърде много кандидат-двойки. Намали текущия изглед.");
   if(candidates%3000===0)await tick();
   let h;try{h=intersect(a.f,b.f,t);}catch(e){failures++;continue;}
   if(h){if(++hits>detailLimit)throw Error("Над 200 000 пресичания. Намали текущия изглед.");consume?.(a,b,h);}
  }
 }
 return {candidates,hits,failures};
}
return {bounds,overlap,extent,buildIndex,search,intersect,clip,prepare,area,length,pairs,MAX_FEATURES};
});
