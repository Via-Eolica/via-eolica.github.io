/* Private data loader. No bird data is bundled here. Intended for Via Eolica's
   authenticated private route only. Keep the data files in the private repository. */
(function(root){
"use strict";
const REPO="ladenspark-beep/Via-Eolica",BRANCH="bird-gps-model-2026-12-30",SCHEMA="via-eolica-private-bird-gps-v1";
const ID="ve-private-bird-gps",KDE=ID+"-kde",KDE_SOURCE=KDE+"-image",POINT_KDE=ID+"-point-kde",POINT_KDE_SOURCE=POINT_KDE+"-image",POINTS=ID+"-footprints",KNOWN=POINTS+"-known",UNKNOWN=POINTS+"-unknown",COLORS={rotics:0x00d9ff,kosova:0x00df87,niches:0xffbd42,eight_stork:0xc2a2ff,argos_stork:0xff7f9d};
const DAY_ROTICS=0x640a91;
function themeColor(source,theme){return source==="rotics"&&theme==="light"?DAY_ROTICS:COLORS[source];}
const route=()=>{const q=new URLSearchParams(root.location?.search||"");return q.get("private")==="1"&&!q.has("v")&&!root.ST?.shared&&!root.VeShareCodec?.hasShare?.(root.location);};
const fc=features=>({type:"FeatureCollection",features});
function validateManifest(m){
 if(m?.schema!==SCHEMA||m.private_only!==true||m.branch!==BRANCH||!Array.isArray(m.model_files)||m.model_summary?.models_are_simulated!==true||!Array.isArray(m.columns)||new Set(m.columns).size!==m.columns.length||!["id","source","source_keys","track_id","timestamp_utc","lon","lat","h_egm96_m","h_ellipsoid_m","dem_m","agl_m","vertical_qc","behaviour_code","ground_speed_mps"].every(k=>m.columns.includes(k)))throw Error("Invalid private GPS manifest");
 const files=[...m.point_files,...m.link_files,...m.model_files],seen=new Set();
 if(!files.length||files.some(f=>!/^gps-(points|links|model)-\d{2}\.json$/.test(f.path)||seen.has(f.path)||(seen.add(f.path),false)||!Number.isInteger(f.bytes)||f.bytes<2||f.bytes>5e6||!/^[a-f0-9]{64}$/.test(f.sha256)||!Number.isInteger(f.count)||f.count<0))throw Error("Invalid file table");
 if(m.point_files.some(f=>!f.path.startsWith("gps-points-"))||m.link_files.some(f=>!f.path.startsWith("gps-links-"))||m.model_files.some(f=>!f.path.startsWith("gps-model-")))throw Error("Incorrect file type");
 return m;
}
function renderable(p){return Number.isFinite(p.h_egm96_m)&&Number.isFinite(p.dem_m)&&Number.isFinite(p.agl_m)&&p.agl_m>=0&&p.dem_m>=0&&!p.vertical_qc?.startsWith("height_review");}
function renderAltitude(p,displayGround){if(!renderable(p))return null;return (Number.isFinite(displayGround)?displayGround:p.dem_m)+p.agl_m;}
function decode(m,arrays){
 const rows=arrays.slice(0,m.point_files.length).flat(),links=arrays.slice(m.point_files.length,m.point_files.length+m.link_files.length).flat(),modelRows=arrays.slice(m.point_files.length+m.link_files.length).flat(),seen=new Set();
 if(rows.length!==m.summary.unique_points||links.length!==m.summary.links_3d)throw Error("Record count mismatch");
 const points=rows.map(r=>{
  if(!Array.isArray(r)||r.length!==m.columns.length)throw Error("Invalid row");
  const p=Object.fromEntries(m.columns.map((k,i)=>[k,r[i]]));
  if(typeof p.id!=="string"||seen.has(p.id)||!Object.hasOwn(COLORS,p.source)||!Array.isArray(p.source_keys)||typeof p.track_id!=="string"||!Number.isFinite(Date.parse(p.timestamp_utc))||!Number.isFinite(p.lon)||!Number.isFinite(p.lat)||p.lon<22||p.lon>29||p.lat<41||p.lat>45||!(p.h_egm96_m===null||Number.isFinite(p.h_egm96_m)))throw Error("Invalid GPS row");
  if(!(p.dem_m===null||Number.isFinite(p.dem_m))||!(p.agl_m===null||Number.isFinite(p.agl_m))||typeof p.vertical_qc!=="string"||(p.agl_m!==null&&(!Number.isFinite(p.h_egm96_m)||!Number.isFinite(p.dem_m)||Math.abs(p.h_egm96_m-p.dem_m-p.agl_m)>.003)))throw Error("Invalid elevation values");
  seen.add(p.id);return p;
 });
 if(points.filter(p=>p.h_egm96_m!==null).length!==m.summary.altitude_confirmed||points.filter(p=>p.agl_m!==null).length!==m.summary.agl_points||points.filter(renderable).length!==m.summary.default_3d_points)throw Error("Height count mismatch");
 for(const v of links){if(!Array.isArray(v)||v.length!==2||!v.every(i=>Number.isSafeInteger(i)&&i>=0&&i<points.length)||v[1]!==v[0]+1||points[v[0]].track_id!==points[v[1]].track_id||v.some(i=>!renderable(points[i])))throw Error("Invalid sample connections");}
 const models=new Map(),valid=new Set(links.map(l=>l[0]));
 if(modelRows.length!==m.model_summary.records)throw Error("Model count mismatch");
 for(const r of modelRows){
  if(!Array.isArray(r)||r.length!==7||!valid.has(r[0])||r[1]!==r[0]+1||models.has(r[0])||![0,1,2].includes(r[2])||!Number.isInteger(r[3])||Math.abs(r[3])>40||!Number.isFinite(r[4])||r[4]<0||r[4]>45||!(r[5]>0&&Number.isFinite(r[5]))||!Array.isArray(r[6])||r[6].length<2||r[6].length>10000||!r[6].every(g=>Number.isSafeInteger(g)&&g>=0)||((r[2]===1)!==(r[3]!==0))||(!r[3]&&r[4]!==0))throw Error("Invalid private simulation model");
  const a=points[r[0]],b=points[r[1]];for(let k=0;k<r[6].length;k++)if(r[6][k]/10>a.h_egm96_m+(b.h_egm96_m-a.h_egm96_m)*k/(r[6].length-1)+.003)throw Error("Model intersects sampled ground");
  models.set(r[0],r);
 }
 return {manifest:m,points,links,models};
}
async function loadFiles(read){
 const parse=b=>JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(b));
 const m=validateManifest(parse(await read("manifest.json")));
 const arrays=[],files=[...m.point_files,...m.link_files,...m.model_files];for(let i=0;i<files.length;i+=4){
  const batch=await Promise.all(files.slice(i,i+4).map(async f=>{
  const b=await read(f.path,f);if(b.byteLength!==f.bytes)throw Error("Size mismatch "+f.path);
  const digest=Array.from(new Uint8Array(await root.crypto.subtle.digest("SHA-256",b)),v=>v.toString(16).padStart(2,"0")).join("");
  if(digest!==f.sha256)throw Error("Hash mismatch "+f.path);
  const a=parse(b);if(!Array.isArray(a)||a.length!==f.count)throw Error("Count mismatch "+f.path);return a;
  }));arrays.push(...batch);
 }return decode(m,arrays);
}
function remoteRead(auth,signal){
 return async (path,meta)=>{
  const token=auth();if(!route()||!token)throw Error("Private session required");
  if(!/^(?:manifest\.json|gps-(?:points|links|model)-\d{2}\.json)$/.test(path))throw Error("Invalid path");
  const remotePath=path==="manifest.json"?path:path+".gz";
  if(meta&&meta.remote_path!==remotePath)throw Error("Invalid compressed file path");
  const url="https://api.github.com/repos/"+REPO+"/contents/"+remotePath+"?ref="+BRANCH;
  const r=await root.fetch(url,{headers:{Accept:"application/vnd.github.raw+json",Authorization:"Bearer "+token},cache:"no-store",redirect:"error",signal});
  if(!r.ok){const e=Error("Private repository HTTP "+r.status);e.status=r.status;throw e;}if(!route()||auth()!==token)throw Error("Private session closed");
  const bytes=new Uint8Array(await r.arrayBuffer());
  if(path==="manifest.json")return bytes;
  if(!meta||bytes.byteLength!==meta.compressed_bytes||!/^[a-f0-9]{64}$/.test(meta.compressed_sha256))throw Error("Compressed size mismatch");
  const digest=Array.from(new Uint8Array(await root.crypto.subtle.digest("SHA-256",bytes)),v=>v.toString(16).padStart(2,"0")).join("");
  if(digest!==meta.compressed_sha256)throw Error("Compressed hash mismatch");
  if(!root.DecompressionStream)throw Error("Браузърът не поддържа gzip. Използвайте локалната папка.");
  const output=await new Response(new Blob([bytes]).stream().pipeThrough(new root.DecompressionStream("gzip"))).arrayBuffer();
  if(!route()||auth()!==token)throw Error("Private session closed");
  return new Uint8Array(output);
 };
}
function filtered(data,{source="",track="",start="",end="",includeReview=false,minAGL="",maxAGL=""}={}){
 const chosen=new Set();
 data.points.forEach((p,i)=>{const d=p.timestamp_utc.slice(0,10);if((includeReview||!p.vertical_qc?.startsWith("height_review"))&&(!source||p.source_keys.includes(source))&&(!track||p.track_id===track)&&(!start||d>=start)&&(!end||d<=end)&&(minAGL===""||Number.isFinite(p.agl_m)&&p.agl_m>=Number(minAGL))&&(maxAGL===""||Number.isFinite(p.agl_m)&&p.agl_m<=Number(maxAGL)))chosen.add(i);});
 return {indices:[...chosen],links:data.links.filter(l=>chosen.has(l[0])&&chosen.has(l[1]))};
}
const MAX_GPS_SPEED=40,TRAIL_METERS=50000,FADE_SECONDS=4,STOP_RADIUS=500,STOP_GAP_MIN=600,STOP_GAP_MAX=7*86400,PULSE_STEPS=36,EARTH=6371008.8,RAD=Math.PI/180;
function horizontalDistance(a,b){
 const dy=(b.lat-a.lat)*RAD,dx=(b.lon-a.lon)*RAD;
 const h=Math.sin(dy/2)**2+Math.cos(a.lat*RAD)*Math.cos(b.lat*RAD)*Math.sin(dx/2)**2;
 return EARTH*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))));
}
// Original Movebank deployment metadata, Carlson et al. (2021), DOI 10.5441/001/1.rj21g1p1:
// 2=active_flight;3=passive_flight;4=walking_pecking;5=standing_preening;6=sitting.
// Passive flight is not split by the authors. Use only observed endpoint kinematics,
// never simulated 3D geometry. Five-minute fixes cannot resolve individual manoeuvres.
const FLIGHT_MODES=[["all","Всички точки по траекториите"],["soaring","Реещ / набиращ височина (оценка)"],["gliding","Планиращ (оценка)"],["active","Активен (авторска класификация)"],["passive","Пасивен — неуточнен подвид (авторски)"],["nonflight","Неполетно поведение (авторско)"],["unknown","Неопределен режим"]];
function authorFlight(p){
 if(!p.source_keys?.includes("niches"))return null;
 const c=String(p.behaviour_code);return c==="2"?"active":c==="3"?"passive":["4","5","6"].includes(c)?"nonflight":null;
}
function trajectoryIndices(links){return [...new Set(links.flat())];}
function classifyFlight(points,links){
 const adjacent=new Map(),turn=(a,b)=>Math.abs(((b-a)%360+540)%360-180);
 for(const [i,j] of links){
  const a=points[i],b=points[j],dt=(Date.parse(b.timestamp_utc)-Date.parse(a.timestamp_utc))/1000;
  if(!(dt>0&&dt<=360)||![a.ground_speed_mps,b.ground_speed_mps].every(v=>Number.isFinite(v)&&v>=4&&v<=MAX_GPS_SPEED)||[a,b].some(p=>["active","nonflight"].includes(authorFlight(p))))continue;
  const vertical=(b.h_egm96_m-a.h_egm96_m)/dt;
  if(!Number.isFinite(vertical)||Math.abs(vertical)>10)continue;
  const heading=[a.heading_deg,b.heading_deg].every(v=>Number.isFinite(v)&&v>=0&&v<=360)?turn(a.heading_deg,b.heading_deg):null;
  const airborne=[a,b].every(p=>Number.isFinite(p.agl_m)&&p.agl_m>=30);
  const observation={vertical,heading,airborne};
  for(const k of [i,j]){if(!adjacent.has(k))adjacent.set(k,[]);adjacent.get(k).push(observation);}
 }
 const modes=new Map();
 for(const i of trajectoryIndices(links)){
  const author=authorFlight(points[i]),steps=adjacent.get(i)||[];
  if(author==="active"||author==="nonflight"){modes.set(i,{mode:author,evidence:"author"});continue;}
  // Conservative, explicit rules: use concordant neighbouring slopes; unresolved
  // if no useful interval. For unlabelled points require AGL >=30 m at both fixes
  // and a turn for climb, never infer flapping from level flight or ground speed.
  const usable=author==="passive"?steps:steps.filter(v=>v.airborne);
  const rise=usable.length&&usable.every(v=>v.vertical>=.25);
  const descent=usable.length&&usable.every(v=>v.vertical<=-.25);
  const turning=usable.some(v=>v.heading!==null&&v.heading>=30);
  const straight=usable.length&&usable.every(v=>v.heading!==null&&v.heading<=30);
  if(rise&&(author==="passive"||turning))modes.set(i,{mode:"soaring",evidence:author?"author+gps":"gps"});
  else if(descent&&straight)modes.set(i,{mode:"gliding",evidence:author?"author+gps":"gps"});
  else modes.set(i,{mode:author||"unknown",evidence:author?"author":"unresolved"});
 }
 return modes;
}
function selectTrajectoryPoints(links,modes,mode="all"){
 const indices=trajectoryIndices(links),counts=new Map();
 for(const i of indices){const k=modes.get(i)?.mode||"unknown";counts.set(k,(counts.get(k)||0)+1);}
 return {indices:mode==="all"?indices:indices.filter(i=>(modes.get(i)?.mode||"unknown")===mode),counts};
}
// Line-length KDE on a local spherical cylindrical equal-area grid, centred at 43°N.
// A cell contains km of measured endpoint chords per km², not a population density.
// No animated interpolations, simulated thermals, or unobserved gaps are used.
const KDE_CELL=1,KDE_LAT=43*RAD,KDE_R=EARTH/1000,KDE_C=Math.cos(KDE_LAT);
const kdeProject=p=>[KDE_R*KDE_C*p.lon*RAD,KDE_R*Math.sin(p.lat*RAD)/KDE_C];
const kdeLat=y=>Math.asin(Math.max(-1,Math.min(1,y*KDE_C/KDE_R)))/RAD;
const kdeLon=x=>x/(KDE_R*KDE_C*RAD);
function lineKDE(points,links,sigma=5){return densityKDE(points,links,sigma,false);}
function pointKDE(points,indices,sigma=5){return densityKDE(points,[...new Set(indices)].map(i=>[i,i]),sigma,true);}
function densityKDE(points,links,sigma,pointMode){
 if(![.25,.5,1,2,5,10,20].includes(sigma))throw Error("Невалиден радиус KDE");
 const cell=Math.min(KDE_CELL,sigma/2),radius=Math.ceil(3*sigma/cell),pad=(radius+2)*cell,segments=[];
 let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity,total=0;
 for(const [i,j] of links){const a=points[i],b=points[j],length=pointMode?1:horizontalDistance(a,b)/1000;if(!(length>0))continue;
  const [x0,y0]=kdeProject(a),[x1,y1]=kdeProject(b);if(![x0,y0,x1,y1].every(Number.isFinite))continue;
  xmin=Math.min(xmin,x0,x1);xmax=Math.max(xmax,x0,x1);ymin=Math.min(ymin,y0,y1);ymax=Math.max(ymax,y0,y1);total+=length;segments.push([x0,y0,x1,y1,length]);
 }
 if(!segments.length)return null;
 const west=Math.floor((xmin-pad)/cell)*cell,south=Math.floor((ymin-pad)/cell)*cell,w=Math.ceil((xmax+pad-west)/cell),h=Math.ceil((ymax+pad-south)/cell),east=west+w*cell,north=south+h*cell;
 if(w*h>15000000||w>8192||h>8192)throw Error("KDE извън допустимия обхват");
 const ArrayType=w*h>1500000?Float32Array:Float64Array,mass=new ArrayType(w*h),tmp=new ArrayType(w*h),values=mass;
 // Sample every half cell (or finer) and deposit length conservatively to adjacent centres.
 for(const [x0,y0,x1,y1,len] of segments){const n=Math.max(1,Math.ceil(Math.hypot(x1-x0,y1-y0)/(cell/2))),weight=len/n;
  for(let k=0;k<n;k++){const t=(k+.5)/n,x=(x0+(x1-x0)*t-west)/cell-.5,y=(y0+(y1-y0)*t-south)/cell-.5,i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j,idx=j*w+i;
   mass[idx]+=weight*(1-u)*(1-v);mass[idx+1]+=weight*u*(1-v);mass[idx+w]+=weight*(1-u)*v;mass[idx+w+1]+=weight*u*v;
  }
 }
 const kernel=new Float64Array(2*radius+1);let sum=0;for(let i=-radius;i<=radius;i++){kernel[i+radius]=Math.exp(-.5*(i*cell/sigma)**2);sum+=kernel[i+radius];}for(let i=0;i<kernel.length;i++)kernel[i]/=sum;
 // Separable Gaussian convolution. Iterate occupied input cells, not every kernel position.
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){const m=mass[j*w+i];if(!m)continue;for(let k=Math.max(-radius,-i);k<=Math.min(radius,w-1-i);k++)tmp[j*w+i+k]+=m*kernel[k+radius];}
 mass.fill(0);
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){const m=tmp[j*w+i];if(!m)continue;for(let k=Math.max(-radius,-j);k<=Math.min(radius,h-1-j);k++)values[(j+k)*w+i]+=m*kernel[k+radius]/(cell*cell);}
 let max=0;for(const v of values)max=Math.max(max,v);
 return {values,w,h,west,south,east,north,cell,max,total,segments:segments.length,sigma};
}
const KDE_COLORS=[[0,37,57,120],[.12,35,119,235],[.35,0,226,223],[.60,245,237,53],[.82,253,132,22],[1,225,22,44]];
function kdeRGBA(v,max){if(!(v>0)||!(max>0))return [0,0,0,0];const t=Math.min(1,v/max);if(t<.001)return [0,0,0,0];let i=1;while(i<KDE_COLORS.length-1&&t>KDE_COLORS[i][0])i++;const a=KDE_COLORS[i-1],b=KDE_COLORS[i],u=(t-a[0])/(b[0]-a[0]);return [Math.round(a[1]+u*(b[1]-a[1])),Math.round(a[2]+u*(b[2]-a[2])),Math.round(a[3]+u*(b[3]-a[3])),Math.round(255*Math.min(1,t/.10))];}
function kdeImage(grid,doc){
 const {w,h,west,south,north,east,cell,max,values}=grid,latN=kdeLat(north),latS=kdeLat(south),merc=deg=>Math.log(Math.tan(Math.PI/4+deg*RAD/2)),top=merc(latN),bottom=merc(latS),tile=1024,images=[];
 const latAt=j=>(2*Math.atan(Math.exp(top+(bottom-top)*j/h))-Math.PI/2),rows=new Float64Array(h);for(let j=0;j<h;j++)rows[j]=Math.max(0,Math.min(h-1,(KDE_R*Math.sin(latAt(j+.5))/KDE_C-south)/cell-.5));
 // Tile high-resolution output locally, avoiding WebGL texture-size limits. The same
 // KDE maximum and Mercator conversion are used across every tile without seams.
 for(let y0=0;y0<h;y0+=tile)for(let x0=0;x0<w;x0+=tile){const tw=Math.min(tile,w-x0),th=Math.min(tile,h-y0),canvas=doc.createElement("canvas");canvas.width=tw;canvas.height=th;const ctx=canvas.getContext("2d"),im=ctx.createImageData(tw,th);let used=false;
  for(let j=0;j<th;j++){const fy=rows[y0+j],k=Math.floor(fy),l=Math.min(h-1,k+1),f=fy-k;for(let i=0;i<tw;i++){const v=values[k*w+x0+i]*(1-f)+values[l*w+x0+i]*f;if(v<max*.001)continue;im.data.set(kdeRGBA(v,max),(j*tw+i)*4);used=true;}}
  if(used){ctx.putImageData(im,0,0);const a=kdeLon(west+x0*cell),b=kdeLon(west+(x0+tw)*cell),c=latAt(y0)/RAD,d=latAt(y0+th)/RAD;images.push({url:canvas.toDataURL("image/png"),coordinates:[[a,c],[b,c],[b,d],[a,d]]});}canvas.width=canvas.height=1;
 }
 return images;
}

function modelGeo(seg,u){
 const a=seg.a,b=seg.b,turns=seg.model[3],r=seg.model[4];
 let lon=a.lon+(b.lon-a.lon)*u,lat=a.lat+(b.lat-a.lat)*u;
 if(turns&&u>0&&u<1){
  const cx=EARTH*RAD*Math.cos((a.lat+b.lat)/2*RAD),cy=EARTH*RAD,dx=(b.lon-a.lon)*cx,dy=(b.lat-a.lat)*cy,d=Math.hypot(dx,dy),f=2*Math.PI*turns*u;
  const co=r*(Math.cos(f)-1),si=r*Math.sin(f);lon+=(co*dx/d-si*dy/d)/cx;lat+=(co*dy/d+si*dx/d)/cy;
 }
 return [lon,lat,a.h_egm96_m+(b.h_egm96_m-a.h_egm96_m)*u];
}
function pathArc(seg){
 if(seg.arc)return seg.arc;const steps=seg.model[6].length-1,arc=new Float64Array(steps+1);
 if(!seg.model[3]){for(let k=0;k<=steps;k++)arc[k]=k/steps;}
 else{
  const cx=EARTH*RAD*Math.cos((seg.a.lat+seg.b.lat)/2*RAD),cy=EARTH*RAD;let prev=modelGeo(seg,0);
  for(let k=1;k<=steps;k++){const p=modelGeo(seg,k/steps);arc[k]=arc[k-1]+Math.hypot((p[0]-prev[0])*cx,(p[1]-prev[1])*cy);prev=p;}
  const total=arc[steps];for(let k=1;k<=steps;k++)arc[k]/=total;
 }
 return seg.arc=arc;
}
const PASSAGE_GAP=86400;
// Real measurement times; long gaps are separate migration passages, never stitched across years.
const utcSeconds=p=>Date.parse(p.timestamp_utc)/1000;
function seasonalSeconds(utc){
 const d=new Date(utc*1000);return Date.UTC(2000,d.getUTCMonth(),d.getUTCDate(),d.getUTCHours(),d.getUTCMinutes(),d.getUTCSeconds(),d.getUTCMilliseconds())/1000;
}
function playableSegment(points,models,i,j){
 const a=points[i],b=points[j],v0=a.ground_speed_mps,v1=b.ground_speed_mps,model=models.get(i);
 if(groundObservation(a)&&groundObservation(b)&&horizontalDistance(a,b)<=STOP_RADIUS)return null;
 if(!model||model[1]!==j||![v0,v1].every(v=>Number.isFinite(v)&&v>=0&&v<=MAX_GPS_SPEED)||v0+v1<=0)return null;
 const d=model[5],ta=utcSeconds(a),tb=utcSeconds(b),duration=tb-ta;
 return Number.isFinite(duration)&&duration>0&&Number.isFinite(d)&&d>0?{i,j,a,b,v0,v1,model,d,ta,tb,duration}:null;
}
// Same generalized Bulgaria boundary used to clip the private archive.
const CLIP_BORDER=[[[27.73771,42.65881],[27.73252,42.65532],[27.72962,42.65849],[27.73443,42.66039],[27.73771,42.65881]],[[22.67516,44.21566],[22.69146,44.20438],[22.72711,44.20139],[22.75925,44.18919],[22.76268,44.18745],[22.79495,44.16165],[22.87067,44.13284],[22.88638,44.12318],[22.90188,44.11041],[22.91882,44.10121],[22.92212,44.10004],[22.99214,44.09686],[23.0221,44.08856],[23.04293,44.07575],[23.04801,44.06367],[23.04577,44.05668],[23.03079,44.03538],[23.01484,44.01584],[23.00626,44.01062],[22.93509,44.00126],[22.88788,43.98897],[22.87651,43.97392],[22.86727,43.93436],[22.84687,43.90377],[22.84133,43.8776],[22.84214,43.86929],[22.84423,43.86193],[22.8471,43.85631],[22.85142,43.85059],[22.85881,43.84352],[22.87637,43.83452],[22.89598,43.82982],[22.93859,43.8213],[22.95848,43.81434],[22.99717,43.80787],[23.05691,43.79629],[23.12689,43.80271],[23.13983,43.80494],[23.18998,43.82581],[23.24654,43.83934],[23.26752,43.84568],[23.35162,43.84876],[23.36992,43.84838],[23.39117,43.85061],[23.41127,43.85376],[23.43386,43.85275],[23.48425,43.83828],[23.51311,43.83648],[23.54071,43.81879],[23.54623,43.80665],[23.55767,43.80177],[23.63039,43.79105],[23.66394,43.79923],[23.69994,43.8067],[23.74048,43.80384],[23.75038,43.7999],[23.77649,43.78015],[23.80979,43.77325],[23.86551,43.75338],[23.87499,43.75095],[23.90987,43.7471],[23.95091,43.74567],[23.97772,43.74832],[23.99315,43.74476],[24.05513,43.71931],[24.08188,43.7039],[24.11204,43.69995],[24.17073,43.68486],[24.1958,43.68363],[24.29959,43.69838],[24.30574,43.69883],[24.34076,43.69696],[24.41397,43.72216],[24.42228,43.72652],[24.44017,43.73957],[24.48929,43.76111],[24.53775,43.76073],[24.57026,43.75637],[24.59933,43.74935],[24.65478,43.72359],[24.6782,43.70653],[24.69885,43.69565],[24.73624,43.68805],[24.76298,43.69027],[24.80623,43.70899],[24.81051,43.71004],[24.83306,43.71267],[24.87752,43.70826],[24.95646,43.722],[24.97271,43.72744],[24.99296,43.72807],[24.9969,43.72767],[25.00643,43.72374],[25.01936,43.71234],[25.05635,43.69404],[25.06728,43.69054],[25.07965,43.68815],[25.10725,43.68508],[25.12857,43.68462],[25.13879,43.68653],[25.16548,43.69847],[25.18978,43.69897],[25.20726,43.69304],[25.22066,43.6845],[25.24605,43.68021],[25.26573,43.67167],[25.27638,43.66944],[25.29637,43.65542],[25.36596,43.62447],[25.37921,43.62054],[25.39214,43.61953],[25.40679,43.62022],[25.48551,43.64679],[25.50991,43.64806],[25.52657,43.64328],[25.5381,43.64235],[25.55634,43.64455],[25.62057,43.67071],[25.63562,43.67753],[25.64614,43.68024],[25.65912,43.6861],[25.67531,43.68824],[25.72375,43.68646],[25.74418,43.69209],[25.76875,43.7026],[25.77865,43.70771],[25.78835,43.71601],[25.79962,43.73488],[25.80773,43.743],[25.84138,43.75298],[25.85088,43.75798],[25.85685,43.76287],[25.87557,43.77484],[25.88089,43.78079],[25.88853,43.79598],[25.89175,43.80015],[25.90633,43.81259],[25.93152,43.8398],[25.94618,43.85364],[25.95487,43.86051],[25.98814,43.87952],[26.00733,43.88788],[26.03656,43.89707],[26.05352,43.90415],[26.0607,43.90824],[26.06376,43.91145],[26.08295,43.94762],[26.10245,43.96849],[26.12539,43.97478],[26.13596,43.97944],[26.15548,43.98464],[26.17657,43.98814],[26.1939,43.9867],[26.20298,43.98707],[26.21731,43.99049],[26.25893,44.00456],[26.26098,44.00628],[26.27013,44.00976],[26.29994,44.02482],[26.31019,44.02805],[26.32773,44.03116],[26.33466,44.03413],[26.34596,44.03636],[26.37547,44.03768],[26.397,44.04068],[26.40656,44.04047],[26.42251,44.03751],[26.42703,44.03739],[26.46447,44.04224],[26.4928,44.04331],[26.56549,44.05799],[26.57876,44.05725],[26.60053,44.05334],[26.60767,44.05352],[26.63306,44.05853],[26.64804,44.06264],[26.65856,44.06596],[26.6682,44.07097],[26.67852,44.07452],[26.69625,44.07982],[26.70309,44.08108],[26.7147,44.08113],[26.73086,44.07618],[26.7379,44.07495],[26.74791,44.07518],[26.76123,44.07677],[26.77565,44.08083],[26.80297,44.09296],[26.81684,44.0994],[26.83802,44.11214],[26.85115,44.11483],[26.87015,44.12018],[26.895,44.12911],[26.90116,44.13413],[26.90589,44.13622],[26.92034,44.14003],[26.93244,44.13965],[26.95008,44.13476],[26.96347,44.13266],[26.98573,44.1312],[26.99653,44.13252],[27.00832,44.13726],[27.0272,44.14329],[27.03016,44.14359],[27.041,44.14319],[27.05053,44.1405],[27.05877,44.13675],[27.08425,44.1332],[27.09624,44.13467],[27.10701,44.13868],[27.13497,44.14051],[27.14978,44.13885],[27.16096,44.1354],[27.16734,44.1327],[27.17554,44.12732],[27.18406,44.12009],[27.18863,44.11813],[27.21345,44.1158],[27.23117,44.11544],[27.23854,44.11615],[27.24567,44.1181],[27.26471,44.12618],[27.27134,44.12634],[27.27604,44.1243],[27.27796,44.12226],[27.27607,44.12005],[27.2759,44.11661],[27.27659,44.11523],[27.28411,44.10986],[27.28328,44.1088],[27.27856,44.10753],[27.27627,44.10542],[27.27684,44.09925],[27.27978,44.09366],[27.28463,44.08978],[27.29063,44.08305],[27.29116,44.07517],[27.35614,44.05871],[27.37076,44.03892],[27.3994,44.01237],[27.46873,44.0225],[27.61204,44.01221],[27.64354,44.04797],[27.67365,44.02978],[27.71,43.95932],[27.738,43.95342],[27.75559,43.95838],[27.84354,43.96634],[27.91683,44.00827],[27.94431,43.98478],[27.95419,43.94013],[27.974,43.90502],[27.98439,43.87488],[27.99426,43.84296],[28.0328,43.83027],[28.11959,43.79604],[28.23614,43.75852],[28.34851,43.75219],[28.44558,43.7338],[28.57887,43.7387],[28.5731,43.72445],[28.57718,43.70338],[28.56524,43.69325],[28.56459,43.67619],[28.5691,43.65211],[28.5777,43.63801],[28.56907,43.59936],[28.57795,43.57981],[28.60293,43.55249],[28.60659,43.5382],[28.60087,43.51943],[28.58424,43.48924],[28.57103,43.47294],[28.55478,43.44853],[28.53144,43.42534],[28.51583,43.41546],[28.50735,43.4145],[28.49689,43.40881],[28.47116,43.38344],[28.46583,43.36207],[28.44961,43.3806],[28.41626,43.38733],[28.38742,43.40425],[28.35468,43.4126],[28.30876,43.41794],[28.25787,43.40896],[28.24822,43.40377],[28.2311,43.40346],[28.22326,43.39933],[28.1943,43.39714],[28.18003,43.39788],[28.16435,43.40529],[28.15078,43.40473],[28.09124,43.37471],[28.08063,43.36105],[28.06852,43.33702],[28.06874,43.32708],[28.04835,43.30214],[28.04362,43.27593],[28.02654,43.24645],[28.01836,43.24223],[28.01398,43.22813],[28.00976,43.22336],[27.99952,43.21903],[27.97646,43.21903],[27.94236,43.21079],[27.92663,43.20364],[27.91814,43.19035],[27.91032,43.1873],[27.91547,43.17462],[27.92934,43.1743],[27.94628,43.16882],[27.94003,43.13613],[27.93071,43.12668],[27.92374,43.10635],[27.91276,43.06287],[27.89055,43.04173],[27.88959,43.02287],[27.89222,42.98725],[27.90145,42.9469],[27.90609,42.93035],[27.89758,42.91977],[27.89838,42.90573],[27.90194,42.88758],[27.8983,42.87271],[27.90217,42.85511],[27.88987,42.8522],[27.88262,42.83841],[27.88665,42.81428],[27.90015,42.77213],[27.8906,42.75194],[27.89196,42.74074],[27.90003,42.71957],[27.89691,42.70017],[27.84327,42.70066],[27.82262,42.70383],[27.80786,42.70189],[27.76224,42.70846],[27.73179,42.70829],[27.72033,42.70028],[27.71288,42.67704],[27.71542,42.66754],[27.72328,42.65921],[27.71011,42.64786],[27.69518,42.65108],[27.67693,42.6373],[27.66662,42.63876],[27.6456,42.63715],[27.63567,42.62534],[27.63141,42.60736],[27.63408,42.57776],[27.65012,42.55531],[27.64155,42.55291],[27.63124,42.56138],[27.61686,42.56507],[27.60036,42.55906],[27.59282,42.56353],[27.58343,42.56395],[27.55927,42.55141],[27.53998,42.55898],[27.52758,42.55938],[27.51007,42.55086],[27.49302,42.53092],[27.48517,42.51087],[27.4813,42.49008],[27.47251,42.48409],[27.46434,42.48795],[27.45954,42.48321],[27.45544,42.48733],[27.44739,42.47682],[27.44823,42.4621],[27.46857,42.44497],[27.47527,42.44939],[27.47356,42.45488],[27.48007,42.46045],[27.49179,42.44668],[27.50803,42.43822],[27.5125,42.42881],[27.52039,42.43015],[27.53029,42.43706],[27.53002,42.44096],[27.53785,42.44842],[27.53899,42.45632],[27.57039,42.44575],[27.58168,42.44861],[27.58068,42.45553],[27.58436,42.46123],[27.5988,42.45033],[27.61623,42.44433],[27.62491,42.44684],[27.62786,42.45663],[27.63759,42.44899],[27.65021,42.45013],[27.64776,42.43933],[27.65257,42.43543],[27.65269,42.43073],[27.64822,42.42951],[27.64642,42.4256],[27.65147,42.41703],[27.66062,42.41157],[27.67497,42.41016],[27.68955,42.41822],[27.69174,42.423],[27.68882,42.42527],[27.69354,42.42675],[27.69807,42.42563],[27.69601,42.42066],[27.7021,42.41889],[27.70358,42.41181],[27.707,42.40899],[27.71239,42.40716],[27.72787,42.40964],[27.72415,42.40097],[27.71074,42.40016],[27.70701,42.39292],[27.7097,42.38412],[27.71881,42.37872],[27.71054,42.36759],[27.72147,42.35059],[27.72936,42.34481],[27.72946,42.33756],[27.73884,42.32906],[27.74737,42.32681],[27.75361,42.32793],[27.7587,42.33348],[27.77079,42.33617],[27.78351,42.33515],[27.7755,42.32092],[27.78073,42.31864],[27.78129,42.31377],[27.79018,42.30751],[27.77046,42.30066],[27.77133,42.29443],[27.75552,42.28584],[27.75864,42.271],[27.76523,42.26586],[27.75379,42.26276],[27.7515,42.25721],[27.75668,42.24584],[27.76716,42.24193],[27.77353,42.24388],[27.78122,42.23556],[27.77824,42.23226],[27.77822,42.22596],[27.79319,42.21659],[27.8058,42.21418],[27.81692,42.2072],[27.82319,42.19946],[27.83639,42.19262],[27.85611,42.17216],[27.85444,42.16601],[27.87239,42.15806],[27.88383,42.1456],[27.89497,42.1424],[27.90306,42.13086],[27.91103,42.12615],[27.91037,42.11807],[27.91602,42.11004],[27.92835,42.10292],[27.94633,42.10235],[27.96946,42.07061],[27.98062,42.0638],[27.99049,42.06177],[27.98979,42.05087],[28.01249,42.0286],[28.01231,42.02288],[28.01744,42.01808],[28.02169,42.00518],[28.03081,41.99596],[28.03551,41.98308],[28.02889,41.98308],[28.02297,41.98013],[27.99426,41.98033],[27.97687,41.98909],[27.97498,41.9839],[27.9597,41.9777],[27.95401,41.98004],[27.9437,41.97838],[27.93419,41.98315],[27.9273,41.9779],[27.92131,41.98039],[27.91337,41.97361],[27.90164,41.9812],[27.89746,41.99211],[27.87989,41.99587],[27.86372,42.00499],[27.85964,42.00344],[27.85979,41.99538],[27.85637,41.99245],[27.85324,41.99393],[27.85549,41.99825],[27.85352,42.0005],[27.84434,41.99173],[27.82839,41.9978],[27.82022,41.98836],[27.81915,41.97975],[27.82435,41.97307],[27.8225,41.96258],[27.83319,41.95904],[27.83295,41.94854],[27.81633,41.9528],[27.81445,41.94431],[27.8028,41.95145],[27.79418,41.94984],[27.78086,41.95468],[27.78428,41.96055],[27.78221,41.96374],[27.77037,41.96202],[27.76482,41.96724],[27.74917,41.97035],[27.73884,41.97792],[27.72968,41.9743],[27.706,41.97617],[27.69999,41.97241],[27.68595,41.97105],[27.6718,41.9596],[27.65918,41.95824],[27.65396,41.96128],[27.6422,41.95549],[27.62247,41.95671],[27.62367,41.9484],[27.61271,41.93975],[27.60485,41.94582],[27.58864,41.93276],[27.58411,41.9364],[27.57621,41.93651],[27.56879,41.92572],[27.57229,41.92055],[27.56376,41.91535],[27.57039,41.91129],[27.5708,41.90677],[27.56122,41.90525],[27.54034,41.91764],[27.52804,41.93876],[27.51138,41.95657],[27.49186,41.95289],[27.47053,41.95836],[27.46334,41.96755],[27.44853,41.96823],[27.43851,41.97812],[27.43184,41.98962],[27.4182,41.99026],[27.41044,42.00087],[27.3951,42.00687],[27.39105,42.01754],[27.38392,42.02436],[27.37529,42.04679],[27.36554,42.0562],[27.3382,42.06053],[27.3248,42.07873],[27.31718,42.08001],[27.30975,42.08639],[27.30007,42.08807],[27.29263,42.09599],[27.281,42.09649],[27.26926,42.10369],[27.25385,42.09974],[27.23946,42.10447],[27.2233,42.09871],[27.21655,42.08611],[27.20361,42.08293],[27.19917,42.07857],[27.19884,42.07371],[27.20628,42.06257],[27.20263,42.05974],[27.18972,42.06088],[27.18119,42.0697],[27.16916,42.06536],[27.15979,42.06566],[27.15248,42.07124],[27.14128,42.06642],[27.13311,42.06678],[27.12592,42.07615],[27.11492,42.0796],[27.10836,42.08627],[27.07613,42.08879],[27.06717,42.09239],[27.05965,42.08834],[27.03301,42.07961],[27.02501,42.08022],[27.02223,42.07469],[27.02727,42.0625],[27.02538,42.0563],[27.0066,42.0385],[26.98274,42.03685],[26.98389,42.01971],[26.96523,41.99759],[26.94923,42.00021],[26.9284,42.00029],[26.92137,41.99461],[26.91299,41.99445],[26.90087,41.98644],[26.8704,41.99038],[26.8575,41.98316],[26.85025,41.9824],[26.84683,41.97091],[26.84366,41.9697],[26.83357,41.9694],[26.82678,41.97326],[26.81387,41.97434],[26.79619,41.98298],[26.7921,41.98935],[26.78741,41.9896],[26.7793,41.97918],[26.77304,41.97959],[26.76306,41.96931],[26.75931,41.97013],[26.75382,41.95843],[26.72854,41.96086],[26.71615,41.9666],[26.67514,41.96881],[26.66723,41.96543],[26.62387,41.97853],[26.61726,41.96512],[26.58669,41.94753],[26.56154,41.92627],[26.57138,41.9123],[26.58459,41.90265],[26.56822,41.88741],[26.5677,41.88302],[26.57921,41.8779],[26.58037,41.87186],[26.56546,41.86645],[26.56422,41.85464],[26.55255,41.84821],[26.53861,41.82348],[26.4237,41.8228],[26.36906,41.82068],[26.34805,41.78914],[26.34294,41.78337],[26.34092,41.77107],[26.33765,41.765],[26.33386,41.76337],[26.33225,41.7582],[26.32989,41.75605],[26.32718,41.74232],[26.32843,41.73698],[26.34591,41.72479],[26.35837,41.71471],[26.35788,41.7111],[26.32957,41.71509],[26.30722,41.70939],[26.2754,41.7147],[26.25085,41.72297],[26.22899,41.73996],[26.21185,41.73235],[26.18354,41.73903],[26.17306,41.74874],[26.13846,41.73531],[26.12204,41.7305],[26.11225,41.71392],[26.08707,41.71637],[26.07019,41.70907],[26.06743,41.69969],[26.06188,41.69744],[26.06134,41.68837],[26.06789,41.67244],[26.06464,41.66316],[26.07099,41.65036],[26.08179,41.6415],[26.09029,41.64174],[26.09517,41.62678],[26.11938,41.62469],[26.12399,41.63053],[26.13683,41.63215],[26.13805,41.61498],[26.15384,41.60375],[26.1494,41.58839],[26.14823,41.55496],[26.15756,41.55266],[26.17646,41.5548],[26.18173,41.53984],[26.1849,41.52012],[26.17335,41.50552],[26.17077,41.49328],[26.1576,41.48782],[26.15331,41.48426],[26.15608,41.47376],[26.17472,41.46352],[26.20052,41.43847],[26.19708,41.43646],[26.18863,41.43801],[26.1747,41.43319],[26.16081,41.42063],[26.16393,41.40687],[26.15585,41.38922],[26.1512,41.38658],[26.14713,41.37663],[26.1374,41.37494],[26.13668,41.36445],[26.1296,41.35403],[26.12089,41.35578],[26.11324,41.35346],[26.10675,41.35648],[26.09704,41.35428],[26.09155,41.34638],[26.08297,41.34549],[26.06778,41.3494],[26.05386,41.34698],[26.03598,41.35009],[26.02888,41.34651],[26.01065,41.34396],[26.00428,41.33827],[25.99897,41.32715],[25.98847,41.32539],[25.97656,41.31883],[25.93556,41.32031],[25.92848,41.31511],[25.90644,41.30758],[25.88426,41.30476],[25.86875,41.31367],[25.87271,41.32158],[25.87144,41.32825],[25.8547,41.32773],[25.84656,41.33682],[25.82307,41.34722],[25.81516,41.33704],[25.78815,41.33189],[25.78007,41.32151],[25.76964,41.32024],[25.7624,41.32389],[25.74486,41.31613],[25.73891,41.31836],[25.72079,41.31762],[25.71244,41.30191],[25.71361,41.2934],[25.71067,41.29179],[25.70089,41.29339],[25.69371,41.30136],[25.6842,41.3059],[25.66556,41.30858],[25.65741,41.31394],[25.63666,41.31084],[25.62308,41.30413],[25.58675,41.30951],[25.58453,41.31331],[25.5744,41.31803],[25.56133,41.31828],[25.54532,41.30944],[25.52952,41.27739],[25.52456,41.27712],[25.51683,41.2829],[25.50243,41.28647],[25.47529,41.28806],[25.46924,41.28317],[25.45061,41.28039],[25.44346,41.27629],[25.43254,41.27509],[25.42681,41.26453],[25.41605,41.26588],[25.38583,41.25681],[25.36738,41.25935],[25.35615,41.25107],[25.34157,41.24718],[25.33571,41.24094],[25.29684,41.24463],[25.29183,41.24203],[25.28805,41.23533],[25.28138,41.23613],[25.26482,41.24394],[25.23885,41.24524],[25.23298,41.24868],[25.23262,41.25595],[25.2247,41.26463],[25.22513,41.27174],[25.2212,41.28087],[25.20805,41.29149],[25.18338,41.2986],[25.17981,41.3022],[25.17938,41.31019],[25.17148,41.31264],[25.16518,41.31133],[25.15942,41.31749],[25.15247,41.3161],[25.14392,41.32234],[25.13122,41.32528],[25.12382,41.33355],[25.1254,41.3416],[25.11295,41.34223],[25.09953,41.33536],[25.08426,41.33905],[25.06992,41.34849],[25.06307,41.35946],[25.05514,41.36452],[24.97703,41.37691],[24.95401,41.38699],[24.94159,41.38716],[24.91909,41.40384],[24.91696,41.40841],[24.89699,41.4068],[24.88524,41.3982],[24.88154,41.39218],[24.86648,41.39136],[24.85183,41.39931],[24.82021,41.40058],[24.82158,41.38545],[24.81513,41.36987],[24.81534,41.35349],[24.80411,41.34589],[24.78396,41.36019],[24.76903,41.36543],[24.76165,41.37122],[24.76057,41.37576],[24.74693,41.38117],[24.73715,41.39726],[24.73496,41.41161],[24.72927,41.41646],[24.72258,41.41614],[24.71428,41.4202],[24.69379,41.419],[24.68236,41.42453],[24.6728,41.41856],[24.65912,41.41678],[24.65701,41.41866],[24.65845,41.42617],[24.66304,41.4317],[24.6564,41.43459],[24.6278,41.43108],[24.61675,41.42428],[24.60884,41.42725],[24.59721,41.44269],[24.59597,41.45023],[24.59879,41.45732],[24.59605,41.46497],[24.57376,41.4753],[24.56802,41.49121],[24.55999,41.50145],[24.5628,41.51544],[24.55657,41.52419],[24.5566,41.52932],[24.5469,41.53918],[24.55264,41.54884],[24.55175,41.55221],[24.54246,41.55747],[24.53516,41.55632],[24.534,41.56484],[24.52511,41.56812],[24.50911,41.55911],[24.49916,41.55861],[24.49549,41.55444],[24.48616,41.5573],[24.47572,41.55221],[24.47188,41.5464],[24.46361,41.54299],[24.46262,41.52975],[24.45154,41.52248],[24.44015,41.52841],[24.4145,41.52947],[24.40998,41.53779],[24.40603,41.53931],[24.38539,41.53615],[24.37051,41.52275],[24.36844,41.51821],[24.36317,41.51714],[24.35168,41.52421],[24.33733,41.52579],[24.33098,41.52089],[24.322,41.51971],[24.31347,41.51359],[24.30413,41.51151],[24.29659,41.52489],[24.30188,41.53798],[24.29635,41.54531],[24.28527,41.55221],[24.27193,41.55824],[24.27422,41.56816],[24.26184,41.57359],[24.2427,41.5626],[24.22923,41.54796],[24.21249,41.55101],[24.20768,41.54336],[24.192,41.5317],[24.19088,41.51863],[24.17523,41.51545],[24.17393,41.52266],[24.16152,41.52876],[24.15794,41.53705],[24.14998,41.53885],[24.13467,41.53389],[24.13085,41.54075],[24.11646,41.54021],[24.10757,41.54333],[24.10138,41.54995],[24.07852,41.54181],[24.07474,41.5315],[24.05974,41.52211],[24.06035,41.5113],[24.0663,41.49904],[24.06127,41.4853],[24.07022,41.4798],[24.07287,41.46678],[24.05576,41.45975],[24.04678,41.45129],[24.03916,41.4516],[24.03431,41.45633],[24.024,41.45658],[24.01728,41.46781],[24.00666,41.45605],[23.99656,41.45445],[23.99516,41.44973],[23.97946,41.43986],[23.97082,41.43896],[23.94386,41.45084],[23.94123,41.46059],[23.93461,41.46452],[23.93005,41.47235],[23.91458,41.48048],[23.90957,41.47659],[23.90575,41.45761],[23.89127,41.45093],[23.88211,41.45383],[23.86573,41.44979],[23.85649,41.44979],[23.85016,41.44064],[23.82291,41.43677],[23.80076,41.43695],[23.79091,41.42597],[23.78834,41.41802],[23.76829,41.39745],[23.76395,41.39735],[23.75569,41.40313],[23.73063,41.40733],[23.69344,41.40479],[23.67402,41.40933],[23.64798,41.39372],[23.64576,41.38046],[23.63749,41.37599],[23.62431,41.3757],[23.59779,41.37833],[23.57873,41.39025],[23.54975,41.38678],[23.53695,41.39489],[23.53275,41.40241],[23.52439,41.40498],[23.48227,41.3991],[23.43867,41.40584],[23.41978,41.39894],[23.40447,41.40114],[23.39772,41.39547],[23.38794,41.39066],[23.37565,41.3819],[23.36258,41.37876],[23.35294,41.36843],[23.34348,41.36524],[23.33988,41.36555],[23.32156,41.39923],[23.28313,41.3995],[23.25668,41.38302],[23.23281,41.37536],[23.22701,41.36695],[23.23044,41.34903],[23.22333,41.33566],[23.21514,41.3298],[23.19844,41.32268],[23.18142,41.31939],[23.17401,41.32101],[23.1651,41.32178],[23.11976,41.32038],[23.1073,41.3169],[23.09531,41.31725],[23.02573,41.33307],[23.01519,41.32979],[22.98391,41.33509],[22.9689,41.33372],[22.93285,41.34007],[22.92759,41.33854],[22.9388,41.34224],[22.95003,41.35164],[22.96548,41.35439],[22.96226,41.37969],[22.96601,41.3955],[22.96061,41.4083],[22.95277,41.4174],[22.96237,41.42974],[22.97016,41.43246],[22.97884,41.4457],[22.97663,41.45263],[22.96482,41.464],[22.96696,41.47396],[22.9616,41.4777],[22.95847,41.49405],[22.96945,41.5053],[22.97062,41.5158],[22.96023,41.53047],[22.95835,41.53543],[22.95862,41.53801],[22.96011,41.54037],[22.96026,41.54312],[22.96395,41.54376],[22.96972,41.54333],[22.96914,41.55221],[22.97205,41.56215],[22.9664,41.56911],[22.96518,41.57764],[22.9596,41.58453],[22.95237,41.58714],[22.95014,41.5924],[22.95312,41.61841],[22.94934,41.63192],[22.95183,41.64103],[22.96129,41.64727],[22.9834,41.64801],[22.98296,41.65701],[22.99554,41.67429],[23.00741,41.68275],[23.01341,41.69182],[23.02191,41.70158],[23.03412,41.70944],[23.03082,41.72956],[23.0127,41.7596],[23.00621,41.76813],[22.99517,41.76749],[22.966,41.77328],[22.964,41.78789],[22.95474,41.79593],[22.94191,41.81676],[22.9428,41.82877],[22.93666,41.84154],[22.93719,41.84716],[22.93223,41.84977],[22.92659,41.8628],[22.91625,41.87576],[22.90193,41.87764],[22.90085,41.89122],[22.89728,41.89622],[22.89866,41.90392],[22.89327,41.91599],[22.88268,41.92255],[22.87453,41.93627],[22.87754,41.94219],[22.87432,41.95422],[22.8774,41.97465],[22.87467,41.97945],[22.87498,41.99632],[22.86478,42.00283],[22.86959,42.01161],[22.86721,42.0222],[22.85365,42.02512],[22.82696,42.0221],[22.81502,42.02903],[22.80004,42.04521],[22.79203,42.03816],[22.7783,42.03744],[22.75044,42.04625],[22.73698,42.04643],[22.71639,42.0678],[22.6951,42.0632],[22.68023,42.06382],[22.6612,42.07303],[22.65191,42.0766],[22.62962,42.0937],[22.5991,42.10001],[22.59049,42.10909],[22.58287,42.10945],[22.56744,42.11726],[22.54824,42.13405],[22.52857,42.13995],[22.52299,42.14716],[22.51041,42.15516],[22.51501,42.15865],[22.50604,42.1698],[22.50156,42.19475],[22.48647,42.20094],[22.47701,42.20076],[22.47011,42.20286],[22.44923,42.23593],[22.44858,42.24304],[22.44033,42.24804],[22.43404,42.25719],[22.42536,42.257],[22.42351,42.26328],[22.41567,42.267],[22.40204,42.28094],[22.40073,42.28981],[22.38976,42.29492],[22.37905,42.30812],[22.36021,42.31116],[22.36677,42.32195],[22.39923,42.32629],[22.40458,42.33199],[22.41644,42.32968],[22.4243,42.33246],[22.43316,42.32376],[22.45358,42.33251],[22.46231,42.34405],[22.46032,42.36261],[22.47019,42.3758],[22.47701,42.37841],[22.48062,42.38231],[22.47966,42.39322],[22.49517,42.39639],[22.51463,42.39535],[22.51955,42.39788],[22.52372,42.41352],[22.53535,42.42256],[22.53632,42.43335],[22.54312,42.44957],[22.54135,42.45468],[22.54397,42.46206],[22.55822,42.47947],[22.55863,42.48563],[22.54626,42.50761],[22.5222,42.52645],[22.514,42.52772],[22.50041,42.53524],[22.49025,42.54776],[22.47701,42.55423],[22.47233,42.55903],[22.47167,42.56072],[22.45344,42.56638],[22.43914,42.56646],[22.44127,42.58829],[22.44935,42.59718],[22.45172,42.61169],[22.45842,42.62212],[22.45913,42.63036],[22.46458,42.63318],[22.46663,42.63784],[22.46624,42.64105],[22.45746,42.64573],[22.46147,42.64849],[22.46012,42.65534],[22.47222,42.66696],[22.47529,42.67498],[22.46995,42.68132],[22.46073,42.68447],[22.45927,42.68884],[22.47126,42.69473],[22.47701,42.71133],[22.48686,42.72093],[22.49511,42.72332],[22.50053,42.74012],[22.49676,42.74558],[22.4858,42.75046],[22.47701,42.76207],[22.47567,42.76685],[22.46054,42.77844],[22.45593,42.79264],[22.44113,42.80668],[22.44003,42.82135],[22.44282,42.82546],[22.46462,42.83259],[22.47076,42.83122],[22.47701,42.83347],[22.51516,42.85693],[22.51751,42.8633],[22.51551,42.86854],[22.52097,42.87533],[22.53668,42.88136],[22.57321,42.86495],[22.57392,42.87702],[22.58414,42.89122],[22.61762,42.89571],[22.6247,42.89192],[22.64032,42.87862],[22.65345,42.88276],[22.6609,42.88152],[22.67302,42.87536],[22.67789,42.86593],[22.69816,42.884],[22.70554,42.88055],[22.71349,42.88631],[22.7302,42.88794],[22.73689,42.88549],[22.7484,42.88979],[22.75899,42.90399],[22.76172,42.91183],[22.7738,42.91914],[22.77884,42.92868],[22.76918,42.94672],[22.78173,42.95318],[22.78604,42.98183],[22.84649,43.00343],[22.86339,43.02152],[22.89704,43.03563],[22.90001,43.04759],[22.9096,43.05697],[22.91984,43.08056],[22.93331,43.08806],[22.95182,43.09247],[22.98253,43.11172],[22.99554,43.13928],[22.99428,43.1502],[22.99659,43.15795],[22.98766,43.16732],[23.00547,43.18678],[23.00621,43.19288],[22.99976,43.19311],[22.98359,43.20194],[22.96147,43.20649],[22.94137,43.20325],[22.9184,43.21932],[22.90794,43.22097],[22.89737,43.22689],[22.87128,43.25463],[22.86779,43.26753],[22.86052,43.27349],[22.84867,43.27675],[22.84292,43.28609],[22.8446,43.29656],[22.83007,43.31708],[22.82621,43.33041],[22.79652,43.34184],[22.78762,43.35268],[22.77032,43.364],[22.76749,43.37622],[22.74745,43.38661],[22.73473,43.38883],[22.72232,43.39524],[22.6804,43.39446],[22.66698,43.40275],[22.66668,43.41095],[22.65969,43.42602],[22.64042,43.4328],[22.62502,43.42831],[22.59801,43.43586],[22.59228,43.43992],[22.5875,43.45121],[22.57587,43.46388],[22.55384,43.46254],[22.53436,43.47215],[22.52535,43.48688],[22.5232,43.49652],[22.50712,43.51728],[22.50258,43.52894],[22.5021,43.54119],[22.49009,43.55801],[22.48882,43.56727],[22.49528,43.58217],[22.48885,43.5921],[22.4923,43.60325],[22.48358,43.62468],[22.49007,43.63306],[22.49065,43.63909],[22.47723,43.65642],[22.45763,43.66035],[22.43963,43.67384],[22.42354,43.67938],[22.40784,43.69598],[22.40356,43.71907],[22.395,43.73012],[22.39923,43.73777],[22.39887,43.75104],[22.40155,43.75834],[22.39488,43.76024],[22.37798,43.77522],[22.3575,43.81057],[22.36095,43.82251],[22.37004,43.83097],[22.38287,43.85911],[22.39386,43.90684],[22.38865,43.92621],[22.40847,43.94117],[22.40686,43.94787],[22.41101,43.9553],[22.4127,43.97101],[22.40931,43.98589],[22.41601,43.99244],[22.41038,43.99721],[22.41097,44.00454],[22.43951,44.01025],[22.4446,44.0167],[22.46832,44.01526],[22.48462,44.02036],[22.49548,44.01826],[22.52735,44.01972],[22.53106,44.02083],[22.53266,44.02507],[22.53877,44.02582],[22.54078,44.03127],[22.54347,44.03365],[22.53794,44.03817],[22.54195,44.04212],[22.53481,44.04701],[22.53068,44.04831],[22.53264,44.05088],[22.53486,44.05221],[22.5545,44.05358],[22.55977,44.05755],[22.58065,44.05407],[22.58215,44.06206],[22.62025,44.064],[22.61984,44.06871],[22.62331,44.07295],[22.61645,44.07826],[22.61913,44.08297],[22.61953,44.09615],[22.61047,44.1083],[22.61988,44.14837],[22.62499,44.14905],[22.62713,44.1553],[22.61623,44.16426],[22.61744,44.16967],[22.63352,44.17523],[22.63167,44.18244],[22.64068,44.18509],[22.6388,44.19108],[22.64484,44.19864],[22.64611,44.20726],[22.65581,44.20747],[22.66418,44.21278],[22.66822,44.20906],[22.67516,44.21566]]];
function nearClipBorder(p){
 const cx=EARTH*RAD*Math.cos(p.lat*RAD),cy=EARTH*RAD,r=2000;
 for(const ring of CLIP_BORDER)for(let k=1;k<ring.length;k++){
  const a=ring[k-1],b=ring[k],ax=(a[0]-p.lon)*cx,ay=(a[1]-p.lat)*cy,bx=(b[0]-p.lon)*cx,by=(b[1]-p.lat)*cy;
  if(Math.min(ax,bx)>r||Math.max(ax,bx)<-r||Math.min(ay,by)>r||Math.max(ay,by)<-r)continue;
  const dx=bx-ax,dy=by-ay,d=dx*dx+dy*dy,t=d?Math.max(0,Math.min(1,-(ax*dx+ay*dy)/d)):0;
  if(Math.hypot(ax+t*dx,ay+t*dy)<=r)return true;
 }
 return false;
}
// 500 m nominal map-space radius, with 12–72 px visual limits. At other
// scales this is a legibility marker, never a geographic buffer or measurement.
function pulseRadiusMeters(lat,zoom){
 const metresPerPixel=2*Math.PI*6378137*Math.cos(lat*RAD)/(512*2**zoom);
 return Math.max(12,Math.min(72,STOP_RADIUS/metresPerPixel))*metresPerPixel;
}
function groundObservation(p){
 const mode=authorFlight(p),v=p.ground_speed_mps;
 if(mode==="active"||mode==="passive")return false;
 if(mode==="nonflight"&&(!Number.isFinite(v)||v<=4)&&(!Number.isFinite(p.agl_m)||Math.abs(p.agl_m)<=50))return true;
 return Number.isFinite(v)&&v>=0&&v<=2&&Number.isFinite(p.agl_m)&&p.agl_m>=0&&p.agl_m<=20;
}
function localLanding(points,last,next){
 const a=last.b,limit=next?next.i:points.length-1,observations=[];
 for(let k=last.j;k<=limit;k++){
  const p=points[k];if(p.track_id!==a.track_id){if(!next)break;continue;}
  const t=utcSeconds(p);
  if(t-last.tb>STOP_GAP_MAX)break;
  if(horizontalDistance(a,p)>STOP_RADIUS)return null;
  if(groundObservation(p))observations.push(p);
 }
 const anchor=observations.find(p=>renderable(p));
 if(!anchor)return null;
 const author=observations.some(p=>authorFlight(p)==="nonflight");
 const repeated=observations.length>=2&&utcSeconds(observations.at(-1))-utcSeconds(observations[0])>=STOP_GAP_MIN;
 // Near a clipped border, and at unobserved terminal ends, require independent
 // observed ground evidence: an author classification or repeated ground fixes.
 if((!next||nearClipBorder(a))&&!author&&!repeated)return null;
 return {next:next?.i??null,gap:next?next.ta-last.tb:0,anchor,terminal:!next};
}
function detectStops(points,links,models){
 const prev=new Map(),stops=new Map();
 for(const [i,j] of links){
  const seg=playableSegment(points,models,i,j);if(!seg)continue;
  const last=prev.get(seg.a.track_id);
  if(last&&last.j<i){
   const gap=seg.ta-last.tb;
   if(gap>=STOP_GAP_MIN&&gap<=STOP_GAP_MAX&&horizontalDistance(last.b,seg.a)<=STOP_RADIUS){
    const landing=localLanding(points,last,seg);if(landing)stops.set(last.j,landing);
   }
  }
  prev.set(seg.a.track_id,seg);
 }
 for(const last of prev.values()){const landing=localLanding(points,last,null);if(landing)stops.set(last.j,landing);}
 return stops;
}
function makePlayback(points,links,models,stops=detectStops(points,links,models)){
 const latest=new Map(),tracks=[];let count=0,thermal=0;
 for(const [i,j] of links){
  const candidate=playableSegment(points,models,i,j);if(!candidate)continue;
  const {a,b,v0,v1,model,d,ta,tb,duration}=candidate;
  let tr=latest.get(a.track_id),prev=tr?.segments.at(-1),stop=prev&&stops.get(prev.j)?.next===i?stops.get(prev.j):null;
  if(!tr||(!stop&&ta-tr.endUTC>PASSAGE_GAP)){
   tr={segments:[],duration:0,distance:0,source:a.source,trackId:a.track_id,startUTC:ta,endUTC:ta,startSeason:seasonalSeconds(ta)};
   tracks.push(tr);latest.set(a.track_id,tr);
  }
  prev=tr.segments.at(-1);
  const start=ta-tr.startUTC,from=tr.distance,continuous=!!prev&&prev.j===i&&prev.end===start;
  if(prev&&stop)prev.stopAfter=stop;
  const runFrom=continuous?prev.runFrom:from;
  tr.segments.push({i,j,a,b,v0,v1,d,duration,start,end:start+duration,from,to:from+d,runFrom,model});
  tr.duration=tb-tr.startUTC;tr.endUTC=tb;tr.distance+=d;count++;if(model[2]===1)thermal++;
 }
 let maxPieces=0;
 for(const tr of tracks){
  const final=tr.segments.at(-1),landing=stops.get(final.j);
  if(landing?.terminal){final.stopAfter=landing;tr.duration=Math.max(tr.duration,utcSeconds(landing.anchor)-tr.startUTC);tr.endUTC=tr.startUTC+tr.duration;}

  let left=0,pieces=0,peak=0;const segs=tr.segments;
  for(let k=0;k<segs.length;k++){
   pieces+=segs[k].model[6].length-1;
   while(left<k&&segs[k].from-segs[left].to>=TRAIL_METERS){pieces-=segs[left++].model[6].length-1;}
   peak=Math.max(peak,pieces);
  }
  maxPieces+=peak+2;
 }
 const axis=(key)=>{
  if(!tracks.length)return {start:0,total:0};
  if(key==="relative")return {start:0,total:Math.max(...tracks.map(tr=>tr.duration))};
  const get=tr=>key==="season"?tr.startSeason:tr.startUTC,start=Math.min(...tracks.map(get)),end=Math.max(...tracks.map(tr=>get(tr)+tr.duration));
  return {start,total:end-start};
 };
 return {tracks,count,thermal,maxPieces,axes:{relative:axis("relative"),season:axis("season"),utc:axis("utc")}};
}
// Recorded GPS time controls the common clock. Measured endpoint speeds control the relative
// acceleration on the illustrative chord, without claiming exact within-interval speed.
function progressAt(seg,t){
 const u=Math.min(1,Math.max(0,(t-seg.start)/seg.duration));
 return Math.min(1,Math.max(0,(2*seg.v0*u+(seg.v1-seg.v0)*u*u)/(seg.v0+seg.v1)));
}
function inverseProgress(seg,u){if(u<=0)return 0;if(u>=1)return 1;const sum=seg.v0+seg.v1,disc=Math.max(0,seg.v0*seg.v0+(seg.v1-seg.v0)*sum*u);return Math.min(1,Math.max(0,sum*u/(seg.v0+Math.sqrt(disc))));}
function commonFactor(total,mode){
 const [kind,value]=mode.split(":");return kind==="sync"?total/Number(value):Number(value);
}
function commonClock(total,seconds,mode){return Math.max(0,Math.min(total,seconds*commonFactor(total,mode)));}
function trackOffset(track,axis,base){return axis==="relative"?0:(axis==="season"?track.startSeason:track.startUTC)-base.start;}
function trackElapsed(track,clock,axis,base){return clock-trackOffset(track,axis,base);}
function trailAlpha(distance,at,fade=1){return fade>0?.92*fade*Math.max(0,1-(distance-at)/(TRAIL_METERS*fade))**.65:0;}
function playbackState(track,elapsed,factor=1){
 const empty={head:null,trail:[],distance:0,stop:false,fade:0};
 if(elapsed<0||!track.segments.length)return empty;
 const segs=track.segments,t=elapsed;
 let lo=0,hi=segs.length-1;
 while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(segs[mid].start<=t)lo=mid;else hi=mid-1;}
 const seg=segs[lo],u=progressAt(seg,t),distance=seg.from+seg.d*u,ended=t>=seg.end,next=segs[lo+1];
 // Fade in screen time, so ending behaviour is stable across speed settings.
 // For a short gap complete the fade by the time the next real segment starts.
 const duration=next?Math.min(FADE_SECONDS,(next.start-seg.end)/Math.max(factor,1e-9)):FADE_SECONDS;
 const phase=ended?Math.max(0,Math.min(1,(t-seg.end)/Math.max(factor*duration,1e-9))):0;
 const fade=1-phase*phase*(3-2*phase),stop=ended&&!!seg.stopAfter&&t>=utcSeconds(seg.stopAfter.anchor)-track.startUTC;
 const anchor=stop?seg.stopAfter.anchor:null,head=stop||fade>0?{seg,u,paused:ended,finished:ended&&!next,anchor,opacity:stop?1:fade}:null;
 const trail=[],oldest=Math.max(seg.runFrom,distance-TRAIL_METERS*fade);
 for(let k=lo;fade>0&&k>=0;k--){
  const s=segs[k];if(s.to<=oldest)break;
  const u0=Math.max(0,(oldest-s.from)/s.d),u1=k===lo?u:1;
  if(u1>u0)trail.push({seg:s,u0,u1,a0:trailAlpha(distance,s.from+u0*s.d,fade),a1:trailAlpha(distance,s.from+u1*s.d,fade)});
 }
 return {head,trail,distance,stop,fade,ending:ended};
}

function mount(map,host,auth,onExpired){
 if(!route()||!auth())return null;
 const abort=new AbortController(),doc=root.document,T=root.THREE,ML=root.maplibregl;
 let db=null,disposed=false,loading=false,generation=0,registered=false,scene,camera,renderer,geometry=[],originMatrix,pointObject,lineObject,trailObject,birdObject,curtainObject,columnObject,pulseObject,cumulativeObject,cumulativeCurtainObject,popup=null,terrainStamp="",animationTracks=[],cachedSegments=new Set(),animationTime=0,lastFrame=null,playbackCount=0,thermalCount=0,clockMeta={start:0,total:0},cumTimes=[],cumPieces=[],cumCurtainOffsets=null,clock=0,paused=false,filterStamp="",kdeCache=null,kdeTiles=[],pointKdeCache=null,pointKdeTiles=[],flightModes=new Map(),knownStops=new Map(),pulseCount=0,pointObjects=new Map();
 const make=(tag,label)=>{const e=doc.createElement(tag);if(label)e.textContent=label;return e;};
 const panel=make("details");panel.id="vePrivateBirdGPS";panel.append(make("summary","GPS на птици · личен 3D слой"));
 const body=make("div");body.style.cssText="display:grid;gap:7px;min-width:0;margin:6px 0";
 const status=make("small","Данните не се зареждат автоматично.");status.setAttribute("role","status");
 const remote=make("button","Зареди от частното хранилище");remote.type="button";
 const local=make("input");local.type="file";local.multiple=true;local.setAttribute("webkitdirectory","");local.setAttribute("aria-label","Избери локална папка private-branch");const ll=make("label","Или избери локалната папка private-branch");ll.append(local);
 const source=make("select"),track=make("select"),start=make("input"),end=make("input");start.type=end.type="date";
 const minAGL=make("input"),maxAGL=make("input");minAGL.type=maxAGL.type="number";minAGL.min=maxAGL.min="0";minAGL.placeholder="AGL от (m)";maxAGL.placeholder="AGL до (m)";minAGL.setAttribute("aria-label","AGL от (m)");maxAGL.setAttribute("aria-label","AGL до (m)");
 source.setAttribute("aria-label","GPS източник");track.setAttribute("aria-label","Предавател / серия");start.setAttribute("aria-label","От дата");end.setAttribute("aria-label","До дата");
 const opt=(s,v,l)=>{const o=make("option",l);o.value=v;s.append(o);};
 const check=(caption,initial)=>{const l=make("label"),c=make("input");c.type="checkbox";c.checked=initial;l.append(c,doc.createTextNode(" "+caption));return [l,c];};
 const [visL,visible]=check("Покажи GPS",true),[pointL,showPoints]=check("Покажи всички GPS точки",true),[linksL,showLinks]=check("Връзки между измерени точки (3D)",false),[animateL,animate]=check("Анимирай точки и следи (3D, модел)",!(root.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)),[cumL,showCum]=check("Натрупана следа до общото време",false),[cumCurtainL,showCumCurtain]=check("Полупрозрачна проекция на натрупаната следа до DEM",false),[columnL,showColumn]=check("Полупрозрачна проекция до DEM",true),[footL,footprints]=check("2D проекции на точки с височина",false),[unknownL,unknown]=check("Точки без надеждна височина (само 2D)",true),[reviewL,review]=check("Покажи височини за проверка (само 2D)",false);
 const pointTypes=make("details"),pointTypeChecks=new Map();pointTypes.append(make("summary","GPS точки по тип полет"));
 for(const [mode,label] of FLIGHT_MODES.slice(1)){const [l,c]=check(label,true);c.setAttribute("aria-label","GPS точки: "+label);l.style.display="block";pointTypes.append(l);pointTypeChecks.set(mode,c);}
 const pointMode=i=>flightModes.get(i)?.mode||authorFlight(db.points[i])||"unknown";
 const modeVisible=mode=>pointTypeChecks.get(mode)?.checked!==false;
 const [kdeL,showKDE]=check("Kernel density на траекториите",false),kdeSettings=make("div"),kdeBandwidth=make("select"),kdeOpacity=make("input"),kdeLegend=make("div"),kdeInfo=make("small");
 kdeSettings.style.cssText="display:none;gap:4px;padding:5px 0 7px 12px";kdeBandwidth.setAttribute("aria-label","KDE изглаждане (σ, km)");
 for(const n of [.25,.5,1,2,5,10,20])opt(kdeBandwidth,String(n),n<1?(n*1000)+" m":n+" km");kdeBandwidth.value="5";
 const bwL=make("label","KDE изглаждане (σ)");bwL.append(kdeBandwidth);
 kdeOpacity.type="range";kdeOpacity.min="0";kdeOpacity.max="100";kdeOpacity.value="75";kdeOpacity.setAttribute("aria-label","Непрозрачност на KDE");kdeOpacity.style.width="100%";
 const opL=make("label","Непрозрачност");opL.append(kdeOpacity);
 kdeLegend.style.cssText="height:10px;border-radius:4px;background:linear-gradient(to right,#253978 0%,#2377eb 12%,#00e2df 35%,#f5ed35 60%,#fd8416 82%,#e1162c 100%)";
 const kdeScale=make("small");kdeScale.style.cssText="display:flex;justify-content:space-between;font-variant-numeric:tabular-nums";
 const kdeMin=make("span","0"),kdeMax=make("span");kdeScale.append(kdeMin,kdeMax);
 const kdeNote=make("small","Дължина на проверени GPS връзки (km/km²); Гаусово ядро, адаптивна клетка 125–1000 m. Цветовете са относителни към максимума в текущия филтър. Без моделирани спирали и без допълване на пропуски; не е численост или риск от сблъсък.");
 kdeSettings.append(bwL,opL,kdeLegend,kdeScale,kdeInfo,kdeNote);
 const [pointKdeL,showPointKDE]=check("Kernel density на GPS точките по траекториите",false),pointKdeSettings=make("div"),pointKdeMode=make("select"),pointKdeBandwidth=make("select"),pointKdeOpacity=make("input"),pointKdeLegend=make("div"),pointKdeInfo=make("small");
 pointKdeSettings.style.cssText=kdeSettings.style.cssText;
 pointKdeMode.setAttribute("aria-label","Полетен режим за KDE на точки");for(const [v,label] of FLIGHT_MODES)opt(pointKdeMode,v,label);
 const modeL=make("label","Полетен режим");modeL.append(pointKdeMode);
 pointKdeBandwidth.setAttribute("aria-label","KDE на точки изглаждане (σ, km)");for(const n of [.25,.5,1,2,5,10,20])opt(pointKdeBandwidth,String(n),n<1?(n*1000)+" m":n+" km");pointKdeBandwidth.value="1";
 const pointBwL=make("label","KDE на точки изглаждане (σ)");pointBwL.append(pointKdeBandwidth);
 pointKdeOpacity.type="range";pointKdeOpacity.min="0";pointKdeOpacity.max="100";pointKdeOpacity.value="75";pointKdeOpacity.setAttribute("aria-label","Непрозрачност на KDE на точки");pointKdeOpacity.style.width="100%";
 const pointOpL=make("label","Непрозрачност");pointOpL.append(pointKdeOpacity);
 pointKdeLegend.style.cssText=kdeLegend.style.cssText;
 const pointKdeScale=make("small");pointKdeScale.style.cssText=kdeScale.style.cssText;const pointKdeMax=make("span");pointKdeScale.append(make("span","0"),pointKdeMax);
 const pointKdeEvidence=make("small");
 const pointKdeNote=make("small","Една единица на уникална измерена GPS точка от проверените връзки (точки/km²). Без интерполация. Плътността зависи от честотата на запис и не е численост или риск. Активен и пасивен полет по авторските ACC класове (Carlson et al., 2021). Оценка на реене/планиране: съгласувана промяна на GPS EGM96 ≥ +0,25 / ≤ −0,25 m/s между съседни измервания до 6 min, скорост ≥4 m/s, при планиране промяна в курса ≤30°. Без авторски клас: AGL ≥30 m и при набиране завой ≥30°. Неустановените режими остават отделно; GPS сам не доказва махов полет. Цветовете са относителни към максимума в текущия филтър.");
 pointKdeSettings.append(modeL,pointBwL,pointOpL,pointKdeLegend,pointKdeScale,pointKdeInfo,pointKdeEvidence,pointKdeNote);
 const axisSelect=make("select");axisSelect.setAttribute("aria-label","Обща времева ос");
 for(const [v,label] of [["relative","От началото на всеки прелет"],["season","Обща сезонна дата (без година; UTC)"],["utc","Историческо време (UTC)"]])opt(axisSelect,v,label);
 const axisL=make("label","Обща времева ос");axisL.append(axisSelect);
 const playbackSpeed=make("select");playbackSpeed.setAttribute("aria-label","Режим на възпроизвеждане");
 for(const [v,label] of [["sync:180","Общ прелет — 3 мин"],["sync:60","Общ прелет — 1 мин"],["sync:600","Общ прелет — 10 мин"],["sync:1800","Общ прелет — 30 мин"],["gps:1","1× — реално GPS време"],["gps:5","GPS време ×5"],["gps:20","GPS време ×20"],["gps:120","GPS време ×120"]])opt(playbackSpeed,v,label);playbackSpeed.value="sync:180";
 const speedL=make("label","Възпроизвеждане");speedL.append(playbackSpeed);
 const seek=make("input");seek.type="range";seek.min="0";seek.max="10000";seek.step="1";seek.value="0";seek.setAttribute("aria-label","Общ момент от прелета");seek.style.width="100%";
 const clockLabel=make("small","Общо време: 0:00");const playPause=make("button","Пауза"),restart=make("button","Отначало");playPause.type=restart.type="button";
 const timeControls=make("div");timeControls.style.cssText="display:grid;grid-template-columns:1fr 1fr;gap:4px";timeControls.append(playPause,restart);
 const live=make("small");live.hidden=true;
 const zoom=make("button","Обхват на избраните GPS");zoom.type="button";const clear=make("button","Изчисти личния GPS слой");clear.type="button";
 const note=make("small","AGL = GPS EGM96 − DEM. Подвижната следа е до 50 km и постепенно затихва към последната измерена точка за до 4 s екранно време. При прекъсване или край без наземно наблюдение точката също избледнява; не се продължава извън границата. При вероятно кацане точката пулсира с номинален радиус 500 m, адаптиран към мащаба (символ, не точен буфер). Оценка: същият предавател, близко възобновяване до 500 m след 10 min–7 дни и наземно наблюдение (авторски неполетен клас или AGL 0–20 m и скорост до 2 m/s); при край или до 2 km от границата изискваме авторски клас или две наземни измервания през ≥10 min. Това не доказва непрекъснат престой. Натрупаната следа и натрупаната DEM проекция се включват независимо, по избор, със или без анимация; показват изминатия път до плъзгача на общото време. Спиралите са условен DEM-проверен модел, не измерено поведение.");
 const controls=make("div");controls.style.cssText="display:none;gap:6px";controls.append(visL,pointL,pointTypes,source,track,start,end,minAGL,maxAGL,kdeL,kdeSettings,pointKdeL,pointKdeSettings,linksL,animateL,cumL,cumCurtainL,axisL,speedL,clockLabel,seek,timeControls,columnL,live,footL,unknownL,reviewL,zoom,clear,note);
 body.append(remote,ll,status,controls);panel.append(body);host.append(panel);
 const currentTheme=()=>doc.documentElement.getAttribute("data-theme")==="light"?"light":"dark";
 const themeObserver=new root.MutationObserver(()=>{if(active()&&map.getSource(POINTS))sync();});
 themeObserver.observe(doc.documentElement,{attributes:true,attributeFilter:["data-theme"]});
 function active(){return !disposed&&route()&&!!auth()&&!!db&&visible.checked;}
 function remove(){
  popup?.remove();popup=null;
  removeKDE();removePointKDE();
  for(const id of [ID,KNOWN,UNKNOWN])if(map.getLayer(id))map.removeLayer(id);
  if(map.getSource(POINTS))map.removeSource(POINTS);
 }
 function removeKDE(){for(const {id,src} of kdeTiles){if(map.getLayer(id))map.removeLayer(id);if(map.getSource(src))map.removeSource(src);}kdeTiles=[];kdeCache=null;}
 function syncKDE(){
  kdeSettings.style.display=showKDE.checked?"grid":"none";
  if(!active()||!showKDE.checked){removeKDE();return;}
  const stamp=JSON.stringify([filterStamp,kdeBandwidth.value]);
  try{
   if(!kdeCache||kdeCache.stamp!==stamp){
    const grid=lineKDE(db.points,view.links,Number(kdeBandwidth.value));removeKDE();
    kdeCache=grid?{stamp,images:kdeImage(grid,doc),max:grid.max,total:grid.total,segments:grid.segments,cell:grid.cell}:{stamp,images:[]};
   }
   if(!kdeCache.images.length){kdeMax.textContent="0 km/km²";kdeInfo.textContent="Няма проверени връзки за избраните филтри.";return;}
   const {images,max,total,segments,cell}=kdeCache;
   kdeTiles=[];for(let i=0;i<images.length;i++){const image=images[i],id=i?KDE+"-"+i:KDE,src=i?KDE_SOURCE+"-"+i:KDE_SOURCE;kdeTiles.push({id,src});if(!map.getSource(src))map.addSource(src,{type:"image",...image});if(!map.getLayer(id))map.addLayer({id,type:"raster",source:src,paint:{"raster-opacity":Number(kdeOpacity.value)/100,"raster-fade-duration":0,"raster-resampling":"linear"}},map.getLayer(KNOWN)?KNOWN:undefined);}
   kdeMax.textContent=max.toLocaleString("bg-BG",{maximumSignificantDigits:3})+" km/km²";
   kdeInfo.textContent=segments.toLocaleString("bg-BG")+" връзки · "+total.toLocaleString("bg-BG",{maximumFractionDigits:0})+" km обща хоризонтална дължина на връзките · клетка "+(cell*1000)+" m";
  }catch(e){removeKDE();kdeInfo.textContent="KDE: "+e.message;kdeMax.textContent="";}
 }
 function removePointKDE(){for(const {id,src} of pointKdeTiles){if(map.getLayer(id))map.removeLayer(id);if(map.getSource(src))map.removeSource(src);}pointKdeTiles=[];pointKdeCache=null;}
 function syncPointKDE(){
  pointKdeSettings.style.display=showPointKDE.checked?"grid":"none";
  if(!active()||!showPointKDE.checked){removePointKDE();return;}
  const stamp=JSON.stringify([filterStamp,pointKdeBandwidth.value,pointKdeMode.value]);
  try{
   if(!pointKdeCache||pointKdeCache.stamp!==stamp){
    const sel=selectTrajectoryPoints(view.links,flightModes,pointKdeMode.value);
    const grid=pointKDE(db.points,sel.indices,Number(pointKdeBandwidth.value));removePointKDE();
    const evidence={author:0,"author+gps":0,gps:0,unresolved:0};for(const i of sel.indices)evidence[flightModes.get(i)?.evidence||"unresolved"]++;
    pointKdeCache={stamp,images:grid?kdeImage(grid,doc):[],max:grid?.max||0,total:sel.indices.length,cell:grid?.cell,counts:sel.counts,evidence};
   }
   const {images,max,total,cell,counts,evidence}=pointKdeCache;
   const eligible=FLIGHT_MODES.slice(1).reduce((n,[v])=>n+(counts.get(v)||0),0);
   for(const option of pointKdeMode.options){const label=FLIGHT_MODES.find(([v])=>v===option.value)?.[1];option.textContent=label+" ("+(option.value==="all"?eligible:counts.get(option.value)||0).toLocaleString("bg-BG")+")";}
   pointKdeMax.textContent=max.toLocaleString("bg-BG",{maximumSignificantDigits:3})+" точки/km²";
   pointKdeInfo.textContent=total?total.toLocaleString("bg-BG")+" уникални GPS точки · клетка "+(cell*1000)+" m":"Няма GPS точки по траекториите за избраните филтри и режим.";
   pointKdeEvidence.textContent=total?Object.entries({"Авторски":evidence.author,"Пасивен (ACC) + GPS оценка":evidence["author+gps"],"Само GPS оценка":evidence.gps,"Неустановени":evidence.unresolved}).filter(([,n])=>n>0).map(([label,n])=>label+": "+n.toLocaleString("bg-BG")).join(" · "):"";
   pointKdeTiles=[];for(let i=0;i<images.length;i++){const image=images[i],id=i?POINT_KDE+"-"+i:POINT_KDE,src=i?POINT_KDE_SOURCE+"-"+i:POINT_KDE_SOURCE;pointKdeTiles.push({id,src});if(!map.getSource(src))map.addSource(src,{type:"image",...image});if(!map.getLayer(id))map.addLayer({id,type:"raster",source:src,paint:{"raster-opacity":Number(pointKdeOpacity.value)/100,"raster-fade-duration":0,"raster-resampling":"linear"}},map.getLayer(KNOWN)?KNOWN:undefined);}
  }catch(e){removePointKDE();pointKdeInfo.textContent="KDE на точки: "+e.message;pointKdeMax.textContent=pointKdeEvidence.textContent="";}
 }
 function disposeGeometry(){live.hidden=true;for(const g of geometry)g.dispose();geometry=[];for(const o of [...pointObjects.values(),lineObject,trailObject,birdObject,curtainObject,columnObject,pulseObject,cumulativeObject,cumulativeCurtainObject])if(o){scene?.remove(o);o.material.dispose();}pointObjects.clear();pointObject=lineObject=trailObject=birdObject=curtainObject=columnObject=pulseObject=cumulativeObject=cumulativeCurtainObject=null;pulseCount=0;animationTracks=[];cumTimes=[];cumPieces=[];cumCurtainOffsets=null;cachedSegments.clear();}
 const layer={id:ID,type:"custom",renderingMode:"3d",
 onAdd(m,gl){if(!T||!ML)return;scene=new T.Scene();camera=new T.Camera();renderer=new T.WebGLRenderer({canvas:m.getCanvas(),context:gl,antialias:true});renderer.autoClear=false;rebuild3d();},
 render(gl,matrix){
  if(!active()||!renderer||root.wxMode!=="3d"||!originMatrix){lastFrame=null;return;}
  const mat=matrix?.defaultProjectionData?.mainMatrix||matrix;if(!mat||mat.length!==16)return;
  camera.projectionMatrix.fromArray(mat).multiply(originMatrix);
  const c=map.getCanvas(),dpr=c.clientWidth?c.width/c.clientWidth:1;
  for(const o of [lineObject,trailObject,birdObject,columnObject,pulseObject,cumulativeObject])if(o){const u=o.material.uniforms;if(u.uResolution)u.uResolution.value.set(c.width,c.height);if(u.uWidth)u.uWidth.value=(o===columnObject?4.5:1.75)*dpr;if(u.uSize)u.uSize.value=4*dpr;}
  const now=(root.performance?.now?.()||0)/1000,factor=commonFactor(clockMeta.total,playbackSpeed.value),endTime=factor>0?clockMeta.total/factor+(animate.checked?FADE_SECONDS:0):0,playing=(animate.checked||showCum.checked||showCumCurtain.checked)&&!paused&&animationTime<endTime&&animationTracks.length>0&&doc.visibilityState!=="hidden";
  if(playing){if(lastFrame!==null)animationTime+=Math.min(.2,Math.max(0,now-lastFrame));lastFrame=now;}else lastFrame=null;
  for(const [mode,o] of pointObjects)o.visible=showPoints.checked&&modeVisible(mode);if(lineObject)lineObject.visible=showLinks.checked;
  updatePlayback();renderer.resetState();renderer.render(scene,camera);
  if((playing&&animationTime<endTime)||(pulseCount>0&&doc.visibilityState!=="hidden"))map.triggerRepaint();
 },
 onRemove(){disposeGeometry();renderer?.dispose();scene=camera=renderer=originMatrix=null;lastFrame=null;}
 };
 let view={indices:[],links:[]};
 function terrainReady(terrain){try{return !!terrain&&map.getZoom?.()>=10&&!!map.isSourceLoaded?.(terrain.source);}catch(_){return false;}}
 function rebuild3d(){
  if(!scene||!db)return;disposeGeometry();
  const indices=view.indices.filter(i=>renderable(db.points[i]));if(!indices.length){originMatrix=null;playbackCount=thermalCount=0;clockMeta={start:0,total:0};return;}
  const terrain=map.getTerrain?.(),bounds=map.getBounds?.(),canSample=terrainReady(terrain)&&!!bounds;
  const first=db.points[indices[0]],base=ML.MercatorCoordinate.fromLngLat([first.lon,first.lat],0),cache=new Map(),xy=i=>{
   if(cache.has(i))return cache.get(i);const p=db.points[i];let ground=null;
   // Query only terrain already loaded for the current visible map, not GPS-derived network tiles.
   if(canSample&&bounds.contains([p.lon,p.lat])){try{const g=map.queryTerrainElevation([p.lon,p.lat]);if(Number.isFinite(g))ground=g;}catch(_){}}
   const v=ML.MercatorCoordinate.fromLngLat([p.lon,p.lat],renderAltitude(p,ground));const result=[v.x-base.x,v.y-base.y,v.z];cache.set(i,result);return result;
  };
  originMatrix=new T.Matrix4().makeTranslation(base.x,base.y,0);
  const buckets=new Map();
  for(const i of indices){const mode=pointMode(i);if(!buckets.has(mode))buckets.set(mode,{pos:[],col:[]});const {pos,col}=buckets.get(mode);pos.push(...xy(i));const c=new T.Color(themeColor(db.points[i].source,currentTheme()));col.push(c.r,c.g,c.b);}
  for(const [mode,{pos,col}] of buckets){const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(pos,3));g.setAttribute("color",new T.Float32BufferAttribute(col,3));geometry.push(g);
   const o=new T.Points(g,new T.PointsMaterial({vertexColors:true,size:4,sizeAttenuation:false}));o.frustumCulled=false;o.visible=showPoints.checked&&modeVisible(mode);o.userData.veBirdGpsPointMode=mode;pointObjects.set(mode,o);scene.add(o);}

  if(view.links.length){
   lineObject=makeRibbon(view.links.length,false);
   for(let k=0;k<view.links.length;k++){const [i,j]=view.links[k],c=new T.Color(themeColor(db.points[i].source,currentTheme()));writeRibbon(lineObject,k,xy(i),xy(j),c,.58,.58);}
   flushRibbon(lineObject,view.links.length,false);lineObject.visible=showLinks.checked;
   const playback=makePlayback(db.points,view.links,db.models,knownStops);playbackCount=playback.count;thermalCount=playback.thermal;clockMeta=playback.axes[axisSelect.value];
   const project=(p,ground)=>{
    let display=ground;if(canSample&&bounds.contains([p[0],p[1]])){try{const d=map.queryTerrainElevation([p[0],p[1]]);if(Number.isFinite(d))display=d;}catch(_){}}
    const top=ML.MercatorCoordinate.fromLngLat([p[0],p[1]],display+Math.max(0,p[2]-ground)),bottom=ML.MercatorCoordinate.fromLngLat([p[0],p[1]],display);
    return {top:[top.x-base.x,top.y-base.y,top.z],ground:[bottom.x-base.x,bottom.y-base.y,bottom.z],agl:Math.max(0,p[2]-ground)};
   };
   animationTracks=playback.tracks.map(tr=>({...tr,project,color:new T.Color(themeColor(tr.source,currentTheme()))}));
   if(playbackCount){
    trailObject=makeRibbon(playback.maxPieces,true);birdObject=makeDots(animationTracks.length);curtainObject=makeCurtain(playback.maxPieces);
    columnObject=makeRibbon(animationTracks.length,true);columnObject.userData.veBirdGpsTrail=false;columnObject.userData.veBirdGpsColumn=true;columnObject.renderOrder=4;
    pulseObject=makeRibbon(animationTracks.length*PULSE_STEPS,true);pulseObject.userData.veBirdGpsTrail=false;pulseObject.userData.veBirdGpsStopPulse=true;pulseObject.material.depthTest=false;pulseObject.renderOrder=5;
    // Optional historical view, independently switchable during or without animation.
    // 8 vertices per turn in cumulative history are sufficient for a readable faint overview;
    // current trails keep the detailed model. Each piece enters at its own common-clock time.
    const all=[];
    for(const tr of animationTracks){
     const offset=trackOffset(tr,axisSelect.value,clockMeta);
     for(const seg of tr.segments){
      const arc=pathArc(seg),n=arc.length-1,parts=seg.model[3]?Math.min(n,Math.max(1,8*Math.abs(seg.model[3]))):Math.min(n,Math.max(1,Math.ceil(seg.d/5000)));
      let prev=0;for(let k=1;k<=parts;k++){const next=Math.round(k*n/parts),end=seg.start+seg.duration*inverseProgress(seg,arc[next])+offset;all.push({seg,tr,prev,next,end});prev=next;}
     }
    }
    all.sort((a,b)=>a.end-b.end);cumPieces=all;cumulativeObject=makeRibbon(all.length,false);cumulativeObject.userData.veBirdGpsLineQuads=false;cumulativeObject.userData.veBirdGpsCumulative=true;cumulativeObject.renderOrder=0;
    for(let k=0;k<all.length;k++){const {seg,tr,prev,next,end}=all[k],n=seg.model[6].length-1,projectNode=q=>tr.project(modelGeo(seg,q/n),seg.model[6][q]/10).top;cumTimes.push(end);writeRibbon(cumulativeObject,k,projectNode(prev),projectNode(next),tr.color,.34,.34);}
    flushRibbon(cumulativeObject,0,false);updatePlayback();
   }
  }else {playbackCount=thermalCount=0;clockMeta={start:0,total:0};}
 }
 // Screen-space ribbons are clipped segment-by-segment at the camera's near plane.
 // A partially visible chord must not vanish just because the other endpoint is behind the camera.
 const corners=[[0,-1],[0,1],[1,1],[0,-1],[1,1],[1,-1]];
 function makeRibbon(capacity,dynamic){
  const g=new T.InstancedBufferGeometry(),attrs={};
  g.setAttribute("position",new T.BufferAttribute(new Float32Array(18),3));
  g.setAttribute("aAlong",new T.BufferAttribute(new Float32Array(corners.map(c=>c[0])),1));
  g.setAttribute("aSide",new T.BufferAttribute(new Float32Array(corners.map(c=>c[1])),1));
  for(const [name,size] of Object.entries({aStart:3,aEnd:3,aColor:3,aAlpha:2})){
   const a=new T.InstancedBufferAttribute(new Float32Array(capacity*size),size);if(dynamic)a.setUsage(T.DynamicDrawUsage);g.setAttribute(name,a);attrs[name]=a;
  }
  const mat=new T.ShaderMaterial({transparent:true,depthTest:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
   uniforms:{uResolution:{value:new T.Vector2(1,1)},uWidth:{value:1.75}},
   vertexShader:`
    attribute vec3 aStart;attribute vec3 aEnd;attribute float aAlong;attribute float aSide;attribute vec3 aColor;attribute vec2 aAlpha;
    uniform vec2 uResolution;uniform float uWidth;
    varying vec3 vColor;varying float vAlpha;varying float vSide;
    bool clipPlane(inout vec4 a,inout vec4 b,inout float ta,inout float tb,float da,float db){
     if(da<0.0&&db<0.0)return false;
     if(da<0.0){float t=da/(da-db);a=mix(a,b,t);ta=mix(ta,tb,t);}
     else if(db<0.0){float t=da/(da-db);b=mix(a,b,t);tb=mix(ta,tb,t);}
     return true;
    }
    void main(){
     vColor=aColor;vSide=aSide;vAlpha=0.0;
     vec4 pa=projectionMatrix*modelViewMatrix*vec4(aStart,1.0);
     vec4 pb=projectionMatrix*modelViewMatrix*vec4(aEnd,1.0);
     float ta=0.0,tb=1.0;
     if(!clipPlane(pa,pb,ta,tb,pa.w-0.0000001,pb.w-0.0000001)){gl_Position=vec4(2.0,2.0,2.0,1.0);return;}
     if(!clipPlane(pa,pb,ta,tb,pa.z+pa.w,pb.z+pb.w)){gl_Position=vec4(2.0,2.0,2.0,1.0);return;}
     vec2 delta=(pb.xy/pb.w-pa.xy/pa.w)*uResolution;
     float l=length(delta);vec2 n=l>0.0001?vec2(-delta.y,delta.x)/l:vec2(0.0,1.0);
     vec4 p=mix(pa,pb,aAlong);p.xy+=n*aSide*uWidth/max(uResolution,vec2(1.0))*p.w;
     vAlpha=mix(aAlpha.x,aAlpha.y,mix(ta,tb,aAlong));gl_Position=p;
    }`,
   fragmentShader:`
    varying vec3 vColor;varying float vAlpha;varying float vSide;
    void main(){float edge=1.0-smoothstep(0.68,1.0,abs(vSide));gl_FragColor=vec4(vColor,vAlpha*edge);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }`
  });
  const mesh=new T.Mesh(g,mat);mesh.frustumCulled=false;mesh.renderOrder=dynamic?3:1;
  mesh.userData.veBirdGpsLineQuads=!dynamic;mesh.userData.veBirdGpsTrail=dynamic;mesh.userData.segmentCount=0;
  g.setDrawRange(0,6);g.instanceCount=0;geometry.push(g);scene.add(mesh);return mesh;
 }
 function writeRibbon(mesh,k,pa,pb,c,a0,a1){
  const attrs=mesh.geometry.attributes;attrs.aStart.array.set(pa,k*3);attrs.aEnd.array.set(pb,k*3);attrs.aColor.setXYZ(k,c.r,c.g,c.b);attrs.aAlpha.setXY(k,a0,a1);
 }
 function flushRibbon(mesh,count,dynamic){
  mesh.geometry.instanceCount=count;mesh.userData.segmentCount=count;
  if(dynamic&&count){for(const name of ["aStart","aEnd","aColor","aAlpha"]){const a=mesh.geometry.attributes[name];a.clearUpdateRanges?.();a.addUpdateRange?.(0,count*a.itemSize);a.needsUpdate=true;}}
 }
 // Small circular head, not an animal icon; constant screen size at any zoom.
 function makeDots(capacity){
  const g=new T.BufferGeometry(),p=new T.BufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage),c=new T.BufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
  g.setAttribute("position",p);g.setAttribute("aColor",c);g.setAttribute("aOpacity",new T.BufferAttribute(new Float32Array(capacity),1).setUsage(T.DynamicDrawUsage));g.setDrawRange(0,0);
  const mat=new T.ShaderMaterial({transparent:true,depthTest:true,depthWrite:false,uniforms:{uSize:{value:4},uOutline:{value:new T.Color(currentTheme()==="light"?0xffffff:0x102025)}},
   vertexShader:`attribute vec3 aColor;attribute float aOpacity;uniform float uSize;varying vec3 vColor;varying float vOpacity;void main(){vColor=aColor;vOpacity=aOpacity;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);gl_PointSize=uSize;}`,
   fragmentShader:`varying vec3 vColor;varying float vOpacity;uniform vec3 uOutline;void main(){float r=length(gl_PointCoord-vec2(.5));if(r>.5)discard;vec3 c=mix(vColor,uOutline,smoothstep(.32,.43,r));gl_FragColor=vec4(c,vOpacity*(1.0-smoothstep(.44,.5,r)));
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
   }`});
  const mesh=new T.Points(g,mat);mesh.frustumCulled=false;mesh.renderOrder=5;mesh.userData.veBirdGpsHeads=true;mesh.userData.birdCount=0;geometry.push(g);scene.add(mesh);return mesh;
 }
 function writeDot(mesh,k,p,c,opacity){const a=mesh.geometry.attributes;a.position.array.set(p,k*3);a.aColor.setXYZ(k,c.r,c.g,c.b);a.aOpacity.setX(k,opacity);}
 function flushDots(mesh,count){mesh.geometry.setDrawRange(0,count);mesh.userData.birdCount=count;if(count)for(const a of Object.values(mesh.geometry.attributes)){a.clearUpdateRanges?.();a.addUpdateRange?.(0,count*a.itemSize);a.needsUpdate=true;}}
 // A translucent ruled vertical surface from each simulated trace section to DEM.
 function makeCurtain(capacity,dynamic=true){
  const g=new T.InstancedBufferGeometry();
  g.setAttribute("position",new T.BufferAttribute(new Float32Array(18),3));
  g.setAttribute("aAlong",new T.BufferAttribute(new Float32Array([0,0,1,0,1,1]),1));
  g.setAttribute("aAbove",new T.BufferAttribute(new Float32Array([1,0,0,1,0,1]),1));
  for(const [name,size] of Object.entries({aTopA:3,aTopB:3,aGroundA:3,aGroundB:3,aColor:3,aAlpha:2})){const a=new T.InstancedBufferAttribute(new Float32Array(capacity*size),size);if(dynamic)a.setUsage(T.DynamicDrawUsage);g.setAttribute(name,a);}
  g.setDrawRange(0,6);g.instanceCount=0;
  const mat=new T.ShaderMaterial({transparent:true,depthTest:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
   vertexShader:`attribute vec3 aTopA;attribute vec3 aTopB;attribute vec3 aGroundA;attribute vec3 aGroundB;attribute vec3 aColor;attribute vec2 aAlpha;attribute float aAlong;attribute float aAbove;varying vec3 vColor;varying float vAlpha;void main(){vColor=aColor;vAlpha=mix(aAlpha.x,aAlpha.y,aAlong)*mix(.10,.22,aAbove);vec3 p=mix(mix(aGroundA,aGroundB,aAlong),mix(aTopA,aTopB,aAlong),aAbove);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0);}`,
   fragmentShader:`varying vec3 vColor;varying float vAlpha;void main(){gl_FragColor=vec4(vColor,vAlpha);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
   }`});
  const mesh=new T.Mesh(g,mat);mesh.frustumCulled=false;mesh.renderOrder=2;mesh.userData.veBirdGpsCurtain=true;mesh.userData.segmentCount=0;geometry.push(g);scene.add(mesh);return mesh;
 }
 function writeCurtain(mesh,k,a,b,c,a0,a1){
  const q=mesh.geometry.attributes;q.aTopA.array.set(a.top,k*3);q.aTopB.array.set(b.top,k*3);q.aGroundA.array.set(a.ground,k*3);q.aGroundB.array.set(b.ground,k*3);q.aColor.setXYZ(k,c.r,c.g,c.b);q.aAlpha.setXY(k,a0,a1);
 }
 function flushCurtain(mesh,count,dynamic=true){mesh.geometry.instanceCount=count;mesh.userData.segmentCount=count;if(dynamic&&count)for(const name of ["aTopA","aTopB","aGroundA","aGroundB","aColor","aAlpha"]){const a=mesh.geometry.attributes[name];a.clearUpdateRanges?.();a.addUpdateRange?.(0,count*a.itemSize);a.needsUpdate=true;}}
 // Allocate the optional accumulated curtain only while requested. Static instance
 // attributes stay on the GPU; the same completed-piece clock advances both layers.
 function dropCumCurtain(){
  if(!cumulativeCurtainObject)return;const o=cumulativeCurtainObject;scene?.remove(o);o.material.dispose();o.geometry.dispose();geometry=geometry.filter(g=>g!==o.geometry);cumulativeCurtainObject=null;cumCurtainOffsets=null;
 }
 function buildCumCurtain(){
  if(!scene||!cumPieces.length||cumulativeCurtainObject)return;
  const offsets=new Uint32Array(cumPieces.length+1),strides=new Uint8Array(cumPieces.length),bounds=map.getBounds(),detailed=map.getZoom()>=12;
  for(let k=0;k<cumPieces.length;k++){const {seg,prev,next}=cumPieces[k],near=detailed&&(bounds.contains([seg.a.lon,seg.a.lat])||bounds.contains([seg.b.lon,seg.b.lat]));const stride=near?1:seg.model[3]?3:6;strides[k]=stride;offsets[k+1]=offsets[k]+Math.ceil((next-prev)/stride);}
  const mesh=makeCurtain(offsets[offsets.length-1],false);mesh.userData.veBirdGpsCurtain=false;mesh.userData.veBirdGpsCumulativeCurtain=true;mesh.renderOrder=-1;
  for(let k=0;k<cumPieces.length;k++){const {seg,tr,prev,next}=cumPieces[k],n=seg.model[6].length-1,step=strides[k],node=q=>tr.project(modelGeo(seg,q/n),seg.model[6][q]/10);let a=node(prev),i=offsets[k];
   for(let q=prev;q<next;q+=step){const b=node(Math.min(next,q+step));writeCurtain(mesh,i++,a,b,tr.color,.42,.42);a=b;}
  }
  cumulativeCurtainObject=mesh;cumCurtainOffsets=offsets;flushCurtain(mesh,0,false);
 }
 const lerp=(a,b,u)=>[a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u,a[2]+(b[2]-a[2])*u];
 function nodeAt(tr,seg,k){
  if(!seg.renderNodes)seg.renderNodes=new Map();
  if(seg.renderNodes.has(k))return seg.renderNodes.get(k);
  const n=seg.model[6].length-1,p=modelGeo(seg,k/n),ground=seg.model[6][k]/10,coord=tr.project(p,ground);
  seg.renderNodes.set(k,coord);return coord;
 }
 function arcAt(tr,seg,u){
  const arc=pathArc(seg),n=arc.length-1;if(u<=0)return nodeAt(tr,seg,0);if(u>=1)return nodeAt(tr,seg,n);
  let lo=0,hi=n;while(lo+1<hi){const mid=(lo+hi)>>1;if(arc[mid]<=u)lo=mid;else hi=mid;}
  const a=nodeAt(tr,seg,lo),b=nodeAt(tr,seg,hi),f=arc[hi]>arc[lo]?(u-arc[lo])/(arc[hi]-arc[lo]):0;
  return {top:lerp(a.top,b.top,f),ground:lerp(a.ground,b.ground,f),agl:a.agl+(b.agl-a.agl)*f};
 }
 function writePulse(k,point,anchor,color,phase){
  // In Mercator world units: ring lies in a horizontal plane at the last
  // measured head. The nominal 500 m radius is adjusted to the current zoom.
  const scale=ML.MercatorCoordinate.fromLngLat([anchor.lon,anchor.lat],0).meterInMercatorCoordinateUnits(),radius=pulseRadiusMeters(anchor.lat,map.getZoom())*(.18+.82*phase)*scale;
  const alpha=.9-.7*phase,p=point.top;
  const at=i=>{const theta=2*Math.PI*i/PULSE_STEPS;return [p[0]+radius*Math.cos(theta),p[1]+radius*Math.sin(theta),p[2]];};
  for(let i=0;i<PULSE_STEPS;i++)writeRibbon(pulseObject,k++,at(i),at(i+1),color,alpha,alpha);
  return k;
 }
 function updatePlayback(){
  const factor=commonFactor(clockMeta.total,playbackSpeed.value),displayClock=animationTime*factor;clock=commonClock(clockMeta.total,animationTime,playbackSpeed.value);
  seek.value=String(clockMeta.total?Math.round(10000*clock/clockMeta.total):0);
  const hh=Math.floor(clock/3600),mm=Math.floor(clock/60)%60,ss=Math.floor(clock)%60;
  const formatted=axisSelect.value==="relative"?hh+" h "+String(mm).padStart(2,"0")+" m "+String(ss).padStart(2,"0")+" s":new Date((clockMeta.start+clock)*1000).toISOString().slice(axisSelect.value==="season"?5:0,16).replace("T"," ")+" UTC";
  const label="Общо време: "+formatted;if(clockLabel.textContent!==label)clockLabel.textContent=label;
  playPause.textContent=clock>=clockMeta.total?"Повтори":paused?"Продължи":"Пауза";
  if(cumulativeObject){let lo=0,hi=cumTimes.length;while(lo<hi){const mid=(lo+hi)>>1;if(cumTimes[mid]<=clock)lo=mid+1;else hi=mid;}flushRibbon(cumulativeObject,lo,false);cumulativeObject.visible=showCum.checked;
   if(showCumCurtain.checked){buildCumCurtain();if(cumulativeCurtainObject){flushCurtain(cumulativeCurtainObject,cumCurtainOffsets[lo],false);cumulativeCurtainObject.visible=true;}}
   else dropCumCurtain();
  }
  pulseCount=0;
  if(!trailObject||!birdObject||!curtainObject||!columnObject||!pulseObject){live.hidden=true;return;}
  trailObject.visible=animate.checked;birdObject.visible=animate.checked&&showPoints.checked;curtainObject.visible=animate.checked&&showColumn.checked;columnObject.visible=animate.checked&&showColumn.checked&&showPoints.checked;pulseObject.visible=animate.checked&&showPoints.checked;if(!animate.checked){live.hidden=true;return;}
  let liveText="";let tails=0,heads=0,curtains=0,columns=0,pulses=0;const phase=((root.performance?.now?.()||0)%1800)/1800;const nowCached=new Set();const zoomNow=map.getZoom(),bounds=map.getBounds();
  for(const tr of animationTracks){
   const elapsed=trackElapsed(tr,displayClock,axisSelect.value,clockMeta),state=playbackState(tr,elapsed,factor),c=tr.color;
   for(const t of state.trail){
    const s=t.seg,arc=pathArc(s),n=arc.length-1;nowCached.add(s);
    // At national scales decimate dense ground samples, never drop entire trajectories.
    // Near the active map view retain every DEM sample and every spiral vertex.
    const detailed=zoomNow>=12&&(bounds.contains([s.a.lon,s.a.lat])||bounds.contains([s.b.lon,s.b.lat]));
    const stride=detailed?1:(s.model[3]?3:6),parts=[t.u0];
    let l=0,h=n;while(l<h){const mid=(l+h)>>1;if(arc[mid]<=t.u0)l=mid+1;else h=mid;}
    for(let k=l;k<n&&arc[k]<t.u1;k+=stride)parts.push(arc[k]);parts.push(t.u1);
    let a=arcAt(tr,s,parts[0]),alpha=trailAlpha(state.distance,s.from+parts[0]*s.d,state.fade);
    for(let k=1;k<parts.length;k++){const u=parts[k],b=arcAt(tr,s,u),al=trailAlpha(state.distance,s.from+u*s.d,state.fade);
     if(s.model[3]||detailed)writeRibbon(trailObject,tails++,a.top,b.top,c,alpha,al);
     if(showColumn.checked)writeCurtain(curtainObject,curtains++,a,b,c,alpha,al);
     a=b;alpha=al;
    }
    if(!s.model[3]&&!detailed){const p=arcAt(tr,s,t.u0),q=arcAt(tr,s,t.u1);writeRibbon(trailObject,tails++,p.top,q.top,c,t.a0,t.a1);}
   }
   if(state.head&&showPoints.checked){const {seg,u,anchor,opacity}=state.head,p=anchor?tr.project([anchor.lon,anchor.lat,anchor.h_egm96_m],anchor.dem_m):arcAt(tr,seg,u);nowCached.add(seg);if(animationTracks.length===1){const t=Math.min(elapsed,tr.duration),phase=Math.min(1,Math.max(0,(t-seg.start)/seg.duration)),v=seg.v0+(seg.v1-seg.v0)*phase;liveText=state.stop?"Вероятно кацане · последна наземна позиция":state.ending?(nearClipBorder(seg.b)?"Край на данните до границата":"Край на наличните данни")+" · затихване":"Модел: "+(["пряк / активен","термично реене","планиране"][seg.model[2]])+" · AGL "+Math.round(p.agl)+" m · интерп. GPS скорост "+v.toFixed(1)+" m/s";}writeDot(birdObject,heads++,p.top,c,state.stop?.55+.45*Math.sin(Math.PI*phase):opacity);if(state.stop)pulses=writePulse(pulses,p,anchor,c,phase);if(showColumn.checked&&!state.head.paused)writeRibbon(columnObject,columns++,p.ground,p.top,c,.10,.55);}
  }
  live.hidden=!liveText;if(liveText&&live.textContent!==liveText)live.textContent=liveText;
  for(const s of cachedSegments)if(!nowCached.has(s))s.renderNodes=null;cachedSegments=nowCached;
  flushRibbon(trailObject,tails,true);flushCurtain(curtainObject,curtains);flushRibbon(columnObject,columns,true);flushDots(birdObject,heads);flushRibbon(pulseObject,pulses,true);pulseCount=pulses;
 }

 function sync(){
  if(!active()){remove();return;}
  const fstamp=JSON.stringify([source.value,track.value,start.value,end.value,minAGL.value,maxAGL.value,review.checked]);if(fstamp!==filterStamp){filterStamp=fstamp;animationTime=0;lastFrame=null;paused=false;}
  view=filtered(db,{source:source.value,track:track.value,start:start.value,end:end.value,includeReview:review.checked,minAGL:minAGL.value,maxAGL:maxAGL.value});terrainStamp="";
  const data=fc(view.indices.map(i=>{const p=db.points[i];return {type:"Feature",id:i,geometry:{type:"Point",coordinates:[p.lon,p.lat]},properties:{idx:i,hasZ:renderable(p),mode:pointMode(i),color:"#"+themeColor(p.source,currentTheme()).toString(16).padStart(6,"0")}};}));
  if(!map.getSource(POINTS))map.addSource(POINTS,{type:"geojson",data});else map.getSource(POINTS).setData(data);
  if(!map.getLayer(KNOWN))map.addLayer({id:KNOWN,type:"circle",source:POINTS,filter:["==",["get","hasZ"],true],paint:{"circle-color":["get","color"],"circle-radius":3,"circle-opacity":0.65}});
  if(!map.getLayer(UNKNOWN))map.addLayer({id:UNKNOWN,type:"circle",source:POINTS,filter:["==",["get","hasZ"],false],paint:{"circle-color":"#a8a8a8","circle-radius":3,"circle-stroke-width":1,"circle-stroke-color":"#333333","circle-opacity":0.8}});
  if(T&&ML&&!map.getLayer(ID))map.addLayer(layer);
  syncKDE();syncPointKDE();viewVisibility();rebuild3d();map.triggerRepaint();
  const zCount=view.indices.reduce((sum,i)=>sum+(renderable(db.points[i])?1:0),0),aCount=view.indices.reduce((sum,i)=>sum+(Number.isFinite(db.points[i].agl_m)?1:0),0);status.textContent=view.indices.length.toLocaleString("bg-BG")+" GPS точки · "+aCount.toLocaleString("bg-BG")+" с AGL · "+zCount.toLocaleString("bg-BG")+" в 3D · "+view.links.length.toLocaleString("bg-BG")+" връзки · "+playbackCount.toLocaleString("bg-BG")+" в симулацията · "+thermalCount.toLocaleString("bg-BG")+" моделни спирали · "+animationTracks.length.toLocaleString("bg-BG")+" прелета." ;
 }
 function viewVisibility(){if(!active()){if(db)remove();return;}const set=(id,value)=>{if(map.getLayer(id)&&map.getLayoutProperty(id,"visibility")!==value)map.setLayoutProperty(id,"visibility",value);};for(const [mode,o] of pointObjects)o.visible=showPoints.checked&&modeVisible(mode);const modes=[...pointTypeChecks].filter(([,c])=>c.checked).map(([m])=>m);for(const [id,z] of [[KNOWN,true],[UNKNOWN,false]])if(map.getLayer(id)){const filter=["all",["==",["get","hasZ"],z],["in",["get","mode"],["literal",modes]]];if(JSON.stringify(map.getFilter(id))!==JSON.stringify(filter))map.setFilter(id,filter);}set(KNOWN,showPoints.checked&&(root.wxMode!=="3d"||footprints.checked||!T)?"visible":"none");set(UNKNOWN,showPoints.checked&&unknown.checked?"visible":"none");footprints.disabled=unknown.disabled=!showPoints.checked;}
 function onIdle(){
  viewVisibility();if(!active()||!scene||root.wxMode!=="3d")return;
  const t=map.getTerrain?.(),b=map.getBounds?.(),z=map.getZoom?.(),ready=terrainReady(t);
  const stamp=ready?JSON.stringify([t.source,t.exaggeration,z,b?.getWest(),b?.getSouth(),b?.getEast(),b?.getNorth()]):"offline";
  if(stamp!==terrainStamp){terrainStamp=stamp;rebuild3d();map.triggerRepaint();}
 }
 function onTerrainData(e){if(e.sourceId===map.getTerrain?.()?.source&&!map.isMoving?.()&&terrainReady(map.getTerrain?.()))onIdle();}
 function click(e){if(!active()||root.wxRulerOn||root.wxAreaMode||e.originalEvent?.shiftKey||e.defaultPrevented)return;const layers=[KNOWN,UNKNOWN].filter(id=>map.getLayer(id)&&map.getLayoutProperty(id,"visibility")!=="none");if(!layers.length)return;
 const f=map.queryRenderedFeatures(e.point,{layers})[0];if(!f)return;const p=db.points[Number(f.properties.idx)];if(!p)return;
 const box=make("div");for(const [k,v] of [["Бял щъркел",p.track_id],["UTC",p.timestamp_utc],["Източник",p.source_keys.join(", ")],["GPS елипсоид (m)",p.h_ellipsoid_m],["Надморска височина EGM96 (m)",p.h_egm96_m],["Релеф DEM (m)",p.dem_m],["Височина над терена AGL (m)",p.agl_m],["Контрол на височината",p.vertical_qc],["Скорост m/s",p.ground_speed_mps],["Поведение (код)",p.behaviour_code],["Полетен режим (KDE)",FLIGHT_MODES.find(([v])=>v===flightModes.get(Number(f.properties.idx))?.mode)?.[1]]]){box.append(make("div",k+": "+(v??"неуточнено")));}popup?.remove();popup=new ML.Popup({maxWidth:"300px"}).setLngLat([p.lon,p.lat]).setDOMContent(box).addTo(map);}
 async function load(read){if(!route()||!auth()||disposed||loading)return;loading=true;const g=++generation;remote.disabled=local.disabled=true;status.textContent="Проверка и зареждане на личния архив…";try{
  const result=await loadFiles(read);if(disposed||g!==generation||!route()||!auth())return;remove();db=result;flightModes=classifyFlight(db.points,db.links);knownStops=detectStops(db.points,db.links,db.models);animationTime=0;lastFrame=null;clock=0;paused=false;filterStamp="";source.replaceChildren();track.replaceChildren();opt(source,"","Всички източници");for(const [k,a] of Object.entries(db.manifest.summary.sources))opt(source,k,a[0]);opt(track,"","Всички серии");for(const id of [...new Set(db.points.map(p=>p.track_id))].sort())opt(track,id,id);start.value=end.value=minAGL.value=maxAGL.value="";controls.style.display="grid";if(!registered){map.on("style.load",sync);map.on("moveend",onIdle);map.on("sourcedata",onTerrainData);map.on("idle",onIdle);map.on("click",click);registered=true;}sync();
 }catch(e){if(!disposed&&g===generation){status.textContent="GPS: "+e.message;if(e.status===401)onExpired?.();}}finally{loading=false;if(!disposed){remote.disabled=local.disabled=false;}}}
 remote.onclick=()=>load(remoteRead(auth,abort.signal));
 local.onchange=()=>{const files=new Map([...local.files].map(f=>[f.name,f]));load(async name=>{const f=files.get(name);if(!f)throw Error("Липсва "+name);return new Uint8Array(await f.arrayBuffer());});};
 for(const c of [visible,source,track,start,end,minAGL,maxAGL,footprints,unknown,review])c.onchange=sync;
 showKDE.onchange=kdeBandwidth.onchange=()=>{syncKDE();map.triggerRepaint();};
 kdeOpacity.oninput=()=>{if(active())for(const {id} of kdeTiles)if(map.getLayer(id))map.setPaintProperty(id,"raster-opacity",Number(kdeOpacity.value)/100);};
 showPointKDE.onchange=pointKdeBandwidth.onchange=pointKdeMode.onchange=()=>{syncPointKDE();map.triggerRepaint();};
 pointKdeOpacity.oninput=()=>{if(active())for(const {id} of pointKdeTiles)if(map.getLayer(id))map.setPaintProperty(id,"raster-opacity",Number(pointKdeOpacity.value)/100);};
 for(const c of pointTypeChecks.values())c.onchange=()=>{viewVisibility();map.triggerRepaint();};
 showLinks.onchange=()=>{if(lineObject)lineObject.visible=showLinks.checked;map.triggerRepaint();};
 animate.onchange=()=>{lastFrame=null;updatePlayback();map.triggerRepaint();};
 showPoints.onchange=()=>{if(!showPoints.checked){popup?.remove();popup=null;}viewVisibility();updatePlayback();map.triggerRepaint();};
 playbackSpeed.onchange=()=>{const f=commonFactor(clockMeta.total,playbackSpeed.value);animationTime=f>0?clock/f:0;lastFrame=null;map.triggerRepaint();};
 axisSelect.onchange=()=>{animationTime=0;clock=0;lastFrame=null;paused=false;rebuild3d();map.triggerRepaint();};
 showCum.onchange=showCumCurtain.onchange=()=>{updatePlayback();map.triggerRepaint();};
 seek.oninput=()=>{const f=commonFactor(clockMeta.total,playbackSpeed.value);animationTime=f>0?Number(seek.value)/10000*clockMeta.total/f:0;lastFrame=null;updatePlayback();map.triggerRepaint();};
 playPause.onclick=()=>{if(clock>=clockMeta.total){animationTime=0;clock=0;paused=false;}else paused=!paused;lastFrame=null;updatePlayback();map.triggerRepaint();};
 restart.onclick=()=>{animationTime=0;clock=0;paused=false;lastFrame=null;updatePlayback();map.triggerRepaint();};
 showColumn.onchange=()=>{updatePlayback();map.triggerRepaint();};
 zoom.onclick=()=>{if(!active()||!view.indices.length)return;const b=new ML.LngLatBounds();for(const i of view.indices){const p=db.points[i];b.extend([p.lon,p.lat]);}map.fitBounds(b,{padding:50,maxZoom:14});};
 clear.onclick=()=>{generation++;db=null;flightModes.clear();knownStops.clear();view={indices:[],links:[]};remove();controls.style.display="none";local.value="";status.textContent="Личният GPS слой е изчистен от паметта.";};
 return {ownsClick(point){if(!active())return false;const ids=[KNOWN,UNKNOWN].filter(id=>map.getLayer(id)&&map.getLayoutProperty(id,"visibility")!=="none");try{return ids.length>0&&map.queryRenderedFeatures(point,{layers:ids}).length>0;}catch(_){return false;}},reset(){visible.checked=false;sync();},dispose(){disposed=true;generation++;themeObserver.disconnect();abort.abort();remove();if(registered){map.off?.("style.load",sync);map.off?.("moveend",onIdle);map.off?.("sourcedata",onTerrainData);map.off?.("idle",onIdle);map.off?.("click",click);registered=false;}db=null;flightModes.clear();knownStops.clear();view={indices:[],links:[]};local.value="";panel.remove();}};
}
if(typeof module==="object"&&module.exports){module.exports={validateManifest,decode,loadFiles,filtered,renderable,renderAltitude,themeColor,makePlayback,detectStops,groundObservation,nearClipBorder,pulseRadiusMeters,progressAt,playbackState,horizontalDistance,modelGeo,pathArc,trackElapsed,commonFactor,commonClock,trackOffset,inverseProgress,lineKDE,pointKDE,authorFlight,classifyFlight,selectTrajectoryPoints,kdeRGBA,kdeImage,remoteRead,route};return;}
root.veMountPrivateBirdGPS=mount;
})(typeof window==="object"?window:globalThis);

/* Via Eolica — publicly visible, owner-edited wind-development parcel layer.
 * Original verified geometry only. The private source is edited by its owner;
 * public visitors read an independently synchronized mirror. Credentials stay in page memory. */
(function(root){
"use strict";
const REPO="ladenspark-beep/Via-Eolica",PUBLIC_REPO="Via-Eolica/via-eolica.github.io",BRANCH="wind-parcels-data",FILE="wind-development-parcels.geojson";
const OWNER="ladenspark-beep",API="https://api.github.com",SOURCE="ve-wind-parcels",FILL=SOURCE+"-fill",LINE=SOURCE+"-line",MAX_BYTES=30*1024*1024,SELECTION=SOURCE+"-selection",SELECT_FILL=SELECTION+"-fill",SELECT_LINE=SELECTION+"-line",MAX_BOX=5000,PUBLIC_REFRESH_MS=90000;
const TITLE="Имоти за вятърна енергия";
const CATEGORIES=Object.freeze({
 turbine:Object.freeze({bg:"Устроен за ветрогенератор",en:"Designated for a wind turbine",color:"#e93c93"}),
 substation:Object.freeze({bg:"Устроен за подстанция",en:"Designated for a substation",color:"#f59e0b"}),
 prepared:Object.freeze({bg:"Подготвен за устройване за ВГ",en:"Prepared for wind turbine designation",color:"#12b9da"}),
 pv:Object.freeze({bg:"За ФЕЦ",en:"For a solar PV plant",color:"#84cc16"}),
 review:Object.freeze({bg:"За проверка",en:"To be reviewed",color:"#8b5cf6"})
});
const ALLOWED=["cadnum","oldident","ekatte","AREA","PERIM","purpcode","purptype","usecode","usetype","propcode","proptype","cattype","scope_ekatte","province","municipality","land","parcel","place","quarter","cadimm","validate"];
const blank=()=>({type:"FeatureCollection",features:[]});
const hasCategory=k=>Object.prototype.hasOwnProperty.call(CATEGORIES,k);
// "To be reviewed" parcels stay private: the public mirror is the file without
// them. Returns the blob SHA the mirror must have for a given private file.
const PUBLIC_CATEGORIES=Object.entries(CATEGORIES).filter(([k])=>k!=="review").map(([,v])=>v);
async function mirrorSha(collection,sourceSha){
 const features=collection.features.filter(f=>f.properties.wind_status!=="review");
 if(features.length===collection.features.length)return sourceSha;
 const body=new TextEncoder().encode(JSON.stringify({...collection,features})+"\n"),head=new TextEncoder().encode("blob "+body.length+"\0");
 const all=new Uint8Array(head.length+body.length);all.set(head);all.set(body,head.length);
 return [...new Uint8Array(await crypto.subtle.digest("SHA-1",all))].map(b=>b.toString(16).padStart(2,"0")).join("");
}
const validID=id=>typeof id==="string"&&/^\d{5}\.\d+(?:\.\d+)+$/.test(id);
function validGeometry(g){
 if(!g||!["Polygon","MultiPolygon"].includes(g.type)||!Array.isArray(g.coordinates))return false;
 const polygons=g.type==="Polygon"?[g.coordinates]:g.coordinates;
 return polygons.length>0&&polygons.every(p=>Array.isArray(p)&&p.length>0&&p.every(r=>Array.isArray(r)&&r.length>=4&&r.every(v=>Array.isArray(v)&&v.length>=2&&v.every(Number.isFinite)&&v[0]>=19&&v[0]<=30&&v[1]>=40&&v[1]<=45)&&r[0][0]===r.at(-1)[0]&&r[0][1]===r.at(-1)[1]));
}
class ParcelError extends Error{constructor(code,status=0,stage=""){super(code);this.code=code;this.status=status;this.stage=stage;}}
function validRecord(f){
 const p=f?.properties;
 return f?.type==="Feature"&&validID(p?.cadnum)&&hasCategory(p.wind_status)&&validGeometry(f.geometry)&&
  typeof p.source_revision==="string"&&/^[a-f0-9]{40}$/.test(p.source_revision)&&p.wind_status_bg===CATEGORIES[p.wind_status].bg&&p.wind_status_en===CATEGORIES[p.wind_status].en&&
  typeof p.classified_at==="string"&&Number.isFinite(Date.parse(p.classified_at))&&
  Object.keys(p).every(k=>ALLOWED.includes(k)||["wind_status","wind_status_bg","wind_status_en","source_revision","classified_at"].includes(k));
}
function validateCollection(c){
 if(c?.type!=="FeatureCollection"||!Array.isArray(c.features))throw new ParcelError("invalid");
 const seen=new Set();for(const f of c.features){if(!validRecord(f)||seen.has(f.properties.cadnum))throw new ParcelError("invalid");seen.add(f.properties.cadnum);}
 return c;
}
function makeRecord(f,category,admin,revision,now=new Date().toISOString()){
 const id=f?.properties?.cadnum;
 if(!validID(id)||!validGeometry(f.geometry)||!hasCategory(category)||!/^[a-f0-9]{40}$/.test(revision))throw new ParcelError("geometry");
 const p={};for(const k of ALLOWED)if(["string","number","boolean"].includes(typeof f.properties[k]))p[k]=f.properties[k];
 for(const k of ["province","municipality","land"])if(typeof admin?.[k]==="string")p[k]=admin[k];
 p.wind_status=category;p.wind_status_bg=CATEGORIES[category].bg;p.wind_status_en=CATEGORIES[category].en;p.source_revision=revision;p.classified_at=now;
 return {type:"Feature",geometry:JSON.parse(JSON.stringify(f.geometry)),properties:p};
}
function at(c,id){return c.features.find(f=>f.properties.cadnum===id)||null;}
const signature=f=>JSON.stringify(f||null);
function replace(c,id,record){
 if(!validID(id)||(record&&(!validRecord(record)||record.properties.cadnum!==id)))throw new ParcelError("invalid");
 return {type:"FeatureCollection",features:[...c.features.filter(f=>f.properties.cadnum!==id),...(record?[record]:[])].sort((a,b)=>a.properties.cadnum.localeCompare(b.properties.cadnum,"en"))};
}
// All selected IDs are compared against the latest canonical file and replaced in
// one operation. A conflict on ANY selected ID prevents the entire batch.
function replaceMany(c,changes){
 if(!Array.isArray(changes)||!changes.length)throw new ParcelError("invalid");
 const current=new Map(c.features.map(f=>[f.properties.cadnum,f])),seen=new Set();
 for(const {id,expected,record} of changes){
  if(!validID(id)||seen.has(id)||typeof expected!=="string"||(record!==null&&(!validRecord(record)||record.properties.cadnum!==id)))throw new ParcelError("invalid");
  seen.add(id);if(signature(current.get(id))!==expected)throw new ParcelError("changed");
 }
 for(const {id,record} of changes){if(record)current.set(id,record);else current.delete(id);}
 return {type:"FeatureCollection",features:[...current.values()].sort((a,b)=>a.properties.cadnum.localeCompare(b.properties.cadnum,"en"))};
}
function encode(text){
 const bytes=new TextEncoder().encode(text);if(bytes.length>MAX_BYTES)throw new ParcelError("size");
 let s="";for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(s);
}
function decode(content){return new TextDecoder("utf-8",{fatal:true}).decode(Uint8Array.from(atob(content.replace(/\s/g,"")),c=>c.charCodeAt(0)));}
function remote(fetcher){
 const path=API+"/repos/"+REPO+"/contents/"+FILE,headers=(token,accept="application/vnd.github+json")=>({Accept:accept,...(token?{Authorization:"Bearer "+token}:{})});
 async function request(url,token,options={}){
  if(!token)throw new ParcelError("permission");
  const {stage="read",accept,...init}=options;
  const r=await fetcher(url,{cache:"no-store",redirect:"error",...init,headers:{...headers(token,accept),...init.headers}});
  if(!r.ok){
   if(r.status===429||r.status===403&&r.headers.get("x-ratelimit-remaining")==="0")throw new ParcelError("rate",r.status,stage);
   throw new ParcelError(r.status===409?"conflict":r.status===401||r.status===403||r.status===404?"permission":"network",r.status,stage);
  }return r;
 }
 async function read(token){
  const r=await request(path+"?ref="+BRANCH,token,{accept:"application/vnd.github.object+json"});
  const meta=await r.json();if(!/^[a-f0-9]{40}$/.test(meta.sha)||meta.type!=="file"||!Number.isFinite(meta.size)||meta.size>MAX_BYTES)throw new ParcelError("invalid");
  const content=meta.encoding==="base64"&&typeof meta.content==="string"?decode(meta.content):await (await request(API+"/repos/"+REPO+"/git/blobs/"+meta.sha,token,{accept:"application/vnd.github.raw+json"})).text();
  return {sha:meta.sha,collection:validateCollection(JSON.parse(content))};
 }
 async function unlock(token){
  if(typeof token==="string"&&token.startsWith("ghp_"))throw new ParcelError("classic");
  if(typeof token!=="string"||!token.startsWith("github_pat_"))throw new ParcelError("token");
  const user=await (await request(API+"/user",token,{stage:"identity"})).json();
  if(String(user.login).toLowerCase()!==OWNER)throw new ParcelError("owner");
  // Check private Contents:write with an already-existing,
  // content-addressed empty GeoJSON blob; no file, branch or commit changes.
  const probe=await (await request(API+"/repos/"+REPO+"/git/blobs",token,{stage:"authorize",method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({content:'{"type":"FeatureCollection","features":[]}\n',encoding:"utf-8"})})).json();
  if(probe.sha!=="66b7952b5620e1b78e0b4962e73e13f1151f6918")throw new ParcelError("network",0,"authorize");
  const result=await read(token);return result;
 }
 async function saveMany(token,changes){
  if(!token)throw new ParcelError("permission");
  for(let attempt=0;attempt<2;attempt++){
   const latest=await read(token),collection=replaceMany(latest.collection,changes);
   const content=encode(JSON.stringify(collection)+"\n");
   if(JSON.stringify(collection)===JSON.stringify(latest.collection))return latest;
   try{
    const r=await request(path,token,{stage:"write",method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({branch:BRANCH,sha:latest.sha,message:changes.length===1?(changes[0].record?"Classify parcel ":"Remove classification for ")+changes[0].id:"Update "+changes.length+" selected parcel classifications",content})});
    const result=await r.json();if(!/^[a-f0-9]{40}$/.test(result.content?.sha||""))throw new ParcelError("network");
    return {sha:result.content.sha,collection};
   }catch(e){if(e.code!=="conflict"||attempt)throw e;}
  }
 }
 return {read,unlock,save:(token,id,expected,record)=>saveMany(token,[{id,expected,record}]),saveMany};
}
// Public reads use no credential, and resolve the current branch commit first.
 // Immutable commit URLs avoid stale branch-CDN content and unnecessary
 // multi-megabyte downloads when no edits have occurred.
function publicReader(fetcher){
 const raw=ref=>"https://raw.githubusercontent.com/"+PUBLIC_REPO+"/"+ref+"/"+FILE;
 const options={cache:"no-store",credentials:"omit",redirect:"error"};
 async function download(ref){
  const r=await fetcher(raw(ref),options);
  if(!r.ok)throw new ParcelError("network",r.status);
  const text=await r.text();if(new TextEncoder().encode(text).length>MAX_BYTES)throw new ParcelError("size");
  return validateCollection(JSON.parse(text));
 }
 async function read(knownCommit=null,hasSnapshot=false){
  let commit;
  try{
   const r=await fetcher(API+"/repos/"+PUBLIC_REPO+"/git/ref/heads/"+BRANCH,{...options,headers:{Accept:"application/vnd.github+json"}});
   if(!r.ok)throw new ParcelError("network",r.status);
   commit=(await r.json()).object?.sha;
   if(!/^[a-f0-9]{40}$/.test(commit||""))throw new ParcelError("invalid");
  }catch(e){
   // First-load fallback during anonymous API rate limits. Never replace a
   // already-verified snapshot with a potentially cached branch URL.
   if(hasSnapshot)throw e;
   return {commit:null,collection:await download(BRANCH),fallback:true};
  }
  if(commit===knownCommit)return null;
  return {commit,collection:await download(commit),fallback:false};
 }
 return {read};
}
 // Private historic points: immutable original archive plus a separately versioned edit journal.
 // No private data is fetched on the public route. The seed ref is immutable and the edit
 // journal lives on a private-only branch, entirely separate from the public parcel mirror.
 const HISTORY_BRANCH="wind-history-data", HISTORY_SEED="d51339a56e6fdbc433895224721df06b28e1ca11";
 const HISTORY_SOURCE="ve-private-history-2013", HISTORY_LAYER=HISTORY_SOURCE+"-points";
 const HISTORY_FIELDS=["gpkg_fid","Key_threats_DB","IP_DB","No_turbine","MoEW_DB","DecisionN","DecisionDate","DecisionYear","Investor","MWts","Munic","Setllement","EC_case_N","Proced_stage","Grid_con_oper","KVS","MWt_","RIEW","WF_name","SPA","IBA_noSPA","IBA_10kmBuffer","fid","record_id","longitude","latitude","snapshot","source","is_current"];
 const HIST_ID=/^(?:WF2013-[0-9]+|USER-[a-f0-9-]{36})$/;
 const isPoint=g=>g?.type==="Point"&&Array.isArray(g.coordinates)&&g.coordinates.length===2&&g.coordinates.every(Number.isFinite)&&g.coordinates[0]>=19&&g.coordinates[0]<=30&&g.coordinates[1]>=40&&g.coordinates[1]<=45;
 const histSig=v=>JSON.stringify(v??null);
 const investorKey=v=>typeof v==="string"?v.trim():"";
 // Stable colour from the exact investor string, independent of filters or edits.
 function investorColor(value){
  const key=investorKey(value);if(!key)return "#8c929b";
  let hash=2166136261;for(const c of key){hash^=c.codePointAt(0);hash=Math.imul(hash,16777619);}
  const h=(hash>>>0)%360,s=63+((hash>>>9)%24),l=40+((hash>>>17)%19);
  return `hsl(${h}, ${s}%, ${l}%)`;
 }
 const archiveId=id=>typeof id==="string"&&/^WF2013-[0-9]+$/.test(id);
 const manualId=id=>typeof id==="string"&&/^USER-[a-f0-9-]{36}$/.test(id);
 function validHistoryFeature(f,id=f?.id){
  if(!HIST_ID.test(id||"")||f?.type!=="Feature"||f.id!==id||f.properties?.record_id!==id||!isPoint(f.geometry))return false;
  const p=f.properties;
  return HISTORY_FIELDS.every(k=>Object.hasOwn(p,k)&&(p[k]===null||typeof p[k]==="string"||Number.isFinite(p[k])))&&
   Object.keys(p).length===HISTORY_FIELDS.length&&p.longitude===f.geometry.coordinates[0]&&p.latitude===f.geometry.coordinates[1];
 }
 function validateHistoryEdits(journal){
  if(journal?.schema_version!==1||!journal.changes||typeof journal.changes!=="object"||Array.isArray(journal.changes))throw new ParcelError("invalid");
  for(const [id,v] of Object.entries(journal.changes)){
   if(!HIST_ID.test(id)||!v||typeof v.notes!=="string"||v.notes.length>10000||typeof v.deleted!=="boolean"||
      typeof v.updated_at!=="string"||!Number.isFinite(Date.parse(v.updated_at))||
      (archiveId(id)?v.feature!==undefined:!validHistoryFeature(v.feature,id))||
      Object.keys(v).some(k=>!["notes","deleted","updated_at","feature"].includes(k)))throw new ParcelError("invalid");
  }
  return journal;
 }
 function historyView(seed,journal){
  validateHistoryEdits(journal);
  const items=new Map();
  for(const f of seed){
   if(!archiveId(f.id)||!validHistoryFeature(f)||items.has(f.id))throw new ParcelError("invalid");
   const e=journal.changes[f.id];
   items.set(f.id,{feature:f,notes:e?.notes||"",deleted:!!e?.deleted,origin:"archive"});
  }
  for(const [id,e] of Object.entries(journal.changes)){
   if(manualId(id))items.set(id,{feature:e.feature,notes:e.notes,deleted:e.deleted,origin:"manual"});
   else if(!items.has(id))throw new ParcelError("invalid");
  }
  return items;
 }
 function makeManualHistoryFeature(id,xy,fields={}){
  if(!manualId(id)||!isPoint({type:"Point",coordinates:xy}))throw new ParcelError("geometry");
  const p=Object.fromEntries(HISTORY_FIELDS.map(k=>[k,null]));
  // Source metadata and coordinates are controlled, never inferred from the map.
  for(const k of ["WF_name","Investor","Munic","Setllement","No_turbine","DecisionN","DecisionDate","DecisionYear","Proced_stage","Grid_con_oper","MWts","MWt_","RIEW","EC_case_N","KVS","SPA","IBA_noSPA","IBA_10kmBuffer","IP_DB","Key_threats_DB","MoEW_DB"]){
   if(fields[k]!==undefined&&fields[k]!==null&&String(fields[k]).trim()!==""){
    const value=String(fields[k]).trim();
    if(value.length>1000)throw new ParcelError("invalid");
    if(["No_turbine","MWts"].includes(k)&&/^-?\d+$/.test(value)){const n=Number(value);if(!Number.isSafeInteger(n)||n<0)throw new ParcelError("invalid");p[k]=n;}
    else p[k]=value;
   }
  }
  Object.assign(p,{record_id:id,longitude:xy[0],latitude:xy[1],source:"Via Eolica · personal entry",is_current:null});
  const f={type:"Feature",id,geometry:{type:"Point",coordinates:[...xy]},properties:p};
  if(!validHistoryFeature(f))throw new ParcelError("invalid");
  return f;
 }
 function historyChange(journal,id,expected,change){
  validateHistoryEdits(journal);
  if(!HIST_ID.test(id)||histSig(journal.changes[id])!==expected)throw new ParcelError("changed");
  const updated={schema_version:1,changes:{...journal.changes,[id]:change}};
  return validateHistoryEdits(updated);
 }
 function historyRemote(fetcher){
  const prefix=API+"/repos/"+REPO;
  async function request(url,token,options={}){
   if(!token)throw new ParcelError("permission");
   const {accept="application/vnd.github+json",stage="history",...init}=options;
   const r=await fetcher(url,{cache:"no-store",redirect:"error",...init,headers:{Accept:accept,Authorization:"Bearer "+token,...init.headers}});
   if(!r.ok)throw new ParcelError(r.status===409?"conflict":r.status===401||r.status===403||r.status===404?"permission":r.status===429?"rate":"network",r.status,stage);
   return r;
  }
  async function file(path,token,ref=HISTORY_BRANCH){
   if(!/^(?:manifest\.json|edits\.json|points-[0-9]{2}\.geojson)$/.test(path))throw new ParcelError("invalid");
   const meta=await (await request(prefix+"/contents/"+path+"?ref="+ref,token,{accept:"application/vnd.github.object+json"})).json();
   if(meta.type!=="file"||!Number.isFinite(meta.size)||meta.size>MAX_BYTES||!/^[a-f0-9]{40}$/.test(meta.sha))throw new ParcelError("invalid");
   const content=meta.encoding==="base64"&&typeof meta.content==="string"?decode(meta.content):await (await request(prefix+"/git/blobs/"+meta.sha,token,{accept:"application/vnd.github.raw+json"})).text();
   return {sha:meta.sha,content};
  }
  async function seed(token){
   const manifest=JSON.parse((await file("manifest.json",token,HISTORY_SEED)).content);
   if(manifest.schema_version!==1||manifest.initial_point_count!==4485||
      JSON.stringify(manifest.fields)!==JSON.stringify(HISTORY_FIELDS)||!Array.isArray(manifest.shards)||manifest.shards.length!==15)throw new ParcelError("invalid");
   const result=[];
   for(let i=0;i<manifest.shards.length;i+=3){
    const group=manifest.shards.slice(i,i+3);
    const chunks=await Promise.all(group.map(async s=>{
     const raw=await file(s.path,token,HISTORY_SEED);
     const data=JSON.parse(raw.content);
     if(data.type!=="FeatureCollection"||!Array.isArray(data.features)||data.features.length!==s.count||
        data.features.some(f=>!validHistoryFeature(f)||!archiveId(f.id)))throw new ParcelError("invalid");
     return data.features;
    }));result.push(...chunks.flat());
   }
   if(result.length!==4485||new Set(result.map(f=>f.id)).size!==4485)throw new ParcelError("invalid");
   return result;
  }
  async function read(token){const r=await file("edits.json",token);return {sha:r.sha,journal:validateHistoryEdits(JSON.parse(r.content))};}
  async function save(token,id,expected,change){
   for(let attempt=0;attempt<2;attempt++){
    const current=await read(token),journal=historyChange(current.journal,id,expected,change);
    try{
     const answer=await (await request(prefix+"/contents/edits.json",token,{stage:"write",method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({branch:HISTORY_BRANCH,sha:current.sha,message:"Edit private historic point "+id,content:encode(JSON.stringify(journal)+"\n")})})).json();
     if(!/^[a-f0-9]{40}$/.test(answer.content?.sha||""))throw new ParcelError("network",0,"write");
     return {sha:answer.content.sha,journal};
    }catch(e){if(e.code!=="conflict"||attempt)throw e;}
   }
  }
  return {seed,read,save};
 }
 const HISTORY_LABELS={
  gpkg_fid:["Вътрешен номер","Internal feature number"],Key_threats_DB:["Ключ на заплахата","Threat key"],IP_DB:["Инвестиционно предложение (ID)","Investment proposal (ID)"],No_turbine:["Номер на ВГ","Turbine number"],MoEW_DB:["База на МОСВ","MoEW database"],DecisionN:["Номер на решение","Decision number"],DecisionDate:["Дата на решение","Decision date"],DecisionYear:["Година на решение","Decision year"],Investor:["Възложител","Investor"],MWts:["Мощност (MWts)","Capacity (MWts)"],Munic:["Община","Municipality"],Setllement:["Землище","Settlement"],EC_case_N:["Казус на ЕК","EC case"],Proced_stage:["Етап на процедурата","Procedure stage"],Grid_con_oper:["Мрежа / експлоатация","Grid / operation"],KVS:["КВС","Land restitution map"],MWt_:["Мощност (MWt_)","Capacity (MWt_)"],RIEW:["РИОСВ","Regional inspectorate"],WF_name:["Име на ветропарк","Wind farm name"],SPA:["ЗЗ за птиците","Bird protection zone (SPA)"],IBA_noSPA:["ОВМ без ЗЗ за птици","IBA outside SPA"],IBA_10kmBuffer:["ОВМ – буфер 10 км","IBA – 10 km buffer"],fid:["Оригинален FID","Original FID"],record_id:["ID на записа","Record ID"],longitude:["Географска дължина","Longitude"],latitude:["Географска ширина","Latitude"],snapshot:["Дата на архивния слой","Archive snapshot date"],source:["Източник","Source"],is_current:["Текущ запис (по източника)","Current record (source field)"]
 };
 function mountPrivateHistory(m,parent,auth,openMenu,onExpired,onBusy){
  const abort=new AbortController();
  const service=historyRemote((url,options)=>root.fetch(url,{...options,signal:abort.signal}));
  let seed=[],journal={schema_version:1,changes:{}},items=new Map(),loaded=false,loading=false,saving=false,disposed=false,adding=false,generation=0,selectedId=null,popup=null;
  const bindings=new Map(),lang=()=>document.documentElement.lang.toLowerCase().startsWith("en"),tx=(bg,en)=>lang()?en:bg;
  function local(el,bg,en){bindings.set(el,[bg,en]);el.textContent=tx(bg,en);return el;}
  const loc=(tag,bg,en)=>local(node(tag),bg,en);
  function refreshLanguage(){for(const [el,strings] of bindings){if(el.isConnected||el===panel)el.textContent=tx(...strings);else bindings.delete(el);}results.setAttribute("aria-label",tx("Резултати от търсенето","Historical point search"));}
  const panel=node("details");panel.id="veHistoryPrivatePanel";panel.dataset.i18n="";panel.style.cssText="margin-top:12px;padding-top:8px;border-top:1px solid #8885";
  panel.append(loc("summary","Лични исторически точки (2013)","Private historical points (2013)"));
  const body=node("div");body.style.cssText="display:grid;gap:8px;margin:6px 0";
  const toggle=node("input");toggle.type="checkbox";toggle.id="veHistoryPrivateToggle";
  const toggLabel=node("label");toggLabel.append(toggle,loc("span"," Покажи слоя"," Show layer"));body.append(toggLabel);
  const legend=node("details");legend.append(loc("summary","Цветове по възложител (Investor)","Colours by investor"));
  const legendList=node("div");legendList.style.cssText="max-height:210px;overflow:auto;display:grid;gap:4px;font-size:12px";legend.append(legendList);body.append(legend);
  body.append(loc("small","Цветът е по Investor; тюркоазен контур означава лично добавена точка.","Colour is based on Investor; a teal outline means a personally added point."));
  const intro=loc("small","Историческият архив не доказва изграждане или актуален статус. Редакциите остават само в личния слой.","The historical archive does not prove construction or current status. Edits remain in your private layer.");body.append(intro);
  const status=node("small");status.setAttribute("role","status");status.style.cssText="display:block;overflow-wrap:anywhere";body.append(status);
  function say(bg,en){local(status,bg,en);}
  say("Включете слоя, за да заредите точките.","Enable the layer to load the points.");
  const controls=node("div");controls.style.cssText="display:none;gap:8px";controls.hidden=true;
  const showControls=v=>{controls.hidden=!v;controls.style.display=v?"grid":"none";};
  const searchLabel=loc("label","Търси по ID, проект, възложител или землище","Search ID, project, investor or settlement");
  const search=node("input");search.type="search";search.id="veHistoryPrivateSearch";searchLabel.htmlFor=search.id;search.style.width="100%";
  const include=node("input");include.type="checkbox";const includeLabel=node("label");includeLabel.append(include,loc("span"," Включи премахнатите точки"," Include removed points"));
  const results=node("select");results.id="veHistoryPrivateResults";results.size=5;results.style.cssText="width:100%;max-width:100%";results.setAttribute("aria-label",tx("Резултати от търсенето","Historical point search"));
  const btnRow=node("div");btnRow.style.cssText="display:flex;gap:6px;flex-wrap:wrap";
  const add=loc("button","Добави точка","Add point");add.type="button";add.id="veHistoryPrivateAdd";
  const refresh=loc("button","Обнови точките","Refresh points");refresh.type="button";
  btnRow.append(add,refresh);
  const editor=node("div");editor.id="veHistoryPrivateEditor";editor.style.cssText="display:grid;gap:7px;overflow-wrap:anywhere;width:min(310px,73vw);max-height: min(57vh,460px);overflow:auto;padding-right:3px;box-sizing:border-box";editor.dataset.i18n="";
  controls.append(searchLabel,search,includeLabel,results,btnRow);body.append(controls);panel.append(body);parent.append(panel);
  const observer=new MutationObserver(refreshLanguage);observer.observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
  function count(){const all=[...items.values()],removed=all.filter(x=>x.deleted).length,active=all.length-removed,added=all.filter(x=>!x.deleted&&x.origin==="manual").length;
   say(active+" активни · "+added+" добавени · "+removed+" премахнати",active+" visible · "+added+" added · "+removed+" removed");}
  function error(e){
   if(e?.status===401){onExpired();return;}
   if(e?.code==="changed"||e?.code==="conflict")say("Точката е редактирана другаде. Обновете слоя и изберете отново.","This point was changed elsewhere. Refresh the layer and select it again.");
   else if(e?.code==="permission")say("Няма достъп до личния исторически слой. Проверете разрешенията на ключа.","Access to the private history layer was denied. Check the token permissions.");
   else if(e?.code==="geometry"||e?.code==="invalid")say("Невалидни данни или координати. Нищо не е записано.","Invalid data or coordinates. Nothing was saved.");
   else say("Операцията не е потвърдена. Обновете слоя, преди да опитате отново.","The operation was not confirmed. Refresh the layer before retrying.");
  }
  function visibleData(){
   return {type:"FeatureCollection",features:[...items.values()].filter(x=>!x.deleted).map(x=>({type:"Feature",id:x.feature.id,geometry:x.feature.geometry,properties:{record_id:x.feature.id,origin:x.origin,has_notes:x.notes.length>0,investor:investorKey(x.feature.properties.Investor),investor_color:investorColor(x.feature.properties.Investor)}}))};
  }
  function clearMap(){try{if(m.getLayer(HISTORY_LAYER))m.removeLayer(HISTORY_LAYER);if(m.getSource(HISTORY_SOURCE))m.removeSource(HISTORY_SOURCE);}catch(_){try{m.getSource(HISTORY_SOURCE)?.setData(blank());}catch(__){}}}
  function ensureMap(){
   if(disposed||!loaded||!toggle.checked||!auth())return;
   const data=visibleData();
   if(!m.getSource(HISTORY_SOURCE))m.addSource(HISTORY_SOURCE,{type:"geojson",data});
   if(!m.getLayer(HISTORY_LAYER))m.addLayer({id:HISTORY_LAYER,type:"circle",source:HISTORY_SOURCE,paint:{"circle-radius":["interpolate",["linear"],["zoom"],5,2.4,11,4,16,6],"circle-color":["get","investor_color"],"circle-opacity":0.92,"circle-stroke-width":["match",["get","origin"],"manual",2,1],"circle-stroke-color":["match",["get","origin"],"manual","#18a6b0","#fff"]}});
  }
  function renderMap(){try{if(!toggle.checked||!loaded){clearMap();return;}ensureMap();m.getSource(HISTORY_SOURCE)?.setData(visibleData());}catch(_){}}
  function refreshList(){
   const term=search.value.trim().toLocaleLowerCase(),selected=selectedId;
   const matches=[...items.values()].filter(x=>{
    if(x.deleted&&!include.checked)return false;
    const p=x.feature.properties;
    return !term||[p.record_id,p.WF_name,p.Investor,p.Munic,p.Setllement,p.DecisionN].some(v=>String(v??"").toLocaleLowerCase().includes(term));
   });
   results.replaceChildren();
   for(const x of matches.slice(0,100)){
    const p=x.feature.properties,o=node("option",[p.record_id,p.WF_name||p.Investor,p.Setllement].filter(Boolean).join(" · "));o.value=p.record_id;if(x.deleted)o.textContent="× "+o.textContent;results.append(o);}
   if(selected&&[...results.options].some(o=>o.value===selected))results.value=selected;else results.selectedIndex=-1;
  }
  function refreshLegend(){
   const groups=new Map();for(const x of items.values())if(!x.deleted){const k=investorKey(x.feature.properties.Investor);groups.set(k,(groups.get(k)||0)+1);}
   legendList.replaceChildren();
   for(const [k,n] of [...groups].sort((a,b)=>a[0].localeCompare(b[0],"bg"))){
    const row=node("div"),sw=node("span");row.style.cssText="display:flex;gap:6px;align-items:center";sw.style.cssText="flex:none;width:11px;height:11px;border-radius:50%;background:"+investorColor(k);
    row.append(sw,k?node("span",k+" · "+n):loc("span","Без посочен възложител · "+n,"Investor not specified · "+n));legendList.append(row);
   }
  }
  function setBusy(v){saving=v;onBusy();add.disabled=refresh.disabled=loading||saving;toggle.disabled=saving;}
  function applyJournal(j){journal=j;items=historyView(seed,journal);loaded=true;renderMap();refreshList();refreshLegend();count();}
  async function load(first=false){
   if(disposed||!auth()||loading||saving)return;
   loading=true;add.disabled=refresh.disabled=true;const g=++generation,t=auth();
   say("Зареждане на личния архив…","Loading the private archive…");
   try{
    const original=loaded?seed:await service.seed(t);
    const current=await service.read(t);
    if(disposed||g!==generation||auth()!==t)return;
    seed=original;applyJournal(current.journal);showControls(toggle.checked);if(!styleRegistered){m.on?.("style.load",style);styleRegistered=true;}
   }catch(e){if(!disposed&&g===generation)error(e);}
   finally{if(!disposed&&g===generation){loading=false;add.disabled=refresh.disabled=false;}}
  }
  function clearEditor(){selectedId=null;const old=popup;popup=null;if(old)old.remove();editor.replaceChildren();}
  function showPopup(xy){
   if(popup)popup.remove();
   const box=new root.maplibregl.Popup({closeButton:true,closeOnClick:false,maxWidth:"350px",className:"ve-private-history-popup"});
   popup=box;box.setLngLat(xy).setDOMContent(editor).addTo(m);
   box.on("close",()=>{if(popup===box){popup=null;selectedId=null;editor.replaceChildren();}});
  }
  function makeField(parent,key,editable=false,value=null){
   const pair=HISTORY_LABELS[key]||[key,key],row=node("div");
   row.style.cssText="display:grid;gap:2px;border-top:1px solid #8883;padding-top:3px";
   row.append(loc("strong",pair[0]+" ("+key+")",pair[1]+" ("+key+")"));
   if(editable){const input=node("input");input.type="text";input.maxLength=1000;input.value=value??"";input.dataset.field=key;input.style.width="100%";row.append(input);parent.append(row);return input;}
   const val=node("span",value===null||value===undefined||value===""?"—":String(value));val.style.whiteSpace="pre-wrap";row.append(val);parent.append(row);
  }
  function noteArea(value){const label=loc("label","Бележки","Notes"),area=node("textarea");area.id="veHistoryPrivateNotes";area.rows=4;area.maxLength=10000;area.value=value;area.style.cssText="width:100%;box-sizing:border-box";label.htmlFor=area.id;editor.append(label,area);return area;}
  async function persist(id,expected,change,controlsToDisable){
   if(disposed||!auth()||saving)return false;const t=auth(),g=generation;setBusy(true);
   controlsToDisable.forEach(e=>e.disabled=true);say("Записване в личния исторически слой…","Saving to the private history layer…");
   try{
    const r=await service.save(t,id,expected,change);
    if(disposed||auth()!==t||g!==generation)return false;
    applyJournal(r.journal);return true;
   }catch(e){if(!disposed&&auth()===t)error(e);return false;}
   finally{if(!disposed){setBusy(false);controlsToDisable.forEach(e=>e.disabled=false);}}
  }
  function openRecord(id,fly=false){
   if(!loaded||disposed||saving||!toggle.checked)return;const x=items.get(id);if(!x)return;
   adding=false;local(add,"Добави точка","Add point");
   clearEditor();selectedId=id;if([...results.options].some(o=>o.value===id))results.value=id;
   const f=x.feature,p=f.properties,expected=histSig(journal.changes[id]);
   editor.append(node("strong",id+" · "+(p.WF_name||p.Setllement||p.Investor||"")));
   const inv=node("div"),dot=node("span");dot.style.cssText="display:inline-block;width:11px;height:11px;border-radius:50%;margin-right:5px;background:"+investorColor(p.Investor);
   inv.append(dot,loc("strong","Възложител: ","Investor: "),node("span",investorKey(p.Investor)||"—"));editor.append(inv);
   editor.append(x.deleted?loc("small","Премахната от личния слой","Removed from private layer"):x.origin==="manual"?loc("small","Лично добавена точка","Personally added point"):loc("small","Архивен запис от 2013 г.","Archive record from 2013"));
   const note=noteArea(x.notes);const row=node("div");row.style.cssText="display:flex;gap:6px;flex-wrap:wrap";
   const save=loc("button","Запази бележките","Save notes");save.type="button";save.id="veHistoryPrivateSave";
   const remove=loc("button",x.deleted?"Възстанови точката":"Премахни точката",x.deleted?"Restore point":"Remove point");remove.type="button";remove.id="veHistoryPrivateRemove";
   const cancel=loc("button","Затвори","Close");cancel.type="button";cancel.onclick=clearEditor;row.append(save,remove,cancel);editor.append(row);
   const fields=node("details");fields.open=true;fields.append(loc("summary","Оригинални атрибути","Original attributes"));
   for(const k of HISTORY_FIELDS)makeField(fields,k,false,p[k]);editor.append(fields);
   const change=deleted=>({notes:note.value,deleted,updated_at:new Date().toISOString(),...(x.origin==="manual"?{feature:f}:{})});
   save.onclick=async()=>{if(await persist(id,expected,change(x.deleted),[save,remove,cancel,note])&&selectedId===id)openRecord(id);};
   remove.onclick=async()=>{
    if(!x.deleted&&!root.confirm(tx("Да се премахне точката от личния слой? Оригиналният архив остава непроменен.","Remove the point from your private layer? The original archive is unchanged.")))return;
    if(await persist(id,expected,change(!x.deleted),[save,remove,cancel,note])&&selectedId===id){if(x.deleted)openRecord(id);else clearEditor();}
   };
   if(fly&&m.easeTo)try{m.easeTo({center:f.geometry.coordinates,zoom:Math.max(m.getZoom?.()||0,12)});}catch(_){}
   showPopup(f.geometry.coordinates);
  }
  function newPoint(xy){
   if(!loaded||disposed||saving||!isPoint({type:"Point",coordinates:xy}))return;
   adding=false;local(add,"Добави точка","Add point");
   clearEditor();editor.append(loc("strong","Нова лична точка","New private point"));
   const ll=node("div");ll.style.cssText="display:grid;grid-template-columns:1fr 1fr;gap:5px";
   function coord(name,label,pair,n){const wrap=node("label");wrap.append(loc("span",label,pair));const input=node("input");input.type="number";input.step="any";input.value=String(n);input.id=name;input.style.width="100%";wrap.append(input);ll.append(wrap);return input;}
   const lon=coord("veHistoryPrivateLon","Дължина (WGS 84)","Longitude (WGS 84)",xy[0]),lat=coord("veHistoryPrivateLat","Ширина (WGS 84)","Latitude (WGS 84)",xy[1]);editor.append(ll);
   const attrs=node("details");attrs.append(loc("summary","Атрибути на новата точка (по избор)","New point attributes (optional)"));
   const inputs=new Map();
   for(const k of ["WF_name","Investor","Munic","Setllement","No_turbine","DecisionN","DecisionDate","DecisionYear","Proced_stage","Grid_con_oper","MWts","MWt_","RIEW","EC_case_N","KVS","SPA","IBA_noSPA","IBA_10kmBuffer","IP_DB","Key_threats_DB","MoEW_DB"])inputs.set(k,makeField(attrs,k,true));
   editor.append(attrs);
   const notes=noteArea("");const save=loc("button","Запази новата точка","Save new point");save.type="button";save.id="veHistoryPrivateCreate";
   const cancel=loc("button","Отказ","Cancel");cancel.type="button";cancel.onclick=()=>{clearEditor();count();};editor.append(save,cancel);
   const id="USER-"+root.crypto.randomUUID();selectedId=id;showPopup(xy);
   save.onclick=async()=>{
    try{
     if(lon.value.trim()===""||lat.value.trim()==="")throw new ParcelError("geometry");
     const f=makeManualHistoryFeature(id,[Number(lon.value),Number(lat.value)],Object.fromEntries([...inputs].map(([k,v])=>[k,v.value])));
     const change={feature:f,notes:notes.value,deleted:false,updated_at:new Date().toISOString()};
     if(await persist(id,histSig(null),change,[save,cancel,lon,lat,notes,...inputs.values()])&&selectedId===id)openRecord(id);
    }catch(e){error(e);}
   };
  }
  function hit(point){
   if(disposed||!loaded||!toggle.checked||!auth()||!m.getLayer(HISTORY_LAYER))return null;
   try{return m.queryRenderedFeatures(point,{layers:[HISTORY_LAYER]})[0]?.properties?.record_id||null;}catch(_){return null;}
  }
  // Capture only clicks on this visible private point layer, or one explicit
  // add-mode click. All other map interactions keep their existing handlers.
  const canvas=m.getCanvas?.(),container=m.getCanvasContainer?.();
  function onClick(event){
   if(disposed||!loaded||!toggle.checked||saving||root.wxRulerOn||root.wxAreaMode||event.target!==canvas)return;
   const box=canvas.getBoundingClientRect(),point=[event.clientX-box.left,event.clientY-box.top],id=hit(point);
   if(!adding&&!id)return;
   event.preventDefault();event.stopImmediatePropagation();
   if(adding){const pos=m.unproject(point);newPoint([pos.lng,pos.lat]);}else openRecord(id);
  }
  if(canvas&&container)container.addEventListener("click",onClick,true);
  function addAction(){
   if(!loaded||!toggle.checked||saving)return;
   if(root.wxRulerOn||root.wxAreaMode){say("Изключете измерването преди добавяне.","Turn off measurement before adding a point.");return;}
   if(adding){adding=false;local(add,"Добави точка","Add point");count();return;}
   adding=true;clearEditor();local(add,"Отказ от добавянето","Cancel adding");say("Щракнете на картата, за да посочите точката.","Click the map to place the point.");
  }
  add.onclick=addAction;refresh.onclick=()=>{clearEditor();load();};
  search.oninput=refreshList;include.onchange=refreshList;results.onchange=()=>{if(results.value)openRecord(results.value,true);};
  toggle.onchange=()=>{if(!toggle.checked){adding=false;local(add,"Добави точка","Add point");clearEditor();clearMap();showControls(false);return;}if(loaded){showControls(true);renderMap();refreshList();count();load();}else load(true);};
  const style=()=>{try{ensureMap();}catch(_){}};
  let styleRegistered=false;
  return {busy:()=>saving,ownsClick:point=>adding||!!hit(point),reset(){toggle.checked=false;toggle.onchange();},dispose(){
   disposed=true;abort.abort();++generation;adding=false;clearEditor();loaded=false;seed=[];items.clear();journal={schema_version:1,changes:{}};clearMap();observer.disconnect();
   if(canvas&&container)container.removeEventListener("click",onClick,true);
   if(styleRegistered)m.off?.("style.load",style);panel.remove();bindings.clear();
  }};
 }

 // Private reviewed register database. Immutable data in a separate private branch;
 // no catalogue, geometry or source records are downloaded by anonymous visitors.
 const REGISTRY_SEED="68e81db6d75c940dad8206ea522795d2573d9196";
 const REGISTRY_SOURCE="ve-private-register-db",REGISTRY_FILL=REGISTRY_SOURCE+"-fill",REGISTRY_LINE=REGISTRY_SOURCE+"-line",REGISTRY_POINT=REGISTRY_SOURCE+"-points";
 const REGISTRY_CLASSES={
  project_positions:["Документални проектни позиции","Documented project positions","#2563eb",true],
  project_scope:["Имотен обхват на проекти","Project parcel scope","#f97316",true],
  plan_scope:["Планове / ПУП","Plans / spatial plans","#a855f7",true],
  infrastructure_parcels:["Инфраструктура","Infrastructure","#06b6d4",true],
  mixed_scope:["Смесен обхват","Mixed scope","#14b8a6",true],
  archive_positions:["Архивни позиции","Archived positions","#7c7c8a",false],
  archive_scope:["Архивен обхват","Archived parcel scope","#737382",false],
  archive_infrastructure:["Архивна инфраструктура","Archived infrastructure","#64748b",false],
  datum_uncertain_positions:["Позиции с неуточнен датум","Positions with uncertain datum","#eab308",false],
  historical_scope_unresolved:["Исторически неуточнен обхват","Unresolved historical scope","#b08968",false],
  candidate_parcels:["Непотвърдени кандидат-имоти","Unverified candidate parcels","#dc2626",false]
 };
 const REG_STATUS={positive:["Положително решение","Positive decision"],procedure:["Процедура / уведомление","Procedure / notification"],no_eia:["Преценено без ОВОС","Screened out of EIA"],decision:["Решение","Decision"],terminated:["Прекратена процедура","Terminated procedure"],archive:["Архив","Archive"],planning_refused:["Несъгласуван план","Plan refused"],rejected:["Отрицателно решение","Rejected"],wind_removed:["Отпаднала вятърна част","Wind component removed"],plan:["План","Plan"],unknown:["Неустановен статус","Unknown status"]};
 const REG_TABLES=["projects","procedures","followup","geometries","source_records","project_source_links","parcel_declarations","qa_issues","project_relations","project_id_crosswalk","geometry_evidence","parcel_match_audit","geometry_index"];
 function registryMan(m){
  if(m?.schema_version!==1||m.baseline_date!=="2026-12-25"||m.review_date!=="2026-12-29"||!m.tables||!REG_TABLES.every(k=>Array.isArray(m.tables[k])&&m.tables[k].length>0))throw new ParcelError("invalid");
  const names=new Set();
  for(const k of REG_TABLES)for(const f of m.tables[k]){
   if(!f||typeof f.path!=="string"||!new RegExp("^"+k+"-[0-9]{2}\\.json$").test(f.path)||names.has(f.path)||!Number.isInteger(f.count)||f.count<=0||!Number.isInteger(f.bytes)||f.bytes<=0||f.bytes>1000000||!/^[a-f0-9]{64}$/.test(f.sha256))throw new ParcelError("invalid");
   names.add(f.path);
  }
  return m;
 }
 function validateRegistryData(data,manifest){
  if(!Array.isArray(data.projects)||data.projects.length!==100||!Array.isArray(data.geometries)||data.geometries.length!==1873||!Array.isArray(data.procedures)||data.procedures.length!==244||!Array.isArray(data.followup)||data.followup.length!==38)throw new ParcelError("invalid");
  const projects=new Map();for(const p of data.projects){if(typeof p.project_id!=="string"||typeof p.name!=="string"||projects.has(p.project_id))throw new ParcelError("invalid");projects.set(p.project_id,p);}
  const seen=new Set(),counts={};for(const f of data.geometries){
   const p=f.properties;if(f.type!=="Feature"||typeof f.id!=="string"||seen.has(f.id)||p?.feature_id!==f.id||!projects.has(p.project_id)||!Object.hasOwn(REGISTRY_CLASSES,p.layer)||!(isPoint(f.geometry)||validGeometry(f.geometry)))throw new ParcelError("invalid");
   seen.add(f.id);counts[p.layer]=(counts[p.layer]||0)+1;
  }
  if(Object.keys(REGISTRY_CLASSES).some(k=>counts[k]!==manifest.geometry_counts[k]))throw new ParcelError("invalid");
  return data;
 }
 function registryRemote(fetcher){
  const prefix=API+"/repos/"+REPO;
  async function file(path,token,expected){
   if(!token||!(/^(?:manifest|[a-z_]+-[0-9]{2})\.json$/).test(path))throw new ParcelError("permission");
   const r=await fetcher(prefix+"/contents/"+path+"?ref="+REGISTRY_SEED,{cache:"no-store",redirect:"error",headers:{Accept:"application/vnd.github.object+json",Authorization:"Bearer "+token}});
   if(!r.ok)throw new ParcelError(r.status===401||r.status===403||r.status===404?"permission":"network",r.status,"registry");
   const meta=await r.json();if(meta.type!=="file"||!Number.isInteger(meta.size)||meta.size>1000000||!/^[a-f0-9]{40}$/.test(meta.sha)||meta.encoding!=="base64"||typeof meta.content!=="string")throw new ParcelError("invalid");
   const content=decode(meta.content),bytes=new TextEncoder().encode(content);
   if(bytes.length!==meta.size||expected&&bytes.length!==expected.bytes)throw new ParcelError("invalid");
   if(expected&&root.crypto?.subtle){
    const digest=new Uint8Array(await root.crypto.subtle.digest("SHA-256",bytes));
    const hash=Array.from(digest,b=>b.toString(16).padStart(2,"0")).join("");if(hash!==expected.sha256)throw new ParcelError("invalid");
   }
   return JSON.parse(content);
  }
  async function table(manifest,key,token){
   const files=manifest.tables[key],result=[];
   for(let i=0;i<files.length;i+=4){const parts=await Promise.all(files.slice(i,i+4).map(async f=>{
    const j=await file(f.path,token,f),rows=key==="geometries"&&j.type==="FeatureCollection"?j.features:j;
    if(!Array.isArray(rows)||rows.length!==f.count)throw new ParcelError("invalid");return rows;
   }));result.push(...parts.flat());}return result;
  }
  async function load(token){
   const manifest=registryMan(await file("manifest.json",token));
   const keys=REG_TABLES.filter(k=>!["geometry_evidence","parcel_match_audit","geometry_index"].includes(k)),data={};
   // Limit concurrent requests while loading the catalogue and exact source geometries.
   for(const k of keys)data[k]=await table(manifest,k,token);
   return {manifest,data:validateRegistryData(data,manifest)};
  }
  return {load,table};
 }
 const REG_FIELDS={
  project_id:["ID на проекта","Project ID"],name:["Проект","Project"],record_type:["Тип запис","Record type"],dossier:["Преписка","Dossier"],decision:["Решение","Decision"],decision_record_date:["Дата на документа","Document date"],investor_reported:["Възложител (по източника)","Reported investor"],region:["Област","Province"],municipality:["Община","Municipality"],settlement:["Населено място","Settlement"],reported_turbine_count:["Проектен брой ВГ","Reported turbine count"],reported_capacity_mw:["Заявена мощност (MW)","Reported capacity (MW)"],count_basis:["Основание за броя","Count basis"],capacity_basis:["Основание за мощността","Capacity basis"],legal_effect_evidence:["Доказателство за правно действие","Legal effect evidence"],legal_effect_note:["Бележка за правно действие","Legal effect note"],operational_status:["Експлоатационен статус","Operational status"],procedure_note:["Описание на процедурата","Procedure note"],latest_recheck_note:["Бележка от последната проверка","Latest review note"],review_date:["Дата на проверка","Review date"],parcel_id:["Кадастрален идентификатор","Cadastral identifier"],declared_identifier:["Деклариран идентификатор","Declared identifier"],old_identifier:["Стар номер","Old identifier"],position_id:["ID на позицията","Position ID"],turbine_id:["Номер на ВГ","Turbine ID"],geometry_role:["Роля на геометрията","Geometry role"],quality_class:["Клас на достоверност","Evidence class"],quality_note:["Бележка за достоверност","Evidence note"],source:["Източник","Source"],source_snapshot_date:["Дата на снимката","Source snapshot date"],is_built:["Изграден (по източника)","Built (source field)"],is_document_position:["Документална позиция","Documented position"],procedural_status:["Статус на процедурата","Procedure status"],observed_procedure_status:["Установен процедурен статус","Observed procedure status"]
 };
 function mountPrivateRegistryLegacy(m,host,auth,onExpired){
  const abort=new AbortController(),remote=registryRemote((url,options)=>root.fetch(url,{...options,signal:abort.signal}));
  let disposed=false,loading=false,db=null,meta=null,popup=null,selected="",lookup=new Map(),featureById=new Map(),detailBox=null;
  const bindings=new Map(),lang=()=>document.documentElement.lang.toLowerCase().startsWith("en"),tx=(bg,en)=>lang()?en:bg;
  function local(el,bg,en){bindings.set(el,[bg,en]);el.textContent=tx(bg,en);return el;}
  const loc=(tag,bg,en)=>local(node(tag),bg,en);
  const section=node("section");section.className="psec";section.id="veRegistryDatabasePanel";section.dataset.i18n="";
  const details=node("details");details.append(loc("summary","Вятърни проекти от регистрите – база данни","Wind projects from registers – database"));
  const body=node("div");body.style.cssText="display:grid;gap:7px;margin:6px 0";
  const toggle=node("input");toggle.type="checkbox";toggle.id="veRegistryDatabaseToggle";const label=node("label");label.append(toggle,loc("span"," Зареди и покажи слоя"," Load and show layer"));body.append(label);
  const status=node("small");status.setAttribute("role","status");body.append(status);const say=(bg,en)=>local(status,bg,en);
  say("Зарежда се само след включване.","Loads only when enabled.");
  const ui=node("div");ui.hidden=true;ui.style.cssText="display:none;gap:8px";body.append(ui);
  ui.append(loc("small","Документални данни от ОВОС/ЕО. Имотният обхват не е позиция на ВГ; правното действие и строителството не са доказани само от този слой.","Documentary EIA/SEA data. Parcel scope is not a turbine location; this layer alone does not establish legal effect or construction."));
  const filters=node("details");filters.open=true;filters.append(loc("summary","Видове геометрия","Geometry types"));const checks=new Map();
  for(const [k,v] of Object.entries(REGISTRY_CLASSES)){
   const row=node("label"),cb=node("input"),sw=node("span"),text=loc("span",v[0],v[1]);cb.type="checkbox";cb.checked=v[3];cb.dataset.registryClass=k;row.style.cssText="display:flex;align-items:center;gap:5px;margin:4px 0";
   sw.style.cssText="width:11px;height:11px;flex:none;border-radius:"+(k.endsWith("positions")?"50%":"2px")+";background:"+v[2];
   row.append(cb,sw,text);filters.append(row);checks.set(k,{cb,text});cb.onchange=applyFilter;
  }ui.append(filters);
  const search=node("input");search.type="search";search.id="veRegistryProjectSearch";search.style.width="100%";const searchLabel=loc("label","Търси проект, възложител, преписка, имот","Search project, investor, dossier, parcel");searchLabel.htmlFor=search.id;ui.append(searchLabel,search);
  const results=node("select");results.id="veRegistryProjectResults";results.size=6;results.style.cssText="width:100%;max-width:100%";ui.append(results);
  const resultCount=node("small");ui.append(resultCount);
  const one=node("input");one.type="checkbox";one.id="veRegistryOnlySelected";const oneLabel=node("label");oneLabel.append(one,loc("span"," Само избрания проект"," Selected project only"));ui.append(oneLabel);one.onchange=applyFilter;
  const projectBox=node("div");projectBox.id="veRegistryProjectDetails";projectBox.style.cssText="display:grid;gap:6px;max-height:48vh;overflow:auto;overflow-wrap:anywhere";ui.append(projectBox);
  const pending=node("details");pending.append(loc("summary","Допълнителни преписки за сверяване (38)","Additional dossiers for reconciliation (38)"));
  const pendList=node("div");pendList.style.cssText="display:grid;gap:6px;max-height:260px;overflow:auto;overflow-wrap:anywhere";pending.append(pendList);ui.append(pending);
  const exportBtn=loc("button","Експортирай базата (JSON)","Export database (JSON)");exportBtn.type="button";ui.append(exportBtn);
  details.append(body);section.append(details);host.append(section);
  function refreshLang(){for(const [el,pair] of bindings){if(el.isConnected)el.textContent=tx(...pair);else bindings.delete(el);}results.setAttribute("aria-label",tx("Резултати: проекти от регистрите","Register project results"));}
  const observer=new MutationObserver(refreshLang);observer.observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});refreshLang();
  function link(parent,url,caption){
   if(typeof url!=="string")return;try{const u=new URL(url);if(!["http:","https:"].includes(u.protocol))return;const a=node("a",caption||u.hostname+" · "+u.pathname.split("/").filter(Boolean).at(-1));a.href=url;a.target="_blank";a.rel="noopener noreferrer";a.style.cssText="display:block;overflow-wrap:anywhere";parent.append(a);}catch(_){}
  }
  const line=(parent,bg,en,val)=>{if(val===null||val===undefined||val==="")return;const d=node("div");d.append(loc("strong",bg+": ",en+": "),node("span",typeof val==="object"?JSON.stringify(val):String(val)));parent.append(d);};
  function field(parent,k,v){const pair=REG_FIELDS[k]||[k,k];if(k==="source"||k==="document_source"||k==="latest_recheck_source"){if(v)link(parent,v,k);return;}line(parent,...pair,v);}
  function statusLine(parent,code){const pair=REG_STATUS[code]||[code||"—",code||"—"];const row=node("div");row.append(loc("strong","Статус: ","Status: "),loc("span",...pair));parent.append(row);}
  function allFields(parent,obj,titleBg,titleEn){
   const d=node("details");d.append(loc("summary",titleBg,titleEn));const grid=node("div");grid.style.cssText="display:grid;gap:4px";for(const [k,v] of Object.entries(obj))field(grid,k,v);d.append(grid);parent.append(d);
  }
  function loadStatus(){
   if(!db)return;const n=visibleFeatures().length;
   say(`100 проектни записа · ${n} видими геометрии · 29.12.2026`,`100 project records · ${n} visible geometries · 29 Dec 2026`);
  }
  function visibleFeatures(){return db?.geometries.filter(f=>checks.get(f.properties.layer)?.cb.checked&&(!one.checked||!selected||f.properties.project_id===selected))||[];}
  const sourceData=()=>({type:"FeatureCollection",features:visibleFeatures()});
  function closePopup(){const old=popup;popup=null;old?.remove();}
  function removeLayers(){closePopup();try{for(const id of [REGISTRY_POINT,REGISTRY_LINE,REGISTRY_FILL])if(m.getLayer(id))m.removeLayer(id);if(m.getSource(REGISTRY_SOURCE))m.removeSource(REGISTRY_SOURCE);}catch(_){try{m.getSource(REGISTRY_SOURCE)?.setData(blank());}catch(__){}}}
  const colors=["match",["get","layer"],...Object.entries(REGISTRY_CLASSES).flatMap(([k,v])=>[k,v[2]]),"#888888"];
  function ensure(){
   if(disposed||!db||!toggle.checked||!auth())return;
   if(!m.getSource(REGISTRY_SOURCE))m.addSource(REGISTRY_SOURCE,{type:"geojson",data:sourceData(),tolerance:0,maxzoom:18,attribution:"Via Eolica · МОСВ / РИОСВ / АГКК"});
   const before=m.getStyle()?.layers?.find(l=>l.type==="symbol")?.id;
   if(!m.getLayer(REGISTRY_FILL))m.addLayer({id:REGISTRY_FILL,type:"fill",source:REGISTRY_SOURCE,filter:["==",["geometry-type"],"Polygon"],paint:{"fill-color":colors,"fill-opacity":0.26}},before);
   if(!m.getLayer(REGISTRY_LINE))m.addLayer({id:REGISTRY_LINE,type:"line",source:REGISTRY_SOURCE,filter:["==",["geometry-type"],"Polygon"],paint:{"line-color":colors,"line-width":["interpolate",["linear"],["zoom"],4,0.6,13,1.8,18,3]}},before);
   if(!m.getLayer(REGISTRY_POINT))m.addLayer({id:REGISTRY_POINT,type:"circle",source:REGISTRY_SOURCE,filter:["==",["geometry-type"],"Point"],paint:{"circle-color":colors,"circle-radius":["interpolate",["linear"],["zoom"],5,3,13,6,16,8],"circle-stroke-width":1,"circle-stroke-color":"#fff"}},before);
  }
  function applyFilter(){if(!db||!toggle.checked)return;closePopup();try{ensure();m.getSource(REGISTRY_SOURCE)?.setData(sourceData());}catch(_){}loadStatus();}
  function showProject(id){
   const p=lookup.get(id);if(!p)return;selected=id;projectBox.replaceChildren();
   projectBox.append(node("strong",p.project_id+" · "+p.name));statusLine(projectBox,p.observed_procedure_status);
   for(const k of ["investor_reported","dossier","decision","decision_record_date","region","municipality","settlement","reported_turbine_count","reported_capacity_mw","count_basis","capacity_basis","legal_effect_note","procedure_note","latest_recheck_note"])field(projectBox,k,p[k]);
   const features=db.geometries.filter(f=>f.properties.project_id===id);
   if(!features.length)projectBox.append(loc("small","Няма потвърдена геометрия; записът остава само в базата.","No verified geometry; record remains in the catalogue only."));
   else {const zoom=loc("button","Приближи до проекта","Zoom to project");zoom.type="button";zoom.onclick=()=>{
    for(const f of features)checks.get(f.properties.layer).cb.checked=true;
    applyFilter();const bounds=new root.maplibregl.LngLatBounds();const visit=c=>{if(typeof c[0]==="number")bounds.extend(c);else for(const v of c)visit(v);};for(const f of features)visit(f.geometry.coordinates);m.fitBounds(bounds,{padding:50,maxZoom:14});
   };projectBox.append(zoom);}
   const srcs=new Set(p.source_urls||[]),sourceById=new Map(db.source_records.map(x=>[x.source_id,x.url]));for(const l of db.project_source_links)if(l.project_id===id&&sourceById.has(l.source_id))srcs.add(sourceById.get(l.source_id));
   const refs=node("details");refs.open=true;refs.append(loc("summary","Източници и документи","Sources and documents"));for(const s of srcs)link(refs,s);projectBox.append(refs);
   const proc=node("details");proc.append(loc("summary","История на процедурите","Procedure history"));for(const row of db.procedures.filter(x=>x.project_id===id)){const div=node("div");div.style.cssText="border-top:1px solid #8885;padding:6px 0";div.append(node("strong",[row.decision,row.record_date,row.dossier].filter(Boolean).join(" · ")||row.procedure_id));if(row.observation)div.append(node("div",row.observation));link(div,row.source_url);proc.append(div);}projectBox.append(proc);
   const review=node("details");review.append(loc("summary","Връзки, декларации и проверки (25.12.2026)","Relations, declarations and checks (25 Dec 2026)"));
   for(const x of db.project_relations.filter(x=>x.project_id===id||x.related_project_id===id))field(review,"relation",x);
   for(const x of db.qa_issues.filter(x=>x.project_id===id))field(review,"issue",x);
   for(const x of db.parcel_declarations.filter(x=>x.project_id===id))line(review,"Деклариран имот","Declared parcel",x.declared_id+" · "+x.match_indicator);
   projectBox.append(review);allFields(projectBox,p,"Всички атрибути на проекта","All project attributes");if(one.checked)applyFilter();
  }
  function refreshResults(){
   if(!db)return;const q=search.value.trim().toLocaleLowerCase(),items=db.projects.filter(p=>!q||[p.project_id,p.name,p.investor_reported,p.dossier,p.decision,p.region,p.municipality,p.settlement,...(p.registry_lot_ids||[]),...(p.declared_parcel_ids||[])].some(v=>String(v??"").toLocaleLowerCase().includes(q)));
   results.replaceChildren();for(const p of items){const o=node("option",p.project_id+" · "+p.name);o.value=p.project_id;results.append(o);}results.selectedIndex=-1;if(items.some(x=>x.project_id===selected))results.value=selected;
   local(resultCount,items.length+" от 100 записа",items.length+" of 100 records");
  }
  function followupList(){
   pendList.replaceChildren();for(const x of db.followup){const row=node("div");row.style.cssText="border-top:1px solid #8885;padding:5px 0";row.append(node("strong",[x.name,x.dossier,x.decision,x.lot].filter(Boolean).join(" · ")));
    const category={terminated:["Прекратена преписка","Terminated dossier"],historical_eo:["Историческа ЕО","Historical SEA"],related_eo:["Свързана ЕО","Related SEA"],small_scale:["Малък проект за проверка","Small-scale proposal to verify"]}[x.category]||[x.category,x.category];row.append(loc("div",...category));link(row,x.url);pendList.append(row);
   }
  }
  async function load(){
   if(disposed||loading||!auth())return;loading=true;say("Зареждане на базата от регистрите…","Loading the register database…");
   try{
    if(!db){const r=await remote.load(auth());if(disposed||!auth())return;db=r.data;meta=r.manifest;lookup=new Map(db.projects.map(p=>[p.project_id,p]));featureById=new Map(db.geometries.map(f=>[f.id,f]));followupList();}
    if(disposed||!toggle.checked)return;ui.hidden=false;ui.style.display="grid";for(const [k,{text}] of checks){const v=REGISTRY_CLASSES[k],n=meta.geometry_counts[k];local(text,v[0]+" · "+n,v[1]+" · "+n);}refreshResults();applyFilter();
   }catch(e){if(!disposed){if(e.status===401){onExpired();return;}say("Базата временно не е достъпна или ключът няма право за четене.","The database is temporarily unavailable or the token lacks read access.");}}
   finally{loading=false;}
  }
  function mapPopup(hits,xy){
   closePopup();const content=node("div");content.dataset.i18n="";content.style.cssText="width:min(310px,73vw);max-height:57vh;overflow:auto;display:grid;gap:6px;overflow-wrap:anywhere";
   const area=node("div");area.style.cssText="display:grid;gap:5px";
   function render(f){area.replaceChildren();const p=f.properties,project=lookup.get(p.project_id),klass=REGISTRY_CLASSES[p.layer];area.append(node("strong",project.name),loc("small",klass[0],klass[1]));statusLine(area,p.procedural_status||project.observed_procedure_status);
    for(const k of ["parcel_id","position_id","turbine_id","geometry_role","quality_class","quality_note","source_snapshot_date"])field(area,k,p[k]);
    area.append(loc("small",f.geometry.type==="Point"?"Позиция от документ; не потвърждава изграден ВГ.":"Обхват на имот; не е точка на ВГ.",f.geometry.type==="Point"?"Document position; not proof of a built turbine.":"Parcel scope; not a turbine position."));
    link(area,p.source||p.document_source);const detailsBtn=loc("button","Отвори проекта в базата","Open project in database");detailsBtn.type="button";detailsBtn.onclick=()=>{const drawer=document.getElementById("leftui");if(drawer&&!drawer.classList.contains("panelopen"))document.getElementById("menubtn")?.click();const group=document.getElementById("veThemeAccordion-energy");if(group?.getAttribute("aria-expanded")==="false")group.click();details.open=true;showProject(project.project_id);results.value=project.project_id;try{section.scrollIntoView({block:"nearest"});}catch(_){};};area.append(detailsBtn);
    allFields(area,p,"Всички атрибути на геометрията","All geometry attributes");}
   if(hits.length>1){const sel=node("select");for(const f of hits){const o=node("option",lookup.get(f.properties.project_id).name+" · "+(f.properties.parcel_id||f.properties.position_id||f.id));o.value=f.id;sel.append(o);}sel.onchange=()=>render(featureById.get(sel.value));content.append(loc("small","Припокриващи се записи","Overlapping records"),sel);}
   content.append(area);render(hits[0]);const box=new root.maplibregl.Popup({closeButton:true,closeOnClick:false,maxWidth:"350px"});popup=box;box.setLngLat(xy).setDOMContent(content).addTo(m);box.on("close",()=>{if(popup===box)popup=null;});
  }
  const canvas=m.getCanvas?.(),container=m.getCanvasContainer?.();
  function click(e){
   if(disposed||!db||!toggle.checked||!auth()||e.target!==canvas||root.wxRulerOn||root.wxAreaMode||e.defaultPrevented)return;
   try{const b=canvas.getBoundingClientRect(),pt=[e.clientX-b.left,e.clientY-b.top],layers=[REGISTRY_POINT,REGISTRY_FILL,REGISTRY_LINE].filter(id=>m.getLayer(id));if(!layers.length)return;
    const ids=[...new Set(m.queryRenderedFeatures(pt,{layers}).map(r=>r.properties?.feature_id))],hits=ids.map(id=>featureById.get(id)).filter(Boolean);if(!hits.length)return;const ll=m.unproject(pt);e.preventDefault();e.stopImmediatePropagation();mapPopup(hits,[ll.lng,ll.lat]);
   }catch(_){}
  }
  container?.addEventListener("click",click,true);
  const style=()=>{try{ensure();}catch(_){}};m.on("style.load",style);
  search.oninput=refreshResults;results.onchange=()=>{if(results.value)showProject(results.value);};
  toggle.onchange=()=>{if(toggle.checked)load();else{removeLayers();ui.hidden=true;ui.style.display="none";}};
  exportBtn.onclick=async()=>{if(!db||disposed||!auth())return;exportBtn.disabled=true;try{
   const supplement={};for(const key of ["geometry_evidence","parcel_match_audit","geometry_index"])supplement[key]=await remote.table(meta,key,auth());
   if(disposed||!auth())return;const blob=new Blob([JSON.stringify({manifest:meta,...db,...supplement},null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=node("a");a.href=url;a.download="Via-Eolica-register-database-2026-12-29.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
  }catch(e){if(!disposed)say("Експортът не е потвърден.","Export was not confirmed.");}finally{exportBtn.disabled=false;}};
  return {ownsClick(point){if(!db||!toggle.checked||!auth())return false;try{const layers=[REGISTRY_POINT,REGISTRY_FILL,REGISTRY_LINE].filter(id=>m.getLayer(id));return layers.length>0&&m.queryRenderedFeatures(point,{layers}).some(f=>featureById.has(f.properties?.feature_id));}catch(_){return false;}},reset(){toggle.checked=false;toggle.onchange();},dispose(){disposed=true;abort.abort();removeLayers();db=null;meta=null;lookup.clear();featureById.clear();observer.disconnect();container?.removeEventListener("click",click,true);m.off?.("style.load",style);section.remove();bindings.clear();}};
 }

 // V20 read-only private display. Only invoked after authentication by mount().
 const V20_BRANCH="064af1f5db5cd720976dfe5525501856840b172f";
 const V20_SOURCE="ve-private-register-v20";
 const V20_TYPES=["hull","parcel","associated_parcel","position","centroid","reference"];
 const V20_PERIODS={historical:["До 2020 г. (НПДЕВИ)","Through 2020 (NREAP)","#d97706"],new:["От 2021 г.","From 2021","#2563eb"],unknown:["Неустановена година","Year unknown","#78716c"]};
 const V20_COLORS=["match",["get","period"],"historical","#d97706","new","#2563eb","#78716c"];
 function v20Manifest(m){
  if(m?.schema!=="via-eolica-private-register-v20-map"||m.private_only!==true||m.source_version!=="V20-100pct-COVERAGE"||m.dossier_count!==1199||!Number.isInteger(m.project_record_count)||!m.tables)throw new ParcelError("invalid");
  const names=new Set();for(const k of ["projects","geometries"]){
   if(!Array.isArray(m.tables[k])||!m.tables[k].length)throw new ParcelError("invalid");
   for(const e of m.tables[k]){if(!new RegExp("^"+k+"-[0-9]{2}\\.json$").test(e.path)||names.has(e.path)||!Number.isInteger(e.bytes)||e.bytes<=0||e.bytes>750000||!Number.isInteger(e.count)||e.count<=0||!/^[a-f0-9]{64}$/.test(e.sha256))throw new ParcelError("invalid");names.add(e.path);}
  }return m;
 }
 function v20Validate(m,projects,features){
  v20Manifest(m);if(projects.length!==m.project_record_count)throw new ParcelError("invalid");
  const ids=new Map(),lots=new Set(),shown=new Set(),fid=new Set(),counts={};
  for(const p of projects){if(typeof p.id!=="string"||ids.has(p.id)||!Object.hasOwn(V20_PERIODS,p.period)||!Array.isArray(p.lots)||!Array.isArray(p.documents)||!Array.isArray(p.dossiers))throw new ParcelError("invalid");
   ids.set(p.id,p);for(const l of p.lots){if(!Number.isInteger(l)||lots.has(l))throw new ParcelError("invalid");lots.add(l);}
  }
  for(const f of features){const p=f.properties;if(f.type!=="Feature"||typeof f.id!=="string"||fid.has(f.id)||!ids.has(p?.project_id)||p.period!==ids.get(p.project_id).period||!V20_TYPES.includes(p.kind))throw new ParcelError("invalid");
   if(["position","centroid","reference"].includes(p.kind)?!isPoint(f.geometry):!validGeometry(f.geometry))throw new ParcelError("invalid");
   fid.add(f.id);shown.add(p.project_id);counts[p.kind]=(counts[p.kind]||0)+1;
  }
  if(lots.size!==m.dossier_count||shown.size!==ids.size||V20_TYPES.some(k=>(counts[k]||0)!==(m.feature_counts[k]||0)))throw new ParcelError("invalid");
  return {projects,features};
 }
 function v20Remote(fetcher){
  async function file(path,token,expected){
   if(!token||!/^(?:manifest|(?:projects|geometries)-\d{2})\.json$/.test(path))throw new ParcelError("permission");
   const u=API+"/repos/"+REPO+"/contents/"+path+"?ref="+encodeURIComponent(V20_BRANCH);
   const r=await fetcher(u,{cache:"no-store",redirect:"error",headers:{Accept:"application/vnd.github.object+json",Authorization:"Bearer "+token}});
   if(!r.ok)throw new ParcelError(r.status===401||r.status===403||r.status===404?"permission":"network",r.status,"registry-v20");
   const e=await r.json();if(e.type!=="file"||e.encoding!=="base64"||typeof e.content!=="string"||e.size>750000)throw new ParcelError("invalid");
   const content=decode(e.content),bytes=new TextEncoder().encode(content);
   if(bytes.length!==e.size||expected&&bytes.length!==expected.bytes)throw new ParcelError("invalid");
   if(expected){
    if(!root.crypto?.subtle)throw new ParcelError("invalid");
    const a=await root.crypto.subtle.digest("SHA-256",bytes),h=Array.from(new Uint8Array(a),v=>v.toString(16).padStart(2,"0")).join("");
    if(h!==expected.sha256)throw new ParcelError("invalid");
   }const result=JSON.parse(content);if(expected&&(!Array.isArray(result)||result.length!==expected.count))throw new ParcelError("invalid");return result;
  }
  async function load(token){const m=v20Manifest(await file("manifest.json",token));const result={};for(const k of ["projects","geometries"]){const parts=[];for(let i=0;i<m.tables[k].length;i+=3)parts.push(...await Promise.all(m.tables[k].slice(i,i+3).map(e=>file(e.path,token,e))));result[k]=parts.flat();}return {manifest:m,...v20Validate(m,result.projects,result.geometries)};}
  return {load};
 }
 function mountPrivateRegistry(m,host,auth,onExpired){
  const node=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;};
  const abort=new AbortController(),remote=v20Remote((url,options)=>root.fetch(url,{...options,signal:abort.signal}));
  const route=()=>new URLSearchParams(root.location.search).get("private")==="1"&&!root.VeShareCodec?.hasShare?.(root.location)&&!root.ST?.shared;
  const en=()=>document.documentElement.lang.toLowerCase().startsWith("en"),tx=(bg,eng)=>en()?eng:bg;
  const bindings=new Map();function local(el,bg,eng){bindings.set(el,[bg,eng]);el.textContent=tx(bg,eng);return el;}const loc=(tag,bg,eng)=>local(node(tag),bg,eng);
  let db=null,popup=null,disposed=false,loading=false,selected="",lookup=new Map(),selectedHit=null,popupBody=null;
  const section=node("section");section.className="psec";section.id="veRegistryDatabasePanel";section.dataset.i18n="";
  const details=node("details");details.append(loc("summary","Вятърни проекти от регистрите · V20","Wind projects from registers · V20"));section.append(details);host.append(section);
  const toggle=node("input");toggle.type="checkbox";toggle.id="veRegistryDatabaseToggle";const label=node("label");label.append(toggle,loc("span"," Покажи вятърните проекти"," Show wind projects"));details.append(label);
  const status=node("small");status.setAttribute("role","status");details.append(status);const say=(bg,eng)=>local(status,bg,eng);say("Зарежда се само след включване.","Loads only when enabled.");
  const ui=node("div");ui.style.cssText="display:none;gap:7px;margin:8px 0";details.append(ui);
  const periodChecks={},typeChecks={};
  function check(parent,group,k,bg,eng,color,symbol){const row=node("label"),cb=node("input"),sw=node("span");cb.type="checkbox";cb.checked=true;sw.textContent=symbol||"■";sw.style.color=color||"currentColor";row.style.cssText="display:flex;align-items:center;gap:5px";row.append(cb,sw,loc("span",bg,eng));parent.append(row);group[k]=cb;cb.onchange=apply;}
  for(const [k,a] of Object.entries(V20_PERIODS))if(k!=="unknown")check(ui,periodChecks,k,a[0],a[1],a[2],"■");
  const ongoing=node("input");ongoing.type="checkbox";ongoing.id="veRegistryHistoricalOngoing";const og=node("label");og.append(ongoing,loc("span"," Само исторически с текуща процедура според регистъра"," Historical ongoing according to the register only"));ui.append(og);ongoing.onchange=apply;
  const geom=node("div");geom.style.cssText="display:grid;gap:3px;border-top:1px solid #8885;padding-top:5px";ui.append(geom);
  check(geom,typeChecks,"hull","Обхват на проекта (convex hull)","Project extent (convex hull)",null,"□");
  check(geom,typeChecks,"parcel","Имоти по документи","Documented parcels",null,"▧");
  check(geom,typeChecks,"point","Позиции на ВГ / центроиди","Turbine positions / centroids",null,"●");
  ui.append(loc("small","● документална позиция · ○ центроид · ◉ ориентир; прекъснат контур – свързан имот","● documented position · ○ centroid · ◉ reference; dashed outline – associated parcel"));
  const search=node("input");search.type="search";search.style.width="100%";search.id="veRegistryProjectSearch";const sl=loc("label","Търси проект, възложител или преписка","Find project, investor or dossier");sl.htmlFor=search.id;ui.append(sl,search);
  const results=node("select");results.size=5;results.id="veRegistryProjectResults";results.style.width="100%";ui.append(results);
  const only=node("input");only.type="checkbox";only.id="veRegistryOnlySelected";const oln=node("label");oln.append(only,loc("span"," Само избраният проект"," Selected project only"));ui.append(oln);only.onchange=apply;
  const box=node("div");box.style.cssText="display:grid;gap:6px;max-height:48vh;overflow:auto;overflow-wrap:anywhere";ui.append(box);
  const typeKey=k=>["position","centroid","reference"].includes(k)?"point":k==="associated_parcel"?"parcel":k;
  const visible=()=>db?.features.filter(f=>(periodChecks[f.properties.period]?.checked??true)&&typeChecks[typeKey(f.properties.kind)]?.checked&&(!only.checked||!selected||f.properties.project_id===selected)&&(!ongoing.checked||f.properties.period==="historical"&&String(lookup.get(f.properties.project_id)?.registry_status||"").includes("Текуща на Етап")))||[];
  const sourceData=()=>({type:"FeatureCollection",features:visible()});
  const ids=["hull-fill","hull-line","parcel-fill","parcel-line","associated-line","position","centroid","reference"].map(k=>V20_SOURCE+"-"+k);
  function closePopup(){const old=popup;popup=null;popupBody=null;selectedHit=null;old?.remove();}
  function remove(){closePopup();for(const id of ids.slice().reverse())if(m.getLayer(id))m.removeLayer(id);if(m.getSource(V20_SOURCE))m.removeSource(V20_SOURCE);}
  function ensure(){
   if(disposed||!route()||!auth()||!db||!toggle.checked)return;
   if(!m.getSource(V20_SOURCE))m.addSource(V20_SOURCE,{type:"geojson",data:sourceData(),tolerance:0,maxzoom:18});
   const before=m.getStyle()?.layers?.find(l=>l.type==="symbol")?.id;
   const add=(i,type,kind,paint)=>{if(!m.getLayer(ids[i]))m.addLayer({id:ids[i],type,source:V20_SOURCE,filter:["==",["get","kind"],kind],paint},before);};
   add(0,"fill","hull",{"fill-color":V20_COLORS,"fill-opacity":0.04});
   add(1,"line","hull",{"line-color":V20_COLORS,"line-width":2.2});
   add(2,"fill","parcel",{"fill-color":V20_COLORS,"fill-opacity":0.25});
   add(3,"line","parcel",{"line-color":V20_COLORS,"line-width":1.1});
   add(4,"line","associated_parcel",{"line-color":V20_COLORS,"line-width":1.5,"line-dasharray":[2,1.3]});
   const rad=["interpolate",["linear"],["zoom"],5,2.4,11,4,16,6];
   add(5,"circle","position",{"circle-color":V20_COLORS,"circle-radius":rad,"circle-stroke-color":"#fff","circle-stroke-width":1});
   add(6,"circle","centroid",{"circle-color":"#fff","circle-opacity":0.3,"circle-radius":rad,"circle-stroke-color":V20_COLORS,"circle-stroke-width":1.8});
   add(7,"circle","reference",{"circle-color":"#888","circle-opacity":0.75,"circle-radius":3.3,"circle-stroke-color":"#fff","circle-stroke-width":1.4});
  }
  function apply(){if(!db||!toggle.checked)return;closePopup();ensure();m.getSource(V20_SOURCE)?.setData(sourceData());say(db.manifest.dossier_count+" досиета · "+visible().length+" видими обекта",db.manifest.dossier_count+" dossiers · "+visible().length+" visible features");}
  const legal={unverified:["Непотвърден правен статус","Legal status not confirmed"],terminated_registry:["Прекратена според регистъра","Terminated according to register"],loss_review:["Има документи за проверка на правното действие; изходът не е потвърден","Legal-effect review documents exist; outcome not confirmed"],loss_confirmed:["Загубило правно действие (публикувана справка на РИОСВ)","Legal effect lost (published RIEW report)"]};
  const linkTypes={legal:["Правен акт / контрол","Legal act / review"],decision:["Решения","Decisions"],notification:["Уведомления","Notifications"],screening:["Информация за преценяване","Screening information"],eia:["Документи по ОВОС","EIA documents"],aa:["Документи по ОСВ","Appropriate assessment documents"]};
  const yearBasis={notification:["уведомление","notification"],dossier:["номер на досие","dossier number"],decision:["дата на решение","decision date"]};
  function anchor(url,caption){try{const u=new URL(url);if(!["https:","http:"].includes(u.protocol))return null;const a=node("a",caption||u.hostname);a.href=u.href;a.target="_blank";a.rel="noopener noreferrer";a.style.cssText="display:block;overflow-wrap:anywhere";return a;}catch(_){return null;}}
  function addlink(parent,url,caption){const a=anchor(url,caption);if(a)parent.append(a);}
  function trName(v){if(!en()||!v)return v;const map={"А":"A","Б":"B","В":"V","Г":"G","Д":"D","Е":"E","Ж":"Zh","З":"Z","И":"I","Й":"Y","К":"K","Л":"L","М":"M","Н":"N","О":"O","П":"P","Р":"R","С":"S","Т":"T","У":"U","Ф":"F","Х":"H","Ц":"Ts","Ч":"Ch","Ш":"Sh","Щ":"Sht","Ъ":"A","Ь":"Y","Ю":"Yu","Я":"Ya"};return String(v).replace(/[А-Яа-я]/g,c=>{const t=map[c.toUpperCase()]||c;return c===c.toUpperCase()?t:t.toLowerCase();});}
  function showData(parent,p,kind=null){
   parent.replaceChildren();const h=node("strong",p.name||p.dossier||p.id);h.style.cssText="font-size:15px;line-height:1.3";parent.append(h);const badge=loc("div",...V20_PERIODS[p.period].slice(0,2));badge.style.cssText="font-weight:600;color:"+V20_PERIODS[p.period][2];parent.append(badge);
   if(kind==="centroid")parent.append(loc("small","Центроид на имот – не позиция на ВГ.","Parcel centroid – not a turbine position."));
   if(kind==="reference")parent.append(loc("small","Географски ориентир – без потвърден проектен имот или позиция.","Geographic reference – no confirmed project parcel or position."));
   if(kind==="associated_parcel")parent.append(loc("small","Документално свързан имот; историческата граница не е удостоверена.","Document-linked parcel; historical boundary not certified."));
   const table=node("table");table.style.cssText="border-collapse:collapse;width:100%;font-size:12px;line-height:1.35";
   const row=(bg,eng,val)=>{const tr=node("tr"),th=loc("th",bg,eng),td=node("td",val==null||val===""?"—":String(val).replace(/^до /,en()?"up to ":"до "));th.style.cssText="text-align:left;vertical-align:top;font-weight:600;width:41%;padding:5px 5px 5px 0;border-bottom:1px solid #8884";td.style.cssText="text-align:left;vertical-align:top;padding:5px 0;border-bottom:1px solid #8884";tr.append(th,td);table.append(tr);};
   const perText=p.year?String(p.year)+(p.year_basis&&yearBasis[p.year_basis]?" · "+tx(...yearBasis[p.year_basis]):""):"—";
   row("Възложител","Investor",p.investor);row("Област / община","Province / municipality",[trName(p.region),trName(p.municipality)].filter(Boolean).join(" / "));row("Землища","Settlements",trName(p.settlement));row("Година","Year",perText);row("Брой ВГ (по документи)","Turbines (documented)",p.turbines);row("Обща мощност, MW","Total capacity, MW",p.capacity_mw);row("Макс. височина, m","Max. height, m",p.tip_height_m);row("Диаметър на ротора, m","Rotor diameter, m",p.rotor_diameter_m);row("Нанесени имоти","Mapped parcels",p.parcel_count);row("Компетентен орган","Competent authority",p.authority);
   const reg=p.registry_status||"—";row("Статус според регистъра (30.12.2026)","Register status (30 Dec 2026)",en()?reg.replace(/Текуща на Етап/g,"Ongoing at stage").replace(/Приключила с решение/g,"Concluded by decision").replace(/Прекратена с решение/g,"Terminated by decision").replace(/Преценяване/g,"Screening").replace(/Уведомяване/g,"Notification").replace(/Контрол/g,"Control").replace(/Консултации/g,"Consultations").replace(/Обществено обсъждане/g,"Public hearing").replace(/Оценяване/g,"Assessment").replace(/Решение/g,"Decision"):reg);
   row("Установен правен статус","Established legal status",tx(...(legal[p.legal_status]||legal.unverified)));row("Решение","Decision",[p.decision,p.decision_date].filter(Boolean).join(" · "));if(p.legal_act)row("Относим акт","Relevant act",[p.legal_act,p.legal_act_date].filter(Boolean).join(" · "));parent.append(table);
   parent.append(loc("strong","Досиета и документи","Dossiers and documents"));
   for(let i=0;i<p.dossiers.length;i++)addlink(parent,p.dossiers[i],tx("Досие в регистъра","Register dossier")+(p.dossiers.length>1?" "+(i+1):""));
   for(const [k,labels] of Object.entries(linkTypes)){const list=p.documents.filter(d=>d.type===k);if(!list.length)continue;const d=node("details");d.open=k==="legal"||k==="decision";d.append(loc("summary",labels[0]+" ("+list.length+")",labels[1]+" ("+list.length+")"));for(const r of list)addlink(d,r.url,r.name);parent.append(d);}
  }
  function refreshLang(){for(const [el,pair] of bindings){if(el.isConnected)el.textContent=tx(...pair);else bindings.delete(el);}if(selected&&lookup.has(selected))showData(box,lookup.get(selected));if(popupBody&&selectedHit)showData(popupBody,lookup.get(selectedHit.project_id),selectedHit.kind);}
  const observer=new MutationObserver(refreshLang);observer.observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
  function refreshResults(){if(!db)return;const q=search.value.toLocaleLowerCase().trim();results.replaceChildren();for(const p of db.projects.filter(p=>!q||[p.id,p.name,p.investor,p.dossier,p.region,p.municipality,p.settlement,...p.lots].some(x=>String(x??"").toLocaleLowerCase().includes(q)))){const o=node("option",p.name||p.dossier||p.id);o.value=p.id;results.append(o);}results.selectedIndex=-1;if(selected)results.value=selected;}
  function zoom(p){const fc=db.features.filter(f=>f.properties.project_id===p.id);if(!fc.length)return;const b=new root.maplibregl.LngLatBounds();function visit(x){if(typeof x[0]==="number")b.extend(x);else for(const c of x)visit(c);}for(const f of fc)visit(f.geometry.coordinates);m.fitBounds(b,{padding:50,maxZoom:14});}
  search.oninput=refreshResults;results.onchange=()=>{const p=lookup.get(results.value);if(!p)return;selected=p.id;showData(box,p);if(only.checked)apply();zoom(p);};
  async function load(){if(disposed||loading||!route()||!auth())return;loading=true;say("Зареждане на V20…","Loading V20…");const t=auth();
   try{if(!db){const r=await remote.load(t);if(disposed||!route()||t!==auth())return;db=r;lookup=new Map(db.projects.map(p=>[p.id,p]));if(db.manifest.period_counts.unknown&&!periodChecks.unknown)check(ui,periodChecks,"unknown",...V20_PERIODS.unknown,"■");}
    if(!toggle.checked)return;ui.style.display="grid";refreshResults();apply();
   }catch(e){if(!disposed){if(e.status===401){onExpired();return;}say("V20 не е достъпна или ключът няма право за четене.","V20 unavailable or token lacks read access.");}}
   finally{loading=false;}
  }
  toggle.onchange=()=>{if(toggle.checked)load();else{remove();ui.style.display="none";}};
  function mapPopup(hits,xy){closePopup();const content=node("div");content.dataset.i18n="";content.style.cssText="width:min(330px,75vw);max-height:60vh;overflow:auto;display:grid;gap:7px;overflow-wrap:anywhere";const area=node("div");area.style.cssText="display:grid;gap:6px";popupBody=area;
   function render(h){selectedHit=h;showData(area,lookup.get(h.project_id),h.kind);}
   if(hits.length>1){const sel=node("select");sel.style.width="100%";for(const h of hits){const o=node("option",lookup.get(h.project_id).name||h.project_id);o.value=h.project_id;sel.append(o);}sel.onchange=()=>render(hits.find(h=>h.project_id===sel.value));content.append(loc("small","Припокриващи се проекти","Overlapping projects"),sel);}
   content.append(area);render(hits[0]);const p=new root.maplibregl.Popup({closeButton:true,closeOnClick:false,maxWidth:"370px"});popup=p;p.setLngLat(xy).setDOMContent(content).addTo(m);p.on("close",()=>{if(popup===p){popup=null;popupBody=null;selectedHit=null;}});
  }
  function hits(point){if(!db||!route()||!auth()||!toggle.checked)return [];const layers=ids.filter(id=>m.getLayer(id));if(!layers.length)return [];const rs=m.queryRenderedFeatures(point,{layers});const order={position:1,centroid:2,reference:3,parcel:4,associated_parcel:5,hull:6};const sorted=rs.map(f=>f.properties).filter(p=>lookup.has(p?.project_id)).sort((a,b)=>order[a.kind]-order[b.kind]);return [...new Map(sorted.slice().reverse().map(p=>[p.project_id,p])).values()].sort((a,b)=>order[a.kind]-order[b.kind]);}
  const canvas=m.getCanvas?.(),container=m.getCanvasContainer?.();
  function click(e){if(disposed||e.target!==canvas||root.wxRulerOn||root.wxAreaMode||e.defaultPrevented)return;try{const b=canvas.getBoundingClientRect(),pt=[e.clientX-b.left,e.clientY-b.top],hs=hits(pt);if(!hs.length)return;const ll=m.unproject(pt);e.preventDefault();e.stopImmediatePropagation();mapPopup(hs,[ll.lng,ll.lat]);}catch(_){}}
  container?.addEventListener("click",click,true);const style=()=>{try{ensure();}catch(_){}};m.on("style.load",style);
  return {ownsClick(point){try{return hits(point).length>0;}catch(_){return false;}},reset(){toggle.checked=false;toggle.onchange();},dispose(){disposed=true;abort.abort();remove();observer.disconnect();container?.removeEventListener("click",click,true);m.off?.("style.load",style);section.remove();bindings.clear();lookup.clear();db=null;}};
 }

if(typeof module==="object"&&module.exports){module.exports={CATEGORIES,mirrorSha,validGeometry,makeRecord,validateCollection,replace,replaceMany,at,signature,remote,publicReader,encode,decode,BRANCH,FILE,OWNER,REPO,PUBLIC_REPO,MAX_BYTES,HISTORY_BRANCH,HISTORY_SEED,HISTORY_FIELDS,investorKey,investorColor,validHistoryFeature,validateHistoryEdits,historyView,makeManualHistoryFeature,historyChange,historyRemote,histSig,REGISTRY_SEED,REGISTRY_CLASSES,REG_TABLES,registryMan,validateRegistryData,registryRemote,V20_BRANCH,v20Manifest,v20Validate,v20Remote,mountPrivateRegistry};return;}
const MSG={
 invalid:"Невалидни данни в слоя. Записването е спряно.",
 geometry:"Липсва проверена оригинална геометрия на имота.",
 network:"Слоят временно не е достъпен. Опитайте отново.",
 permission:"Няма разрешение за достъп или ключът е изтекъл.",
 token:"Използвайте ограничен GitHub ключ (fine-grained token).",
 classic:"Classic ключът не се приема, защото може да даде достъп до други хранилища. Използвайте fine-grained ключ.",
 expired:"GitHub отхвърли ключа (HTTP 401). Проверете дали е копиран целият и дали е валиден.",
 identityDenied:"GitHub отказа проверката на профила (HTTP 403). Проверете ключа и акаунта си.",
 missingRepo:"GitHub не намира слоя (HTTP 404). Изберете Resource owner: ladenspark-beep и хранилище Via-Eolica.",
 readDenied:"GitHub отказа четене (HTTP 403). Проверете дали ключът е за ladenspark-beep/Via-Eolica с Contents: Read and write.",
 writeDenied:"GitHub отказа запис. Ключът трябва да е за ladenspark-beep/Via-Eolica с Contents: Read and write. Избраните имоти не са записани.",
 authorizeDenied:"Ключът няма право за запис в ladenspark-beep/Via-Eolica. Проверете разрешението Contents: Read and write.",
 rate:"Достигнат е временен лимит на GitHub. Изчакайте и опитайте отново.",
 unconfirmed:"Записът не е потвърден. Проверете слоя и опитайте отново.",
 owner:"Ключът не е на собственика на Via Eolica.",
 changed:"Имотът е променен от друго устройство. Последните данни са заредени; изберете отново.",
 conflict:"Едновременен запис. Опитайте отново.",
 size:"Достигнат е лимитът на файла. Не е записано нищо.",
 boxInactive:"Включете кадастралния слой и изберете видимите класове.",
 boxZoom:"Приближете до оригиналните кадастрални граници за правоъгълна селекция.",
 boxLoading:"Изчакайте зареждането на оригиналните кадастрални имоти.",
 boxEmpty:"В правоъгълника няма видими кадастрални имоти.",
 boxTooMany:"Прекалено много имоти за един запис. Начертайте по-малък правоъгълник.",
 boxChanged:"Кадастралният изглед е променен. Направете нова селекция."

};
const node=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;};
// One tick per category; they only filter the single parcel layer on the map.
function categoryToggles(keys,onChange){
 const hidden=new Set(),boxes=new Map(),element=node("div");element.style.cssText="display:grid;gap:2px;margin:8px 0";
 for(const key of keys){
  const info=CATEGORIES[key],row=node("label"),box=node("input"),sw=node("span");
  row.style.cssText="display:flex;align-items:center;gap:6px;min-height:28px";box.type="checkbox";box.id="veWindParcelsCategory-"+key;box.checked=true;box.dataset.category=key;
  box.onchange=()=>{if(box.checked)hidden.delete(key);else hidden.add(key);onChange();};
  sw.style.cssText="display:inline-block;width:15px;height:12px;flex-shrink:0;border:1px solid "+info.color+";background:"+info.color;sw.setAttribute("aria-hidden","true");
  row.append(box,sw,node("span",info.bg));element.append(row);boxes.set(key,box);
 }
 const visible=()=>keys.filter(key=>!hidden.has(key));
 return {element,visible,isHidden:key=>hidden.has(key),
  filter:()=>["in",["get","wind_status"],["literal",visible()]],
  show(key){if(!hidden.delete(key))return;boxes.get(key).checked=true;onChange();}};
}
// Public UI has no password field, editor controls, selection or write path.
function mountPublic(m,host){
 if(root.veWindParcels)return root.veWindParcels;
 let collection=blank(),commit=null,loaded=false,loading=false,lastAttempt=0;
 const reader=publicReader((...args)=>root.fetch(...args));
 const section=node("section");section.className="psec";section.id="veWindParcelsPanel";
 const details=node("details");details.append(node("summary",TITLE));section.append(details);
 const toggle=node("input");toggle.type="checkbox";toggle.id="veWindParcelsToggle";toggle.checked=true;
 const label=node("label");label.style.cssText="display:flex;align-items:center;gap:6px;margin:6px 0";label.append(toggle,node("span","Покажи класифицираните имоти"));details.append(label);
 const categories=categoryToggles(Object.keys(CATEGORIES).filter(k=>k!=="review"),()=>applyVisibility());
 const legend=categories.element;
 const status=node("small");status.setAttribute("role","status");status.style.display="block";
 const note=node("small","Ръчно въведен статус във Via Eolica — не е официален атрибут на кадастъра.");note.style.display="block";details.append(legend,status,note);host.append(section);
 function applyVisibility(){
  for(const id of [FILL,LINE])if(m.getLayer(id)){m.setFilter(id,categories.filter());m.setLayoutProperty(id,"visibility",loaded&&toggle.checked?"visible":"none");}
  root.veRefreshMapLegend?.();
 }
 function ensure(){
  if(!loaded)return;
  if(!m.getSource(SOURCE))m.addSource(SOURCE,{type:"geojson",data:collection,tolerance:0,maxzoom:18,attribution:"Via Eolica · АГКК / КАИС"});
  const paint=["match",["get","wind_status"],...Object.entries(CATEGORIES).flatMap(([k,v])=>[k,v.color]),"#808080"];
  const before=m.getStyle()?.layers?.find(l=>l.id.startsWith("wxnat-")||l.id.startsWith("ve-wind-")&&!l.id.startsWith(SOURCE)||l.type==="symbol")?.id;
  if(!m.getLayer(FILL))m.addLayer({id:FILL,type:"fill",source:SOURCE,layout:{visibility:"none"},paint:{"fill-color":paint,"fill-opacity":0.55}},before);
  if(!m.getLayer(LINE))m.addLayer({id:LINE,type:"line",source:SOURCE,layout:{visibility:"none"},paint:{"line-color":paint,"line-width":["interpolate",["linear"],["zoom"],0,0.5,12,1.3,18,2.2]}},before);
  applyVisibility();
 }
 async function reload(force=false){
  if(!toggle.checked||loading||(!force&&Date.now()-lastAttempt<30000))return;
  loading=true;lastAttempt=Date.now();if(!loaded)status.textContent="Зареждане на публичния слой…";
  try{
   const result=await reader.read(commit,loaded);
   if(result){collection=result.collection;commit=result.commit;loaded=true;try{ensure();m.getSource(SOURCE)?.setData(collection);}catch(_){}
    for(const popup of document.querySelectorAll(".ve-wind-parcels-public-popup")){const record=at(collection,popup.dataset.cadnum);if(record)popup.lastElementChild.textContent=CATEGORIES[record.properties.wind_status].bg;else popup.remove();}}
   status.textContent=result?.fallback?"Показани са последните достъпни данни.":"";
   root.veRefreshMapLegend?.();
  }catch(e){status.textContent=loaded?"Обновяването е временно недостъпно. Показани са последните заредени данни.":"Публичният слой временно не е достъпен.";}
  finally{loading=false;}
 }
 toggle.onchange=()=>{try{ensure();applyVisibility();}catch(_){}if(toggle.checked)reload(true);};
 const safeEnsure=()=>{try{ensure();}catch(_){}};
 m.on("style.load",safeEnsure);m.on("idle",()=>{if(!m.getLayer(FILL))safeEnsure();});
 root.veWindParcels={
  editor:false,
  hit(point){if(!loaded||!toggle.checked||!m.getLayer(FILL))return null;try{return m.queryRenderedFeatures(point,{layers:[FILL]})[0]||null;}catch(_){return null;}},
  isHit:f=>loaded&&toggle.checked&&(f?.layer?.id===FILL||f?.source===SOURCE),
  popupContent(id){if(!loaded||!toggle.checked)return null;const f=at(collection,id);if(!f||categories.isHidden(f.properties.wind_status))return null;const box=node("div");box.className="ve-wind-parcels-public-popup";box.dataset.cadnum=id;box.style.cssText="display:grid;gap:6px;border-top:1px solid #8885;margin:8px 0;padding-top:8px";box.append(node("strong","Статус във Via Eolica"),node("span",CATEGORIES[f.properties.wind_status].bg));return box;},
  reset(){toggle.checked=false;applyVisibility();},
  legend:()=>loaded&&toggle.checked&&categories.visible().length?{id:"wind-parcels",title:TITLE,entries:categories.visible().map(k=>({label:CATEGORIES[k].bg,background:CATEGORIES[k].color}))}:null
 };
 root.addEventListener("focus",()=>{if(!document.hidden)reload();});
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)reload();});
 root.setInterval(()=>{if(!document.hidden)reload();},PUBLIC_REFRESH_MS);
 reload(true);return root.veWindParcels;
}
function mount(m,host){
 // The private route opens the owner editor; public visitors have read-only access.
 if(new URLSearchParams(root.location.search).get("private")!=="1")return mountPublic(m,host);
 if(root.veWindParcels)return root.veWindParcels;
 let collection=blank(),sha=null,loaded=false,token="",saving=false,loading=false,authBusy=false,generation=0,historyEditor=null,registryEditor=null,birdGpsEditor=null;
 const service=remote((...args)=>root.fetch(...args)),listeners=new Set();
 const emit=()=>{for(const fn of [...listeners])fn();};
 const section=node("section");section.className="psec";section.id="veWindParcelsPanel";section.hidden=true;section.style.display="none";
 const details=node("details");details.open=true;details.append(node("summary",TITLE));section.append(details);
 const toggle=node("input");toggle.type="checkbox";toggle.id="veWindParcelsToggle";
 const toggleLabel=node("label");toggleLabel.style.cssText="display:flex;align-items:center;gap:6px;margin:6px 0";toggleLabel.append(toggle,node("span","Покажи класифицираните имоти"));details.append(toggleLabel);
 const categories=categoryToggles(Object.keys(CATEGORIES),()=>applyVisibility());
 const legend=categories.element;
 details.append(legend);
 const status=node("div","Зареждане на личния слой…");status.setAttribute("role","status");status.style.cssText="font-size:12px;overflow-wrap:anywhere;margin:5px 0";details.append(status);
 const syncStatus=node("small");syncStatus.setAttribute("role","status");syncStatus.style.cssText="display:block;margin:5px 0";details.append(syncStatus);
 const note=node("small","Ръчно въведен статус във Via Eolica — не е официален атрибут на кадастъра.");note.style.display="block";details.append(note);
 const buttons=node("div");buttons.style.cssText="display:flex;flex-wrap:wrap;gap:5px;margin:8px 0";
 const lockButton=node("button","Заключи редактирането");lockButton.type="button";
 const boxButton=node("button","Селекция с правоъгълник");boxButton.type="button";boxButton.id="veWindBoxSelect";buttons.append(boxButton,lockButton);
 const clickToggle=node("input");clickToggle.type="checkbox";clickToggle.id="veWindClickSelect";clickToggle.checked=true;
 const clickLabel=node("label");clickLabel.style.cssText="display:flex;align-items:center;gap:6px;margin:6px 0";clickLabel.append(clickToggle,node("span","Селекция с клик"));
 const multiToggle=node("input");multiToggle.type="checkbox";multiToggle.id="veWindMultiSelect";
 const multiLabel=node("label");multiLabel.style.cssText=clickLabel.style.cssText;multiLabel.append(multiToggle,node("span","Избиране на няколко с докосване"));
 details.append(clickLabel,multiLabel,node("small","Клик: избира един имот. Shift + клик: добавя или маха имот. Изключете селекцията с клик за балон с атрибути."),buttons);
 // Login lives outside the layer panel: even a visitor who discovers the private
 // link sees neither the private layer nor its legend, count or cadastral status.
 const modal=node("div");modal.id="vePrivateParcelLogin";modal.style.cssText="position:fixed;inset:0;z-index:2200;background:#0007;display:grid;place-items:center;padding:12px;box-sizing:border-box";
 const auth=node("section");auth.setAttribute("role","dialog");auth.setAttribute("aria-modal","true");auth.setAttribute("aria-label","Личен достъп");auth.style.cssText="background:var(--glass-bg,#fff);color:var(--fg,#17252d);border:1px solid var(--border,#bbb);border-radius:16px;box-shadow:0 6px 26px #0004;width:min(420px,100%);box-sizing:border-box;padding:16px;display:grid;gap:10px";
 const help=node("small","В GitHub изберете Resource owner: ladenspark-beep → Only select repositories → Via-Eolica. Разрешение Contents: Read and write. Ключът остава само в паметта на страницата.");
 const warning=node("small","Използвайте кратък срок и не споделяйте ключа.");warning.style.display="block";
 const href=node("a","Създай ограничен GitHub ключ");href.href="https://github.com/settings/personal-access-tokens/new?name=Via-Eolica+parcel+editor&target_name=ladenspark-beep&expires_in=30&contents=write";href.target="_blank";href.rel="noopener noreferrer";
 const password=node("input");password.type="password";password.autocomplete="off";password.spellcheck=false;password.placeholder="Ограничен GitHub ключ";password.setAttribute("aria-label","Ограничен GitHub ключ");password.style.cssText="width:100%;box-sizing:border-box";
 const unlockButton=node("button","Отключи редактирането"),cancelButton=node("button","Към публичната карта");unlockButton.type=cancelButton.type="button";
 const loginStatus=node("div");loginStatus.setAttribute("role","status");loginStatus.setAttribute("aria-live","assertive");loginStatus.style.cssText="font-size:13px;font-weight:600;overflow-wrap:anywhere";
 auth.append(node("strong","Личен достъп"),help,warning,href,password,loginStatus,unlockButton,cancelButton);modal.append(auth);document.body.append(modal);
 function showLogin(){modal.hidden=false;modal.style.display="grid";password.focus();}
 function renderAuth(){unlockButton.disabled=authBusy;cancelButton.disabled=authBusy;lockButton.disabled=saving||!!historyEditor?.busy();boxButton.disabled=clickToggle.disabled=multiToggle.disabled=!token||!loaded||saving||authBusy;}
 function openLayerMenu(){
  const drawer=document.getElementById("leftui");if(drawer&&!drawer.classList.contains("panelopen"))document.getElementById("menubtn")?.click();
  const group=document.getElementById("veThemeAccordion-cadastre");if(group?.getAttribute("aria-expanded")==="false")group.click();
  details.open=true;
 }
 function say(s){status.textContent=s;}
 function errorText(e){
  if(e?.code==="permission"){
   if(e.status===401)return MSG.expired;
   if(e.stage==="identity"&&e.status===403)return MSG.identityDenied;
   if(e.stage==="authorize")return MSG.authorizeDenied;
   if(e.stage==="write")return MSG.writeDenied;
   if(e.status===404)return MSG.missingRepo;
   if(e.status===403)return MSG.readDenied;
  }
  if(e?.code==="network"&&e?.stage==="write")return MSG.unconfirmed;
  return MSG[e?.code]||MSG.network;
 }
 const expired=e=>e?.code==="permission"&&e.status===401;
 function clearSession(message){
  historyEditor?.dispose();historyEditor=null;registryEditor?.dispose();registryEditor=null;birdGpsEditor?.dispose();birdGpsEditor=null;
  ++generation;token="";password.value="";collection=blank();sha=null;loaded=false;toggle.checked=false;
  cancelBox();clearClickNotice();restoreBoxZoom();setMulti(false);
  // Do not retain classified geometries in the map or any popup after logout.
  try{for(const id of [LINE,FILL])if(m.getLayer(id))m.removeLayer(id);if(m.getSource(SOURCE))m.removeSource(SOURCE);}catch(_){try{m.getSource(SOURCE)?.setData(blank());for(const id of [FILL,LINE])if(m.getLayer(id))m.setLayoutProperty(id,"visibility","none");}catch(__){}}
  section.remove();listeners.clear();root.dispatchEvent(new Event("ve-private-layer-locked"));
  document.querySelectorAll(".ve-wind-parcels-popup").forEach(el=>el.remove());
  root.veRefreshMapLegend?.();loginStatus.textContent=message||"Редактирането е заключено.";loginStatus.style.borderLeft=message?"3px solid #e35d55":"";loginStatus.style.padding=message?"6px 8px":"";showLogin();
 }
 cancelButton.onclick=()=>{const url=new URL(root.location.href);url.searchParams.delete("private");root.location.replace(url.href);};
 function applyVisibility(){
  for(const id of [FILL,LINE])if(m.getLayer(id)){m.setFilter(id,categories.filter());m.setLayoutProperty(id,"visibility",token&&loaded&&toggle.checked?"visible":"none");}
  root.veRefreshMapLegend?.();
 }
 function ensure(){
  if(!token||!loaded)return;
  if(!m.getSource(SOURCE))m.addSource(SOURCE,{type:"geojson",data:collection,tolerance:0,maxzoom:18,attribution:"Via Eolica · АГКК / КАИС"});
  const paint=["match",["get","wind_status"],...Object.entries(CATEGORIES).flatMap(([k,v])=>[k,v.color]),"#808080"];
  const before=m.getStyle()?.layers?.find(l=>l.id.startsWith("wxnat-")||l.id.startsWith("ve-wind-")&&!l.id.startsWith(SOURCE)||l.type==="symbol")?.id;
  if(!m.getLayer(FILL))m.addLayer({id:FILL,type:"fill",source:SOURCE,layout:{visibility:"none"},paint:{"fill-color":paint,"fill-opacity":0.55}},before);
  if(!m.getLayer(LINE))m.addLayer({id:LINE,type:"line",source:SOURCE,layout:{visibility:"none"},paint:{"line-color":paint,"line-width":["interpolate",["linear"],["zoom"],0,0.5,12,1.3,18,2.2]}},before);
  applyVisibility();
 }
 let syncBusy=false,lastSyncCheck=0;
 async function checkPublication(force=false){
  if(!token||!sha||syncBusy||(!force&&Date.now()-lastSyncCheck<30000))return;
  const expected=sha,shown=collection;syncBusy=true;lastSyncCheck=Date.now();
  try{const response=await root.fetch(API+"/repos/"+PUBLIC_REPO+"/contents/"+FILE+"?ref="+BRANCH,{cache:"no-store",credentials:"omit",redirect:"error",headers:{Accept:"application/vnd.github.object+json"}});
   if(!response.ok)throw new Error();const published=(await response.json()).sha;if(token&&sha===expected)syncStatus.textContent=published===await mirrorSha(shown,expected)?"Публичното копие е обновено.":"Промените очакват публично обновяване.";
  }catch(_){if(token&&sha===expected)syncStatus.textContent="Публичното обновяване не е потвърдено.";}
  finally{syncBusy=false;}
 }
 function setData(result){
  if(!token)return;
  const changed=sha!==result.sha;collection=result.collection;sha=result.sha||null;loaded=true;
  if(changed){syncStatus.textContent="Публичното обновяване не е потвърдено.";checkPublication(true);}
  try{ensure();m.getSource(SOURCE)?.setData(collection);}catch(_){/* style load will restore */}
  emit();
 }
 async function reload(){
  if(!token||loading||saving||authBusy)return;loading=true;const gen=++generation,authToken=token;
  try{
   const result=await service.read(authToken);
   if(gen===generation&&token===authToken){setData(result);say("Личният слой е обновен.");}
  }catch(e){if(gen===generation&&token===authToken){if(expired(e))clearSession(errorText(e));else say(errorText(e));}}
  finally{loading=false;}
 }
 toggle.onchange=()=>{if(!token||!loaded)return;if(!toggle.checked)cancelBox();try{ensure();}catch(_){}applyVisibility();if(toggle.checked)reload();};
 unlockButton.onclick=async()=>{
  if(authBusy||saving)return;const candidate=password.value.trim();password.value="";authBusy=true;++generation;renderAuth();loginStatus.style.borderLeft="";loginStatus.style.padding="";loginStatus.textContent="Проверка на правото за запис…";
  try{
   const result=await service.unlock(candidate);token=candidate;setData(result);
   toggle.checked=true;clickToggle.checked=true;setMulti(false);disableBoxZoom();applyVisibility();section.hidden=false;section.style.display="";host.append(section);
   historyEditor=mountPrivateHistory(m,section,()=>token,openLayerMenu,()=>clearSession(MSG.expired),renderAuth);
   registryEditor=mountPrivateRegistry(m,host,()=>token,()=>clearSession(MSG.expired));
   birdGpsEditor=root.veMountPrivateBirdGPS?.(m,host,()=>token,()=>clearSession(MSG.expired));
   modal.hidden=true;modal.style.display="none";loginStatus.textContent="";say("Правото за запис в личния слой е потвърдено.");
   setTimeout(openLayerMenu,0);
  }catch(e){clearSession(errorText(e));}
  finally{authBusy=false;renderAuth();emit();}
 };
 password.addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();unlockButton.click();}});
 lockButton.onclick=()=>{if(!saving&&!historyEditor?.busy())clearSession();};
 // One-shot drag on the map canvas, not on menus or other controls. Selected
 // rendered IDs are highlighted until the user confirms a common status.
 let boxSelector=null,drag=null,boxItems=[],boxExpected=new Map(),boxResult=null,selectionMode=null;
 // MapLibre's native Shift-drag box zoom competes with private parcel gestures.
 // Disable it only for the unlocked owner; the separate rectangle tool remains.
 let boxZoomWasEnabled=false,clickNotice=null,clickNoticeTimer=null,doubleZoomWasEnabled=false;
 // Touch screens have no Shift key: in this mode every tap adds or removes a
 // parcel. Double-tap zoom is paused so that quick taps do not move the map.
 function setMulti(on){
  multiToggle.checked=on;const inline=boxResult?.querySelector("#veWindMultiInline");if(inline)inline.checked=on;
  if(on){clickToggle.checked=true;if(m.doubleClickZoom?.isEnabled?.()){m.doubleClickZoom.disable();doubleZoomWasEnabled=true;}}
  else if(doubleZoomWasEnabled){m.doubleClickZoom?.enable?.();doubleZoomWasEnabled=false;}
 }
 multiToggle.onchange=()=>setMulti(multiToggle.checked);
 function disableBoxZoom(){boxZoomWasEnabled=!!m.boxZoom?.isEnabled?.();if(boxZoomWasEnabled)m.boxZoom.disable();}
 function restoreBoxZoom(){if(boxZoomWasEnabled)m.boxZoom?.enable?.();boxZoomWasEnabled=false;}
 function clearClickNotice(){clearTimeout(clickNoticeTimer);clickNotice?.remove();clickNotice=null;}
 function showClickNotice(message){
  say(message);clearClickNotice();clickNotice=node("div",message);clickNotice.id="veWindClickNotice";clickNotice.setAttribute("role","status");
  clickNotice.style.cssText="position:fixed;z-index:2101;top:76px;left:50%;transform:translateX(-50%);max-width:calc(100% - 32px);width:max-content;background:var(--glass-bg,#fff);color:var(--fg,#17252d);border:1px solid var(--border,#bbb);border-radius:8px;padding:8px 12px;box-shadow:0 2px 12px #0005;pointer-events:none";
  document.body.append(clickNotice);clickNoticeTimer=setTimeout(clearClickNotice,4200);
 }
 clickToggle.onchange=()=>{cancelBox();clearClickNotice();if(!clickToggle.checked)setMulti(false);};
 function clearPreview(){
  try{for(const id of [SELECT_LINE,SELECT_FILL])if(m.getLayer(id))m.removeLayer(id);if(m.getSource(SELECTION))m.removeSource(SELECTION);}catch(_){try{m.getSource(SELECTION)?.setData(blank());}catch(__){}}
 }
 function stopDrag(){
  if(!drag)return;
  const overlay=drag.overlay;drag=null;overlay.remove();boxButton.textContent="Селекция с правоъгълник";
 }
 function cancelBox(message){
  stopDrag();boxItems=[];boxExpected.clear();boxResult?.remove();boxResult=null;selectionMode=null;clearPreview();
  if(message&&token)say(message);
 }
 function invalidateBoxSelection(reason){
  // A click selection retains the verified whole parcels across panning and
  // zooming. An explicit scope/class/style change still invalidates it.
  if(reason==="view"&&selectionMode==="click"&&!drag)return;
  if(drag||boxItems.length)cancelBox(MSG.boxChanged);
 }
 function highlight(items){
  const features=items.map(({exact})=>({type:"Feature",geometry:exact.geometry,properties:{}}));
  const data={type:"FeatureCollection",features};
  if(m.getSource(SELECTION))m.getSource(SELECTION).setData(data);
  else m.addSource(SELECTION,{type:"geojson",data,tolerance:0,maxzoom:18});
  if(!m.getLayer(SELECT_FILL))m.addLayer({id:SELECT_FILL,type:"fill",source:SELECTION,paint:{"fill-color":"#ffdb42","fill-opacity":0.22}});
  if(!m.getLayer(SELECT_LINE))m.addLayer({id:SELECT_LINE,type:"line",source:SELECTION,paint:{"line-color":"#ffdb42","line-width":3}});
 }
 function showBoxResult(items,mode="rectangle"){
  if(!items.length){cancelBox();say(mode==="click"?"Няма избрани имоти.":MSG.boxEmpty);return;}
  if(items.length>MAX_BOX){say(mode==="click"?"Прекалено много избрани имоти за един запис.":MSG.boxTooMany);return;}
  // Preserve the original optimistic-concurrency expectation for previously
  // selected IDs; only a newly selected ID takes a new snapshot.
  const current=new Map(collection.features.map(f=>[f.properties.cadnum,f]));const seen=new Set(),nextExpected=new Map();
  for(const item of items){
   if(seen.has(item.id)||item.exact?.properties?.cadnum!==item.id||!validGeometry(item.exact.geometry)||!validID(item.id)||!/^[a-f0-9]{40}$/.test(item.revision))throw new ParcelError("geometry");
   seen.add(item.id);nextExpected.set(item.id,mode==="click"&&boxExpected.has(item.id)?boxExpected.get(item.id):current.get(item.id)||null);
  }
  boxItems=items;boxExpected=nextExpected;selectionMode=mode;highlight(items);
  const caption=String(items.length)+" · Избрани кадастрални имоти";
  if(boxResult){
   boxResult.querySelector("strong").textContent=caption;
   const feedback=boxResult.querySelector("small[role=status]");if(feedback)feedback.textContent="";
   return;
  }
  const panel=node("section");boxResult=panel;panel.id="veWindBoxResult";panel.setAttribute("role","dialog");panel.setAttribute("aria-label","Избрани кадастрални имоти");
  panel.style.cssText="position:fixed;z-index:2100;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%);width:min(360px,calc(100% - 32px));background:var(--glass-bg,#fff);color:var(--fg,#17252d);border:1px solid var(--border,#bbb);border-radius:12px;padding:12px;box-sizing:border-box;box-shadow:0 3px 20px #0005;display:grid;gap:8px";
  const count=node("strong",caption);
  const select=node("select");select.id="veWindBoxStatus";select.setAttribute("aria-label","Статус във Via Eolica");select.style.width="100%";
  const prompt=node("option","Изберете общ статус");prompt.value="";prompt.disabled=true;select.append(prompt);
  for(const [key,info] of Object.entries(CATEGORIES)){const opt=node("option",info.bg);opt.value=key;select.append(opt);}
  const unset=node("option","Без класификация");unset.value="remove";select.append(unset);select.value="";
  const actions=node("div");actions.style.cssText="display:flex;gap:6px;flex-wrap:wrap";
  const saveButton=node("button","Запази в личния слой"),cancel=node("button","Отказ");saveButton.type=cancel.type="button";saveButton.disabled=true;actions.append(saveButton,cancel);
  const feedback=node("small");feedback.setAttribute("role","status");
  const attributes=node("button","Режим атрибути");attributes.type="button";attributes.onclick=()=>{clickToggle.checked=false;clickToggle.onchange();showClickNotice("Кликнете върху имот за балон с атрибути.");};
  actions.append(attributes);const inline=node("input");inline.type="checkbox";inline.id="veWindMultiInline";inline.checked=multiToggle.checked;inline.onchange=()=>setMulti(inline.checked);
  const inlineLabel=node("label");inlineLabel.style.cssText="display:flex;align-items:center;gap:8px;min-height:32px";inlineLabel.append(inline,node("span","Избиране на няколко с докосване"));
  panel.append(count,inlineLabel,node("small","Shift + клик: добавете или махнете имот от селекцията."),select,actions,feedback);document.body.append(panel);
  select.onchange=()=>{saveButton.disabled=!select.value||saving;};
  cancel.onclick=()=>{setMulti(false);cancelBox();};
  saveButton.onclick=async()=>{
   if(!token||!loaded||saving||!boxItems.length||!select.value)return;
   const code=selectionMode==="rectangle"?boxSelector?.ready():null;if(code){cancelBox(MSG[code]);return;}
   const category=select.value;
   if(category==="remove"&&!root.confirm(root.veI18n?.translate("Да се премахне класификацията на избраните имоти?")||"Да се премахне класификацията на избраните имоти?"))return;
   const authToken=token,now=new Date().toISOString(),changes=[];
   try{
    for(const {id,exact,admin,revision} of boxItems){
     const prior=boxExpected.get(id)||null;
     const record=category==="remove"?null:prior?.properties.wind_status===category&&prior.properties.source_revision===revision&&JSON.stringify(prior.geometry)===JSON.stringify(exact.geometry)?prior:makeRecord(exact,category,admin,revision,now);
     changes.push({id,expected:signature(prior),record});
    }
   }catch(e){cancelBox(errorText(e));return;}
   saving=true;++generation;renderAuth();emit();select.disabled=saveButton.disabled=cancel.disabled=attributes.disabled=true;feedback.textContent="Записване в личния слой…";say("Записване в личния слой…");
   try{
    const result=await service.saveMany(authToken,changes);if(token!==authToken)return;
    setData(result);cancelBox();toggle.checked=true;categories.show(category);applyVisibility();say("Избраните имоти са записани в личния слой.");
   }catch(e){
    if(token!==authToken)return;
    if(expired(e))clearSession(errorText(e));
    else{
     if(e.code==="changed"||e.code==="conflict"){try{setData(await service.read(authToken));}catch(err){if(expired(err))clearSession(errorText(err));}cancelBox(errorText(e));}
     if(token){say(errorText(e));feedback.textContent=errorText(e);}
    }
   }finally{saving=false;renderAuth();emit();if(panel.isConnected){select.disabled=cancel.disabled=attributes.disabled=false;saveButton.disabled=!select.value;}}
  };
 }
 function startBox(){
  if(!token||!loaded||saving||authBusy)return;
  if(drag){cancelBox();return;}
  cancelBox();
  const code=boxSelector?.ready()||(!boxSelector?"boxLoading":null);
  if(code){say(MSG[code]);return;}
  if(root.wxRulerOn||root.wxAreaMode){say("Изключете инструмента за измерване преди селекцията.");return;}
  const canvas=m.getCanvas?.()||m.getCanvasContainer?.(),container=m.getContainer?.()||m.getCanvasContainer?.();
  if(!canvas||!container){say(MSG.boxLoading);return;}
  boxSelector.closePopup?.();
  const overlay=node("div"),rect=node("div");overlay.id="veWindBoxOverlay";
  const cb=canvas.getBoundingClientRect(),mb=container.getBoundingClientRect();
  if(!cb.width||!cb.height){say(MSG.boxLoading);return;}
  overlay.style.cssText="position:absolute;left:"+(cb.left-mb.left)+"px;top:"+(cb.top-mb.top)+"px;width:"+cb.width+"px;height:"+cb.height+"px;z-index:1;cursor:crosshair;touch-action:none;user-select:none";
  rect.style.cssText="position:absolute;display:none;border:2px solid #ffdb42;background:#ffdb4233;box-sizing:border-box;pointer-events:none";
  overlay.append(rect);container.append(overlay);drag={overlay,start:null,pointer:null};boxButton.textContent="Отказ от селекцията";
  say("Начертайте правоъгълник с натиснат ляв бутон на мишката.");
  const pos=e=>{const b=canvas.getBoundingClientRect();return [Math.max(0,Math.min(b.width,e.clientX-b.left)),Math.max(0,Math.min(b.height,e.clientY-b.top))];};
  const bounds=(a,b)=>[[Math.min(a[0],b[0]),Math.min(a[1],b[1])],[Math.max(a[0],b[0]),Math.max(a[1],b[1])]];
  const stop=e=>{e.preventDefault();e.stopPropagation();};
  overlay.addEventListener("pointerdown",e=>{stop(e);if(!drag||e.button!==0||drag.start)return;drag.start=pos(e);drag.pointer=e.pointerId;overlay.setPointerCapture(e.pointerId);});
  overlay.addEventListener("pointermove",e=>{stop(e);if(!drag?.start||drag.pointer!==e.pointerId)return;const [a,b]=bounds(drag.start,pos(e));rect.style.display="block";rect.style.left=a[0]+"px";rect.style.top=a[1]+"px";rect.style.width=(b[0]-a[0])+"px";rect.style.height=(b[1]-a[1])+"px";});
  overlay.addEventListener("pointerup",e=>{
   stop(e);if(!drag?.start||drag.pointer!==e.pointerId)return;
   const [a,b]=bounds(drag.start,pos(e));
   if(b[0]-a[0]<4||b[1]-a[1]<4){drag.start=null;rect.style.display="none";return;}
   try{
    const selected=boxSelector.select([a,b]);
    // Keep the overlay until the synthesized click has been swallowed.
    const active=drag;drag.start=null;setTimeout(()=>{if(drag!==active)return;stopDrag();try{showBoxResult(selected);}catch(err){cancelBox(errorText(err));}},0);
   }catch(err){cancelBox(errorText(err));}
  });
  for(const name of ["click","dblclick","mousedown","mouseup","touchstart","touchmove","touchend","contextmenu","wheel"])overlay.addEventListener(name,stop,{passive:false});
  overlay.addEventListener("pointercancel",()=>cancelBox());
 }
 boxButton.onclick=startBox;
 root.addEventListener("keydown",e=>{if(e.key==="Escape"&&(drag||boxItems.length)){e.preventDefault();setMulti(false);cancelBox();}});
 m.on("movestart",()=>invalidateBoxSelection("view"));m.on("resize",()=>invalidateBoxSelection("view"));m.on("style.load",()=>invalidateBoxSelection());
 // The primary DOM path and the cadastral map-click hook share one handler.
 // A click replaces the selection; Shift toggles. The map hook also covers
 // clients forwarding map click events instead of a native canvas click.
 const shiftCanvas=m.getCanvas?.(),shiftContainer=m.getCanvasContainer?.(),handledClicks=new WeakSet();
 function handleParcelClick(point,event){
  if(event&&handledClicks.has(event))return true;
  const multiple=!!event?.shiftKey||multiToggle.checked;
  if(!token||!loaded||saving||authBusy||drag||root.wxRulerOn||root.wxAreaMode||(!multiple&&!clickToggle.checked)||event?.button>0||!point)return false;
  // Explicit historical-point placement and private registry/point popups
  // keep their priority for an ordinary click. Shift is parcel-only.
  if(!multiple&&(historyEditor?.ownsClick?.(point)||registryEditor?.ownsClick?.(point)||birdGpsEditor?.ownsClick?.(point)))return false;
  try{
   const marked=hit(point),markedID=String(marked?.properties?.cadnum||""),record=markedID?at(collection,markedID):null;
   const readyCode=boxSelector?.ready()||(!boxSelector?"boxLoading":null);
   let item=null;
   // Point selection can use a rendered ID only when it resolves to an
   // unambiguous original in the current visible scope. No tile fragments.
   const hits=boxSelector?.selectPoint?boxSelector.selectPoint(point):!readyCode?boxSelector.select(point):[];
   item=record?hits.find(x=>x.id===markedID)||null:hits[0]||null;
   if(!item&&record&&validRecord(record))item={id:markedID,exact:record,admin:record.properties,revision:record.properties.source_revision};
   if(!item){
    // Ordinary clicks outside an exact parcel still reach other map layers
    // (including the overview parcel popup). Shift gives a visible reason.
    if(!multiple)return false;
    showClickNotice(readyCode==="boxZoom"?"Приближете до оригиналните кадастрални граници за селекция.":readyCode?MSG[readyCode]:"Няма видим кадастрален имот под курсора.");
    if(event)handledClicks.add(event);return true;
   }
   if(event)handledClicks.add(event);
   selectItem(item,multiple);return true;
  }catch(err){showClickNotice(errorText(err));if(event)handledClicks.add(event);return true;}
 }
 function selectItem(item,multiple){
  const existing=boxItems.find(x=>x.id===item.id);
  if(multiple&&!existing&&boxItems.length>=MAX_BOX){showClickNotice("Прекалено много избрани имоти за един запис.");return;}
  clearClickNotice();boxSelector?.closePopup?.();
  if(!multiple){boxItems=[];boxExpected.clear();}
  const next=multiple?(existing?boxItems.filter(x=>x.id!==item.id):[...boxItems,item]):[item];
  showBoxResult(next,"click");
 }
 function captureParcelClick(e){
  if(e.target!==shiftCanvas&&e.target!==shiftContainer)return;
  const canvas=m.getCanvas?.();if(!canvas)return;
  const rect=canvas.getBoundingClientRect(),point=[e.clientX-rect.left,e.clientY-rect.top];
  if(handleParcelClick(point,e)){e.preventDefault();e.stopImmediatePropagation();}
 }
 if(shiftCanvas&&shiftContainer)shiftContainer.addEventListener("click",captureParcelClick,true);
 function hit(point){
  if(!token||!loaded||!toggle.checked||!m.getLayer(FILL))return null;
  try{return m.queryRenderedFeatures(point,{layers:[FILL]})[0]||null;}catch(_){return null;}
 }
 function isHit(f){return !!token&&loaded&&(f?.layer?.id===FILL||f?.source===SOURCE);}
 function popupContent(id,exact,admin,revision){
  if(!token||!loaded||!validID(id))return null;
  const box=node("div");box.className="ve-wind-parcels-popup";box.style.cssText="display:grid;gap:6px;border-top:1px solid #8885;margin:8px 0;padding-top:8px";
  box.append(node("strong","Статус във Via Eolica"));
  const value=node("div"),select=node("select");select.setAttribute("aria-label","Статус във Via Eolica");select.style.cssText="width:100%;max-width:100%";
  const unset=node("option","Без класификация");unset.value="";select.append(unset);
  for(const [key,info] of Object.entries(CATEGORIES)){const opt=node("option",info.bg);opt.value=key;select.append(opt);}
  const saveButton=node("button","Запази в личния слой");
  saveButton.type="button";
  const feedback=node("small");feedback.setAttribute("role","status");
  const pickButton=node("button","Добави или махни от селекцията");pickButton.type="button";
  box.append(value,pickButton,select,saveButton,feedback);
  let current=at(collection,id),expected=signature(current),dirty=false;
  const geometry=()=>exact||at(collection,id);
  pickButton.onclick=()=>{if(!token||!loaded||saving||authBusy||!geometry())return;try{
   const f=geometry(),rev=exact?revision:f.properties.source_revision;
   if(!/^[a-f0-9]{40}$/.test(rev)||!validGeometry(f.geometry)||f.properties.cadnum!==id)throw new ParcelError("geometry");
   selectItem({id,exact:f,admin:admin||f.properties,revision:rev},true);
  }catch(e){showClickNotice(errorText(e));}};
  function refreshPopup(){
   if(!box.isConnected){listeners.delete(refreshPopup);return;}
   const next=at(collection,id);if(signature(next)!==expected){current=next;expected=signature(next);dirty=false;}
   const prior=current?.properties.wind_status||"";
   value.textContent=prior?CATEGORIES[prior].bg:"Без класификация";
   if(!dirty)select.value=prior;
   const allowed=!!token&&loaded&&!!geometry()&&!saving&&!authBusy;
   select.disabled=pickButton.disabled=!allowed;saveButton.disabled=!allowed||select.value===prior;
   if(!geometry())feedback.textContent="Приближете до оригиналните граници, за да класифицирате имота.";
   else if(!loaded)feedback.textContent="Слоят още не е зареден.";
  }
  select.onchange=()=>{dirty=true;refreshPopup();};
  saveButton.onclick=async()=>{
   if(!token||!loaded||!geometry()||saving||select.value===(current?.properties.wind_status||""))return;
   const category=select.value;
   if(!category&&!current)return;
   if(!category&&!root.confirm(root.veI18n?.translate("Да се премахне класификацията на този имот?")||"Да се премахне класификацията на този имот?"))return;
   const authToken=token,old=expected;let record=null;
   try{if(category)record=makeRecord(geometry(),category,admin,exact?revision:geometry().properties.source_revision);}
   catch(e){feedback.textContent=errorText(e);return;}
   saving=true;++generation;renderAuth();emit();feedback.textContent="Записване в личния слой…";
   try{
    const result=await service.save(authToken,id,old,record);setData(result);dirty=false;toggle.checked=true;if(record)categories.show(record.properties.wind_status);applyVisibility();say("Промяната е записана в личния слой.");feedback.textContent="Промяната е записана в личния слой.";
   }catch(e){
    if(expired(e))clearSession(errorText(e));
    else{if(e.code==="changed"||e.code==="conflict"){try{setData(await service.read(authToken));}catch(err){if(expired(err))clearSession(errorText(err));}}
    say(errorText(e));feedback.textContent=errorText(e);}
   }finally{saving=false;renderAuth();emit();}
  };
  listeners.add(refreshPopup);queueMicrotask(refreshPopup);return box;
 }
 const safeEnsure=()=>{try{ensure();}catch(_){}};
 m.on("style.load",safeEnsure);m.on("idle",()=>{if(!m.getLayer(FILL))safeEnsure();});
 root.veWindParcels={editor:true,hit,isHit,popupContent,handleParcelClick,setBoxSelector(selector){boxSelector=selector;},invalidateBoxSelection,isBoxSelecting:()=>!!drag,reset(){cancelBox();toggle.checked=false;applyVisibility();historyEditor?.reset();registryEditor?.reset();birdGpsEditor?.reset();},legend:()=>token&&loaded&&toggle.checked&&categories.visible().length?{id:"wind-parcels",title:TITLE,entries:categories.visible().map(k=>({label:CATEGORIES[k].bg,background:CATEGORIES[k].color}))}:null};
 root.addEventListener("focus",()=>{if(token&&!document.hidden)reload();});
 // A back/forward-cached page must never resurrect an unlocked private session.
 root.addEventListener("pagehide",()=>{if(token)clearSession();});
 root.setInterval(()=>{if(token&&!document.hidden)reload();},180000);
 root.setInterval(()=>{if(token&&!document.hidden)checkPublication();},30000);
 renderAuth();showLogin();return root.veWindParcels;
}
root.veWindParcelsMount=mount;
})(typeof window!=="undefined"?window:globalThis);
