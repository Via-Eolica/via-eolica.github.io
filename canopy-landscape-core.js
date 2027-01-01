 


(function(root,factory){const v=factory();if(typeof module==="object"&&module.exports)module.exports=v;else root.VECanopyCore=v;})(typeof self!=="undefined"?self:globalThis,function(){
"use strict";
const WORLD=40075016.68557849,R=WORLD/2,LIMIT=[22.2,41,28.8,44.4];
const valid=h=>Number.isFinite(h)&&h>=1&&h<=254;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const hash=n=>{n=Math.imul(n^(n>>>16),0x45d9f3b);n=Math.imul(n^(n>>>16),0x45d9f3b);return (n^(n>>>16))>>>0;};
function xy(lng,lat,z){const q=2**z;return [(lng+180)/360*q,(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*q];}
function lnglat(x,y,z){const n=2**z;return [x/n*360-180,Math.atan(Math.sinh(Math.PI*(1-2*y/n)))*180/Math.PI];}
function bounds(z,x,y){const span=WORLD/2**z;return [-R+x*span,R-(y+1)*span,-R+(x+1)*span,R-y*span];}
function quad(x,y,z){let s="";for(let i=z-1;i>=0;i--)s+=String(((x>>i)&1)+2*((y>>i)&1));return s;}
function url(z,x,y){const k=z-10;return "https://data.source.coop/tge-labs/meta-chm-v2/chm/"+quad(x>>k,y>>k,10)+".tif";}
 
 
 
function cameraFromMatrix(m,width,height){
 if(!m||m.length!==16||!width||!height)return null;
 const a=[m[0],m[4],m[8]],b=[m[1],m[5],m[9]],c=[m[3],m[7],m[11]];
 const cross=(u,v)=>[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
 const bc=cross(b,c),ca=cross(c,a),ab=cross(a,b),det=a.reduce((n,x,i)=>n+x*bc[i],0);
 if(!Number.isFinite(det)||Math.abs(det)<1e-14)return null;
 const pos=bc.map((v,i)=>(-m[12]*v-m[13]*ca[i]-m[15]*ab[i])/det);
 const focal=Math.hypot(...b)/Math.hypot(...c)*height/2;
 return pos.every(Number.isFinite)&&Number.isFinite(focal)&&focal>0?{x:pos[0],y:pos[1],z:pos[2],focal}:null;
}
function ranges(focal){return {near:clamp(focal/1.8,180,650),mid:clamp(focal/.48,650,2600)};}
function lodAt(distance,focal){const r=ranges(focal);return distance<=r.near?"near":distance<=r.mid?"mid":"far";}
function plan(view,zoom,focus,maxTiles=30,budget=180000,extra=[],camera=null){
 const b=[Math.max(LIMIT[0],view[0]),Math.max(LIMIT[1],view[1]),Math.min(LIMIT[2],view[2]),Math.min(LIMIT[3],view[3])];
 if(!b.every(Number.isFinite)||b[0]>=b[2]||b[1]>=b[3])return [];
 const w=xy(b[0],b[3],0)[0],n=xy(b[0],b[3],0)[1],e=xy(b[2],b[1],0)[0],s=xy(b[2],b[1],0)[1];
 const foci=[focus,...extra].filter(p=>p.every(Number.isFinite)).map(p=>xy(...p,0));
 const metre=WORLD*Math.cos(focus[1]*Math.PI/180);
 const pose=camera&&[camera.x,camera.y,camera.z,camera.focal].every(Number.isFinite)&&camera.focal>0?camera:{x:foci[0][0],y:foci[0][1],z:650/(512*2**zoom),ground:0,focal:650};
 const ground=Number.isFinite(pose.ground)?pose.ground:0,alt=Math.max(2,(pose.z-ground)*metre);
 const r=ranges(pose.focal),target=20;
 let base=target,tiles=[];
 const intersects=(z,x,y)=>{const a=2**z;return x/a<e&&(x+1)/a>w&&y/a<s&&(y+1)/a>n;};
 const groundDistance=(t,x,y,centre=false)=>{const a=2**t.z;return centre?Math.hypot((t.x+.5)/a-x,(t.y+.5)/a-y)*metre:Math.hypot(Math.max(t.x/a-x,0,x-(t.x+1)/a),Math.max(t.y/a-y,0,y-(t.y+1)/a))*metre;};
 const dist=(t,center=false)=>Math.hypot(groundDistance(t,pose.x,pose.y,center),alt);
 const focusDist=t=>Math.min(...foci.map(f=>groundDistance(t,f[0],f[1],true)));
 const wanted=t=>{const d=dist(t),lod=lodAt(d,pose.focal);return lod==="near"?(d<r.near*.48?20:19):lod==="mid"?(d<r.mid*.48?18:17):d<r.mid*2.2?16:d<r.mid*4?13:12;};
 for(;base>=10;base--){
  const a=2**base,x0=Math.floor(w*a),x1=Math.floor(e*a),y0=Math.floor(n*a),y1=Math.floor(s*a);
  if((x1-x0+1)*(y1-y0+1)>Math.max(4,Math.floor(maxTiles*.28))&&base>10)continue;
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)if(intersects(base,x,y))tiles.push({z:base,x,y});break;
 }
  
  
 for(let round=0;round<maxTiles*3;round++){
  let best=-1,bestScore=-Infinity,children=null;
  for(let i=0;i<tiles.length;i++){
   const t=tiles[i],d=dist(t),goal=wanted(t);
   if(t.z>=goal||t.z>=target)continue;
   const ch=[];for(let j=0;j<4;j++){const v={z:t.z+1,x:t.x*2+j%2,y:t.y*2+(j>>1)};if(intersects(v.z,v.x,v.y))ch.push(v);}
   if(!ch.length||tiles.length-1+ch.length>maxTiles)continue;
   const closest=tiles.reduce((v,k)=>Math.min(v,dist(k,true)),Infinity);
    
    
   const foreground=lodAt(d,pose.focal)==="near"&&dist(t,true)<=closest+r.near*.10&&t.z<goal?14:0;
   const score=foreground+(goal-t.z)*4.0+10/(1+d/r.near)+4/(1+focusDist(t)/r.near);
   if(score>bestScore){bestScore=score;best=i;children=ch;}
  }
  if(best<0)break;tiles.splice(best,1,...children);
 }
 tiles.sort((a,b)=>dist(a)-dist(b)||focusDist(a)-focusDist(b));
  
  
  
 const lods=tiles.map(t=>lodAt(t.z>=18?Math.min(dist(t,true),dist(t)+r.near*.26):dist(t,true),pose.focal));
 const weights=tiles.map((t,i)=>lods[i]==="near"?7.0:lods[i]==="mid"?3.2:1.55),sum=weights.reduce((a,b)=>a+b,0);
 const minimum=Math.min(1000,Math.floor(budget/Math.max(1,tiles.length))),remaining=Math.max(0,budget-minimum*tiles.length);
 return tiles.map((t,i)=>{
  const center=lnglat(t.x+.5,t.y+.5,t.z),metres=WORLD/2**t.z*Math.cos(center[1]*Math.PI/180),lod=lods[i],near=lod==="near";
  const triangles=minimum+Math.floor(remaining*weights[i]/sum/300)*300;
  // Stable distance bands avoid recreating an otherwise identical far tile on tiny camera moves.
  const farSpacing=Math.max(5,Math.min(11,dist(t,true)/450));
  const spacing=near?1:lod==="mid"?2.7:farSpacing>=11?11:farSpacing>=9?9:farSpacing>=7?7:5;
  const size=clamp(Math.ceil(metres/spacing),12,near?112:lod==="mid"?144:128);
  // Far away single trees are smaller than a pixel: the stand is drawn as one mass.
  const distant=lod==="far"&&dist(t,true)>r.mid*2.2;
  return {...t,lod,near,size,triangles,metres,distant,distanceM:Math.round(dist(t,true)),key:[t.z,t.x,t.y,lod,size,triangles,...(distant?["mass"]:[])].join("/")};
 });
}
function leafColor(h,type,noise=0,skirt=false){
 // The colour deepens gradually with height, so that one stand does not split into two-tone bands.
 // Follows the height raster: pale green is grass and shrubs, dark green forest.
 const ramp=[[1,[150,166,94]],[3,[122,144,72]],[5,[82,112,54]],[12,type===1?[70,104,44]:[62,94,48]]];
 let k=1;while(k<ramp.length-1&&h>ramp[k][0])k++;
 const [a,ca]=ramp[k-1],[b,cb]=ramp[k],step=clamp((h-a)/(b-a),0,1);
 const base=type===2&&h>=3?[42,76,58]:ca.map((v,i)=>v+(cb[i]-v)*step);
 const f=(.86+.25*noise)*(skirt?.70:1);
 // Broadleaf foliage also varies from yellowish to deep green.
 const warm=type===2?0:(noise-.5)*(type===1?.24:.16);
 return base.map((v,i)=>{v*=i===0?1+warm:i===2?1-warm:1;const c=clamp(v*f/255,0,1);return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;});
}
 
 
function crowns(grid,n,metres,types,maxCount,seed,spread=1,ragged=false){
 if(maxCount<=0)return [];
 const step=metres/n,stride=n+1,candidates=[],chosen=[],used=new Uint8Array(grid.length);
 // Half-open range: no bare strip between tiles and no tree drawn twice.
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const i=y*stride+x,h=grid[i];if(!valid(h))continue;
  // Below 2 m it is grass; at 2 m only a bush here and there.
  if(h<2||(h<3&&hash(i+seed+7)%8))continue;
  let peak=true;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if(grid[clamp(y+dy,0,n)*stride+clamp(x+dx,0,n)]>h+.35)peak=false;
  // In the distance the outline of a stand is drawn by single crowns, not by the ground patch.
  let border=false;
  if(ragged)for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]])if(!valid(grid[clamp(y+dy,0,n)*stride+clamp(x+dx,0,n)]))border=true;
  candidates.push({x,y,i,h,priority:(border?3:0)+(peak?2:0)+hash(i+seed)/4294967296});
 }
 candidates.sort((a,b)=>b.priority-a.priority);
 const occupied=(x,y,min)=>{const h=grid[clamp(y,0,n)*stride+clamp(x,0,n)];return valid(h)&&h>=min;};
 for(const p of candidates){
  if(chosen.length>=maxCount)break;if(used[p.i])continue;
  const type=types?.[p.i]||0,shrub=p.h<5,ideal=clamp(p.h*(shrub?1.1:type===2?.36:.48)*spread,.8,(shrub?4.8:type===2?7:11)*clamp(spread,1,3));
  const reach=Math.min(n,Math.ceil(ideal/(2*step)));
  function extent(dx,dy){let r=.5,min=Math.min(3,p.h*.4);for(let k=1;k<=reach;k++){if(!occupied(p.x+k*dx,p.y+k*dy,min))break;r=k+.5;}return r*step;}
  // A plant is as wide as the measured canopy under it: a single pixel is a
  // small bush or a slim tree, with at most a slight overhang.
  const rim=Math.min(ideal,step*(ragged?1.5:1.2));
  const wx=Math.max(rim,Math.min(ideal,2*Math.min(extent(-1,0),extent(1,0)))),wy=Math.max(rim,Math.min(ideal,2*Math.min(extent(0,-1),extent(0,1))));
  const rx=Math.max(.5,wx/step/2),ry=Math.max(.5,wy/step/2);
   
  for(let dy=-Math.ceil(ry);dy<=Math.ceil(ry);dy++)for(let dx=-Math.ceil(rx);dx<=Math.ceil(rx);dx++){
   const xx=p.x+dx,yy=p.y+dy;if(xx>=0&&xx<=n&&yy>=0&&yy<=n&&(dx/rx)**2+(dy/ry)**2<=1.2)used[yy*stride+xx]=1;
  }
  chosen.push({u:p.x/n,v:p.y/n,h:p.h,wx,wy,rx:wx/(2*metres),ry:wy/(2*metres),type,seed:hash(p.i+seed),i:p.i});
 }
 return chosen;
}
 
 
// Smooth value noise in world metres, so that neighbouring tiles agree.
function relief(x,y){
 const i=Math.floor(x),j=Math.floor(y),fx=x-i,fy=y-j,s=fx*fx*(3-2*fx),t=fy*fy*(3-2*fy);
 const at=(a,b)=>hash(Math.imul(a,73856093)^Math.imul(b,19349663))/4294967296;
 return (at(i,j)*(1-s)+at(i+1,j)*s)*(1-t)+(at(i,j+1)*(1-s)+at(i+1,j+1)*s)*t;
}
// Share of canopy among a sample and its neighbours (0..1); used to round the outline.
function coverage(grid,n){
 const stride=n+1,out=new Float32Array(grid.length),w=[1,2,1];
 for(let y=0;y<=n;y++)for(let x=0;x<=n;x++){
  let sum=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)
   if(valid(grid[clamp(y+dy,0,n)*stride+clamp(x+dx,0,n)]))sum+=w[dx+1]*w[dy+1];
  out[y*stride+x]=sum/16;
 }
 return out;
}
function surface(grid,n,types,seeds,seed,lod="near",place=null,lift=0){
 const stride=n+1,coords=[],full=[],detail=[],colors=[],indices=[],lookup=new Map(),covered=new Uint8Array(grid.length);
 for(const p of seeds||[]){
  const cx=p.u*n,cy=p.v*n,rx=Math.max(.6,p.rx*n),ry=Math.max(.6,p.ry*n);
  for(let y=Math.max(0,Math.floor(cy-ry));y<=Math.min(n,Math.ceil(cy+ry));y++)for(let x=Math.max(0,Math.floor(cx-rx));x<=Math.min(n,Math.ceil(cx+rx));x++)
   if(((x-cx)/rx)**2+((y-cy)/ry)**2<=1.18)covered[y*stride+x]=1;
 }
 const share=coverage(grid,n),wave=place?Math.max(9,2.5*place.metres/n):0;
 // The canopy only dips below the observed height, never rises above it.
 const crest=(x,y)=>{if(!place)return 1;const a=2**place.z;
  const u=(place.x+x/n)*(WORLD/a)/wave,v=(place.y+y/n)*(WORLD/a)/wave;
  return .74+.26*relief(u,v);};
 // Where the crowns cover the stand, only a low, shaded ground cover lies under
 // them. Where the budget cannot pay for that many crowns (lift > 0), the canopy
 // itself rises into a lumpy mass, so that a forest never thins into scattered trees.
 const lump=(x,y)=>{if(!lift||!place)return .5;const a=2**place.z,size=Math.max(9,2.2*place.metres/n);
  return relief((place.x+x/n)*(WORLD/a)/size,(place.y+y/n)*(WORLD/a)/size);};
 const under=(h,l)=>Math.max(Math.min(h*.12,1.2),h>=5?h*lift*(.52+.4*l):0);
 const get=(x,y)=>{const i=y*stride+x,h=grid[i],c=valid(h)?crest(x,y):1,l=valid(h)?lump(x,y):.5;return {x:x/n,y:y/n,h:valid(h)?h*c:0,d:valid(h)?Math.min(h,c*under(h,l)):0,c:share[i],tone:(.84+.62*(c-.74))*(1+lift*(.3+1.1*(l-.5))),type:types?.[i]||0,edge:false,fx:x/n,fy:y/n};};
 // A boundary point lies between a canopy sample p and an empty one q: never
 // beyond the half-way line of the measured cell, closer to p on outer corners.
 function edge(a,b){const p=a.h>0?a:b,q=a.h>0?b:a,spread=p.c-q.c;
  const t=clamp(spread>0?(p.c-.5)/spread:.5,.3,.5),foot=clamp(t*.45,0,1);
  const fx=p.x+(q.x-p.x)*t,fy=p.y+(q.y-p.y)*t;
  // The rim of the canopy is pulled inwards, so the side slopes like foliage
  // instead of standing as a wall.
  return {x:fx+(p.x-fx)*foot,y:fy+(p.y-fy)*foot,fx,fy,h:p.h*.62,d:p.d*.62,tone:p.tone,type:p.type,edge:true};}
 function vertex(p,bottom=false){
  const px=bottom?p.fx:p.x,py=bottom?p.fy:p.y,key=[Math.round(px*n*128),Math.round(py*n*128),bottom?1:0,p.type,Math.round(p.h*100)].join("/");
  let k=lookup.get(key);if(k!==undefined)return k;k=coords.length/2;lookup.set(key,k);
  coords.push(px,py);full.push(bottom?Math.min(.5,p.h):p.h);detail.push(bottom?Math.min(.5,p.h):p.d);
  const noise=hash(Math.round(px*n*2)*73856093^Math.round(py*n*2)*19349663^seed)/4294967296;
  // Dips are darker than crests, which keeps the relief readable from afar.
  // The forest floor is shaded; open grass and shrubland keep their light tone.
  colors.push(...leafColor(p.h,p.type,noise,bottom).map(v=>v*p.tone*(p.h<2.6?1.4:p.h<3.5?1:.7)));return k;
 }
 function polygon(poly){
  const ids=poly.map(p=>vertex(p));
  for(let j=1;j<ids.length-1;j++)indices.push(ids[0],ids[j],ids[j+1]);
  for(let j=0;j<poly.length;j++){const k=(j+1)%poly.length,a=poly[j],b=poly[k];
   // A raised canopy also needs a side where it meets the next tile, or the
   // ground shows through the step between them.
   const border=lift&&((a.x===b.x&&(a.x===0||a.x===1))||(a.y===b.y&&(a.y===0||a.y===1)));
   if(!(a.edge&&b.edge)&&!border)continue;
   const loA=vertex(a,true),loB=vertex(b,true);
   indices.push(ids[j],loA,loB,ids[j],loB,ids[k]);
  }
 }
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const q=[get(x,y),get(x+1,y),get(x+1,y+1),get(x,y+1)],positive=q.map(p=>p.h>0),k=positive.filter(Boolean).length;
  if(!k)continue;if(k===4){polygon(q);continue;}
   
  for(let i=0;i<4;i++){if(!positive[i]||positive[(i+3)%4])continue;
   const poly=[edge(q[(i+3)%4],q[i])];let j=i;
   while(positive[j]){poly.push(q[j]);j=(j+1)%4;}
   poly.push(edge(q[(j+3)%4],q[j]));polygon(poly);
  }
 }
 return {uv:new Float32Array(coords),full:new Float32Array(full),detail:new Float32Array(detail),colors:new Float32Array(colors),indices:new Uint32Array(indices)};
}
function reduce(grid,types,n,newN){
 const a=new Float32Array((newN+1)**2),b=new Uint8Array(a.length);
  
 for(let y=0;y<=newN;y++)for(let x=0;x<=newN;x++){
  const j=Math.round(y*n/newN)*(n+1)+Math.round(x*n/newN),i=y*(newN+1)+x;a[i]=grid[j];b[i]=types?.[j]||0;
 }
 return [a,b];
}
function build(grid,n,types,job){
 const seed=hash(job.x*73856093^job.y*19349663^job.z),limit=job.triangles;
 const positive=grid.reduce((a,b)=>a+(valid(b)?1:0),0),classified=types?.reduce((a,v,i)=>a+(valid(grid[i])&&(v===1||v===2)?1:0),0)||0;
  
  
 const lod=job.lod||(job.near?"near":"far");
 // Every tree and shrub is a light set of leafy cards (3 or 2 upright planes and
 // a top). When the budget cannot pay for all of them, fewer but wider groups
 // cover the same ground at the same heights.
 const COST=lod==="near"?14:10,room=job.distant?0:Math.max(0,Math.floor(limit*.75/COST));
 let spread={near:1,mid:.92,far:.85}[lod],trees=crowns(grid,n,job.metres,types,room?20000:0,seed,spread,lod!=="near");
 for(let i=0;i<3&&room&&trees.length>room&&spread<4;i++){
  spread=Math.min(4,spread*Math.sqrt(trees.length/room)*1.08);
  trees=crowns(grid,n,job.metres,types,20000,seed,spread,lod!=="near");
 }
 // If they still do not fit, thin evenly: cutting by priority would leave whole
 // parts of a stand bare.
 const forestFirst=(a,b)=>(a.h<5)-(b.h<5)||a.seed-b.seed;
 if(trees.length>room)trees=trees.sort(forestFirst).slice(0,room);
 if(spread>1.8)for(const t of trees)t.grove=t.h>=5&&t.type!==2;
 // How much of the stand do the crowns cover? Groups of trees over a large tile
 // often cannot: then fewer crowns stand out of a raised canopy.
 const canopy=job.metres**2*grid.reduce((a,h)=>a+(valid(h)&&h>=5?1:0),0)/grid.length;
 const cover=canopy?trees.reduce((a,t)=>a+(t.h>=5?Math.PI/4*t.wx*t.wy:0),0)/canopy:1;
 const lift=job.distant||!trees.length?0:clamp((.9-cover)/.6,0,1);
 const keep=Math.floor(limit*.55/COST);
 if(lift>0&&trees.length>keep)trees=trees.sort(forestFirst).slice(0,keep);
 // The ground cover only marks the extent, so it needs few triangles.
 const skinLimit=job.distant?limit:lift>0?limit-trees.length*COST:Math.min(limit-trees.length*COST,Math.max(300,Math.floor(limit*.35)));
 let geometry=surface(grid,n,types,trees,seed,lod,job,lift);
 while(geometry.indices.length/3>skinLimit&&n>6){
  const next=Math.max(6,Math.floor(n*Math.sqrt(skinLimit/(geometry.indices.length/3))*.90));
  [grid,types]=reduce(grid,types,n,next);n=next;geometry=surface(grid,n,types,trees,seed,lod,job,lift);
 }
 if(geometry.indices.length/3>skinLimit)throw Error("Canopy tile exceeds geometry budget");
 return {...geometry,trees,n,lod,triangles:geometry.indices.length/3+trees.length*COST,positive,classified};
}
return {WORLD,R,LIMIT,valid,xy,lnglat,bounds,url,plan,cameraFromMatrix,lodAt,ranges,crowns,surface,build,leafColor,hash};
});

