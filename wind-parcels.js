/* Private data loader. No bird data is bundled here. Intended for Via Eolica's
   authenticated private route only. Keep the data files in the private repository. */
(function(root){
"use strict";
const REPO="ladenspark-beep/Via-Eolica",BRANCH="bird-gps-model-2026-12-30",SCHEMA="via-eolica-private-bird-gps-v1";
const ID="ve-private-bird-gps",KDE=ID+"-kde",KDE_SOURCE=KDE+"-image",POINTS=ID+"-footprints",KNOWN=POINTS+"-known",UNKNOWN=POINTS+"-unknown",COLORS={rotics:0x00d9ff,kosova:0x00df87,niches:0xffbd42,eight_stork:0xc2a2ff,argos_stork:0xff7f9d};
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
const MAX_GPS_SPEED=40,TRAIL_METERS=50000,EARTH=6371008.8,RAD=Math.PI/180;
function horizontalDistance(a,b){
 const dy=(b.lat-a.lat)*RAD,dx=(b.lon-a.lon)*RAD;
 const h=Math.sin(dy/2)**2+Math.cos(a.lat*RAD)*Math.cos(b.lat*RAD)*Math.sin(dx/2)**2;
 return EARTH*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))));
}
// Line-length KDE on a local spherical cylindrical equal-area grid, centred at 43°N.
// A cell contains km of measured endpoint chords per km², not a population density.
// No animated interpolations, simulated thermals, or unobserved gaps are used.
const KDE_CELL=1,KDE_LAT=43*RAD,KDE_R=EARTH/1000,KDE_C=Math.cos(KDE_LAT);
const kdeProject=p=>[KDE_R*KDE_C*p.lon*RAD,KDE_R*Math.sin(p.lat*RAD)/KDE_C];
const kdeLat=y=>Math.asin(Math.max(-1,Math.min(1,y*KDE_C/KDE_R)))/RAD;
const kdeLon=x=>x/(KDE_R*KDE_C*RAD);
function lineKDE(points,links,sigma=5){
 if(![.25,.5,1,2,5,10,20].includes(sigma))throw Error("Невалиден радиус KDE");
 const cell=Math.min(KDE_CELL,sigma/2),radius=Math.ceil(3*sigma/cell),pad=(radius+2)*cell,segments=[];
 let xmin=Infinity,xmax=-Infinity,ymin=Infinity,ymax=-Infinity,total=0;
 for(const [i,j] of links){const a=points[i],b=points[j],length=horizontalDistance(a,b)/1000;if(!(length>0))continue;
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

// True 3D line KDE: spherical equal-area horizontal coordinates and AGL vertical
// coordinates, 2 km × 2 km × 50 m cells. Weight by 3D measured endpoint chord length.
// AGL samples are prepared privately from the actual DEM along straight GPS chords.
const KDE3_BRANCH="bird-gps-kde3d-follow-2026-12-30";
function int16Base64(s){const bytes=root.atob(s);if(bytes.length%2)throw Error("Невалидни проби KDE 3D");const a=new Int16Array(bytes.length/2);for(let i=0;i<a.length;i++){const v=bytes.charCodeAt(2*i)+256*bytes.charCodeAt(2*i+1);a[i]=v>=32768?v-65536:v;}return a;}
function decodeKDE3D(raw,db){
 const eq=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((x,i)=>x===b[i]);
 if(raw.schema!=="via-eolica-kde3d-input-v1"||raw.profile_step_max_m!==100||!eq(raw.point_sha256,db.manifest.point_files.map(x=>x.sha256))||!eq(raw.link_sha256,db.manifest.link_files.map(x=>x.sha256))||!Array.isArray(raw.rows)||raw.rows.length!==db.links.length)throw Error("KDE 3D не съответства на GPS архива");
 const profiles=new Map(),agl=int16Base64(raw.agl_dm_i16),terrain=raw.terrain,ground=int16Base64(terrain.h_m_i16);let offset=0;
 if(terrain.cell_km!==.5||!Number.isInteger(terrain.w)||!Number.isInteger(terrain.h)||terrain.w<1||terrain.h<1||terrain.w>1500||terrain.h>1500||terrain.w*terrain.h!==ground.length||![terrain.west,terrain.south].every(x=>Number.isFinite(x)&&x%.5===0))throw Error("Невалидна DEM мрежа KDE 3D");
 for(let k=0;k<raw.rows.length;k++){const [i,n]=raw.rows[k],link=db.links[k];if(i!==link[0]||!Number.isInteger(n)||n<1||n>730||offset+n>agl.length)throw Error("Невалиден профил KDE 3D");profiles.set(i,{offset,n});offset+=n;}
 if(offset!==agl.length||agl.some(x=>x< -1))throw Error("Невалиден AGL масив");return {profiles,agl,terrain:{west:terrain.west,south:terrain.south,w:terrain.w,h:terrain.h,cell:terrain.cell_km,ground}};
}
async function readKDE3D(db,auth,signal){
 const token=auth();if(!token||!route())throw Error("Необходима е лична сесия");
 const check=()=>{if(!route()||auth()!==token||signal.aborted)throw Error("Личната сесия е затворена");};
 const read=async name=>{check();const r=await root.fetch("https://api.github.com/repos/"+REPO+"/contents/"+name+"?ref="+KDE3_BRANCH,{headers:{Accept:"application/vnd.github.raw+json",Authorization:"Bearer "+token},cache:"no-store",redirect:"error",signal});if(!r.ok)throw Error("KDE 3D HTTP "+r.status);const s=await r.text();check();return s;};
 const hash=async b=>Array.from(new Uint8Array(await root.crypto.subtle.digest("SHA-256",b)),x=>x.toString(16).padStart(2,"0")).join("");
 const meta=JSON.parse(await read("kde3d-meta.json"));if(meta.schema!=="via-eolica-kde3d-envelope-v1"||!Array.isArray(meta.files)||!meta.files.length||meta.files.length>20||!Number.isSafeInteger(meta.bytes)||meta.bytes<1||meta.bytes>6e6||!Number.isSafeInteger(meta.gzip_bytes)||meta.gzip_bytes<1||meta.gzip_bytes>4e6||!/^\w{64}$/.test(meta.sha256)||!/^\w{64}$/.test(meta.gzip_sha256))throw Error("Невалиден KDE 3D индекс");
 const chunks=[];for(let off=0;off<meta.files.length;off+=4){const batch=await Promise.all(meta.files.slice(off,off+4).map(async(f,k)=>{const i=off+k;if(f.path!=="kde3d-input-"+String(i).padStart(2,"0")+".b64"||!Number.isInteger(f.chars)||f.chars<1||f.chars>250000)throw Error("Невалидна KDE 3D част");const s=await read(f.path);if(s.length!==f.chars||!/^[A-Za-z0-9+/=]+$/.test(s))throw Error("Невалидна KDE 3D част");return s;}));chunks.push(...batch);}
 const gzip=Uint8Array.from(root.atob(chunks.join("")),c=>c.charCodeAt(0));if(gzip.length!==meta.gzip_bytes||await hash(gzip)!==meta.gzip_sha256)throw Error("KDE 3D gzip проверка");
 if(!root.DecompressionStream)throw Error("Браузърът не поддържа gzip");const bytes=new Uint8Array(await new Response(new Blob([gzip]).stream().pipeThrough(new root.DecompressionStream("gzip"))).arrayBuffer());check();if(bytes.length!==meta.bytes||await hash(bytes)!==meta.sha256)throw Error("KDE 3D проверка на данните");check();return decodeKDE3D(JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes)),db);
}
function gaussian(sigma,cell){const radius=Math.ceil(3*sigma/cell),a=new Float64Array(2*radius+1);let sum=0;for(let i=-radius;i<=radius;i++){a[i+radius]=Math.exp(-.5*(i*cell/sigma)**2);sum+=a[i+radius];}for(let i=0;i<a.length;i++)a[i]/=sum;return {a,radius};}
// Sparse, seam-matched 3D KDE tiles: true sums of length-weighted chord samples,
// no per-track opaque tubes or isolated cube glyphs. Horizontal and vertical
// convolution use mass-preserving Gaussian kernels in km and AGL km.
const VOL_TILE=32,VOL_HALO=2;
function autoVolumeVertical(links,input){
 const hist=new Uint32Array(1001);let n=0,maxDm=0;
 for(const [i] of links){const p=input.profiles.get(i);if(!p)continue;let prev=-1;for(let k=0;k<p.n;k++){const a=input.agl[p.offset+k];if(a<0){prev=-1;continue;}maxDm=Math.max(maxDm,a);if(prev>=0){hist[Math.min(1000,Math.round(Math.abs(a-prev)/10))]++;n++;}prev=a;}}
 let q=0,c=0;for(;q<hist.length;q++){c+=hist[q];if(c>=n*.9)break;}const sigma=n?Math.min(120,Math.max(20,Math.round(2*q/10)*10)):50;
 return {sigma,q90:n?q:null,maxAGL:maxDm/10,n};
}
function volumeKDE(points,links,input,sigma=1,sigmaZ="auto",maxAGL="auto",defer=false){
 if(![.5,1,2,5].includes(sigma)||!(sigmaZ==="auto"||[25,50,100,200].includes(sigmaZ))||!(maxAGL==="auto"||[300,600,1200,3000,6000].includes(maxAGL)))throw Error("Невалидни настройки на KDE 3D");
 if(!links.length)return null;const stats=autoVolumeVertical(links,input);sigmaZ=sigmaZ==="auto"?stats.sigma:sigmaZ;maxAGL=maxAGL==="auto"?Math.max(100,Math.min(6000,Math.ceil((stats.maxAGL+3*sigmaZ)/100)*100)):maxAGL;
 const cell=Math.min(1,sigma/2),dz=Math.min(.025,sigmaZ/2000),depth=Math.ceil(maxAGL/1000/dz-1e-10),horizontal=gaussian(sigma,cell),vertical=gaussian(sigmaZ/1000,dz),cells=new Map(),tilesMap=new Map();let used=0,skipped=0,segments=0;
 const key=(x,y)=>x*1048576+y;
 function xyCell(i,j){const k=key(i,j);let c=cells.get(k);if(!c){c={i,j,a:new Float32Array(depth),lo:depth,hi:-1};cells.set(k,c);}return c;}
 for(const [i,j] of links){const a=points[i],b=points[j],p=input.profiles.get(i),len=horizontalDistance(a,b)/1000;if(!p||!(len>0))continue;segments++;const [x0,y0]=kdeProject(a),[x1,y1]=kdeProject(b),weight=Math.hypot(len,(b.h_egm96_m-a.h_egm96_m)/1000)/p.n;
  for(let k=0;k<p.n;k++){const z=input.agl[p.offset+k];if(z<0){skipped+=weight;continue;}used+=weight;const zz=z/10000/dz-.5,z0=Math.floor(zz),f=zz-z0;if(zz>depth+vertical.radius+1)continue;
   const t=(k+.5)/p.n,x=(x0+(x1-x0)*t)/cell-.5,y=(y0+(y1-y0)*t)/cell-.5,ix=Math.floor(x),iy=Math.floor(y),u=x-ix,v=y-iy,cs=[xyCell(ix,iy),xyCell(ix+1,iy),xyCell(ix,iy+1),xyCell(ix+1,iy+1)],weights=[(1-u)*(1-v),u*(1-v),(1-u)*v,u*v];
   for(let q=0;q<2;q++){const wz=q?f:1-f;if(wz<=0)continue;for(let a=-vertical.radius;a<=vertical.radius;a++){let n=z0+q+a;if(n<0)n=-n-1;if(n>=depth)continue;const m=weight*wz*vertical.a[a+vertical.radius];for(let b=0;b<4;b++){const c=cs[b],v=m*weights[b];if(v>0){c.a[n]+=v;c.lo=Math.min(c.lo,n);c.hi=Math.max(c.hi,n);}}}}
  }
 }
 const r=horizontal.radius,T=VOL_TILE,H=VOL_HALO;
 for(const c of cells.values()){if(c.hi<0)continue;for(let tx=Math.floor((c.i-r-H)/T);tx<=Math.floor((c.i+r+H)/T);tx++)for(let ty=Math.floor((c.j-r-H)/T);ty<=Math.floor((c.j+r+H)/T);ty++){
  const k=key(tx,ty);let t=tilesMap.get(k);if(!t){t={tx,ty,cells:[],lo:depth,hi:-1,peak:0,mass:0};tilesMap.set(k,t);}t.cells.push(c);t.lo=Math.min(t.lo,c.lo);t.hi=Math.max(t.hi,c.hi);
 }}
 const tiles=[...tilesMap.values()],grid={tiles,cell,dz,depth,sigma,sigmaZ,maxAGL,stats,horizontal,used,skipped,segments,peak:0,mass:0};
 if(!defer)for(const t of tiles)accumulateTile(grid,t);
 return grid;
}
function accumulateTile(g,t){const f=volumeTile(g,t),S=f.size,P=S*S,H=VOL_HALO,T=VOL_TILE;let peak=0,mass=0;for(let z=0;z<f.layers;z++)for(let y=H;y<H+T;y++){const off=z*P+y*S;for(let x=H;x<H+T;x++){const v=f.values[off+x];peak=Math.max(peak,v);mass+=v*g.cell*g.cell*g.dz;}}t.peak=peak;t.renderPeak=peak;for(const v of f.peaks)t.renderPeak=Math.max(t.renderPeak,v);t.mass=mass;g.peak=Math.max(g.peak,peak);g.mass+=mass;}

// All tiles evaluate the same global lattice, with enough common halo nodes for
// the iso-surface's dual cells on each boundary. No seams and no double-counted mass.
function volumeTile(g,t){
 const T=VOL_TILE,H=VOL_HALO,S=T+2*H+1,x0=t.tx*T-H,y0=t.ty*T-H,P=S*S,r=g.horizontal.radius,kernel=g.horizontal.a,sy=S+2*r,z0=Math.max(0,t.lo-1),z1=Math.min(g.depth-1,t.hi+1),layers=z1-z0+1;
 const values=new Float32Array(P*layers),scratch=new Float32Array(S*sy),scale=1/(g.cell*g.cell*g.dz);const inCells=t.cells.map(c=>({c,x:c.i-x0,y:c.j-y0+r})).filter(q=>q.y>=0&&q.y<sy&&q.x>=-r&&q.x<S+r);
 for(let z=z0;z<=z1;z++){scratch.fill(0);for(const q of inCells){const c=q.c;if(z<c.lo||z>c.hi)continue;const m=c.a[z];if(!m)continue;const lo=Math.max(-r,-q.x),hi=Math.min(r,S-1-q.x),row=q.y*S+q.x;for(let k=lo;k<=hi;k++)scratch[row+k]+=m*kernel[k+r];}
  const off=(z-z0)*P;for(let j=0;j<sy;j++){const row=j*S,lo=Math.max(-r,r-j),hi=Math.min(r,S-1+r-j);for(let i=0;i<S;i++){const m=scratch[row+i];if(m===0)continue;for(let k=lo;k<=hi;k++)values[off+(j+k-r)*S+i]+=m*kernel[k+r]*scale;}}
 }
 const peaks=new Float32Array(layers);for(let z=0;z<layers;z++){let m=0;for(let i=z*P;i<(z+1)*P;i++)if(values[i]>m)m=values[i];peaks[z]=m;}return {values,peaks,size:S,x0,y0,z0,layers};
}
const NET_CORNERS=[[0,0,0],[1,0,0],[0,1,0],[1,1,0],[0,0,1],[1,0,1],[0,1,1],[1,1,1]],NET_EDGES=[[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
// Surface nets: one averaged edge-intersection vertex per crossed cell and
// quads on crossed lattice edges. Unlike voxel boxes, the interpolated shell
// follows the density field continuously, including overlapping paths.
function volumeSurface(g,t,f,cutoff,step=1,zStep=1){
 const T=VOL_TILE,H=VOL_HALO,S=f.size,P=S*S,values=f.values,base=H-step,ns=T/step+2,cs=ns-1,cp=cs*cs;
 const zIndices=[-1];for(let z=0;z<g.depth;z+=zStep)zIndices.push(z);if(zIndices[zIndices.length-1]!==g.depth-1)zIndices.push(g.depth-1);zIndices.push(g.depth);
 const zs=zIndices.filter(z=>z>=f.z0-zStep&&z<=f.z0+f.layers-1+zStep),zNodes=zs.length,cz=zNodes-1,idx=new Int32Array(cp*cz).fill(-1),positions=[],indices=[];
 const level=z=>{const i=zs[z]-f.z0;return i>=0&&i<f.layers?i:-1;};
 const sample=(x,y,z)=>{const a=level(z);return a<0?0:values[a*P+(base+y*step)*S+base+x*step];};
 const zm=z=>Math.max(0,Math.min(g.maxAGL/1000,(zs[z]+.5)*g.dz));
 const va=new Float64Array(8);
 for(let z=0;z<cz;z++){const la=level(z),lb=level(z+1);if((f.peaks[la]||0)<cutoff&&(f.peaks[lb]||0)<cutoff)continue;const za=la>=0?la*P:-1,zb=lb>=0?lb*P:-1;for(let y=0;y<cs;y++)for(let x=0;x<cs;x++){
  const i=(base+y*step)*S+base+x*step,j=i+step,l=i+step*S,k=l+step;
  const a=za<0?0:values[za+i],b=za<0?0:values[za+j],c=za<0?0:values[za+l],d=za<0?0:values[za+k],e=zb<0?0:values[zb+i],q=zb<0?0:values[zb+j],r=zb<0?0:values[zb+l],t=zb<0?0:values[zb+k];
  const mask=(a>=cutoff?1:0)|(b>=cutoff?2:0)|(c>=cutoff?4:0)|(d>=cutoff?8:0)|(e>=cutoff?16:0)|(q>=cutoff?32:0)|(r>=cutoff?64:0)|(t>=cutoff?128:0);if(mask===0||mask===255)continue;va[0]=a;va[1]=b;va[2]=c;va[3]=d;va[4]=e;va[5]=q;va[6]=r;va[7]=t;
  let px=0,py=0,pz=0,n=0;for(const [a,b] of NET_EDGES){if(((mask>>a)&1)===((mask>>b)&1))continue;const u=(cutoff-va[a])/(va[b]-va[a]),v=NET_CORNERS[a],w=NET_CORNERS[b];px+=v[0]+u*(w[0]-v[0]);py+=v[1]+u*(w[1]-v[1]);pz+=v[2]+u*(w[2]-v[2]);n++;}
  idx[z*cp+y*cs+x]=positions.length/3;positions.push((f.x0+base+(x+px/n)*step+.5)*g.cell,(f.y0+base+(y+py/n)*step+.5)*g.cell,zm(z)+(zm(z+1)-zm(z))*pz/n);
 }}
 const get=(x,y,z)=>x<0||y<0||z<0||x>=cs||y>=cs||z>=cz?-1:idx[z*cp+y*cs+x];
 const quad=(a,b,c,d,forward)=>{if(Math.min(a,b,c,d)<0)return;if(forward)indices.push(a,b,c,a,c,d);else indices.push(a,d,c,a,c,b);};
 for(let z=0;z<zNodes;z++)for(let y=1;y<=T/step;y++)for(let x=1;x<=T/step;x++){
  if(z>=cz||idx[z*cp+y*cs+x]<0)continue;const high=sample(x,y,z)>=cutoff;
  if(z>0&&z<zNodes-1&&high!==(sample(x+1,y,z)>=cutoff))quad(get(x,y-1,z-1),get(x,y,z-1),get(x,y,z),get(x,y-1,z),high);
  if(z>0&&z<zNodes-1&&high!==(sample(x,y+1,z)>=cutoff))quad(get(x-1,y,z-1),get(x-1,y,z),get(x,y,z),get(x,y,z-1),high);
  if(z<zNodes-1&&high!==(sample(x,y,z+1)>=cutoff))quad(get(x-1,y-1,z),get(x,y-1,z),get(x,y,z),get(x-1,y,z),high);
 }
 return {positions:new Float32Array(positions),indices:new Uint32Array(indices)};
}
function terrainAt3D(t,x,y){const cell=t.cell||2,fx=(x-t.west)/cell-.5,fy=(y-t.south)/cell-.5,i=Math.floor(fx),j=Math.floor(fy),u=fx-i,v=fy-j;let total=0,weight=0;
 for(const [a,b,w] of [[i,j,(1-u)*(1-v)],[i+1,j,u*(1-v)],[i,j+1,(1-u)*v],[i+1,j+1,u*v]]){if(w<=0||a<0||a>=t.w||b<0||b>=t.h)continue;const h=t.ground[b*t.w+a];if(h!==-32768){total+=h*w;weight+=w;}}
 return weight>.499999?total/weight:null;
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
function makePlayback(points,links,models){
 const latest=new Map(),tracks=[];let count=0,thermal=0;
 for(const [i,j] of links){
  const a=points[i],b=points[j],v0=a.ground_speed_mps,v1=b.ground_speed_mps,model=models.get(i);
  if(!model||model[1]!==j||![v0,v1].every(v=>Number.isFinite(v)&&v>=0&&v<=MAX_GPS_SPEED)||v0+v1<=0)continue;
  const d=model[5],ta=utcSeconds(a),tb=utcSeconds(b),duration=tb-ta;
  if(!Number.isFinite(duration)||duration<=0||!Number.isFinite(d)||d<=0)continue;
  let tr=latest.get(a.track_id);
  if(!tr||ta-tr.endUTC>PASSAGE_GAP){
   tr={segments:[],duration:0,distance:0,source:a.source,trackId:a.track_id,startUTC:ta,endUTC:ta,startSeason:seasonalSeconds(ta)};
   tracks.push(tr);latest.set(a.track_id,tr);
  }
  const start=ta-tr.startUTC,from=tr.distance;
  tr.segments.push({i,j,a,b,v0,v1,d,duration,start,end:start+duration,from,to:from+d,model});
  tr.duration=tb-tr.startUTC;tr.endUTC=tb;tr.distance+=d;count++;if(model[2]===1)thermal++;
 }
 let maxPieces=0;
 for(const tr of tracks){
  let left=0,pieces=0,peak=0;const segs=tr.segments;
  for(let k=0;k<segs.length;k++){
   pieces+=segs[k].model[6].length-1;
   while(left<k&&segs[k].to-segs[left].to>=TRAIL_METERS){pieces-=segs[left++].model[6].length-1;}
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
function trailAlpha(distance,at){return .92*Math.max(0,1-(distance-at)/TRAIL_METERS)**.65;}
function playbackState(track,elapsed){
 if(elapsed<0||!track.segments.length)return {head:null,trail:[],distance:0};
 const t=Math.min(elapsed,track.duration),segs=track.segments;
 let lo=0,hi=segs.length-1;
 while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(segs[mid].start<=t)lo=mid;else hi=mid-1;}
 const seg=segs[lo],u=progressAt(seg,t),paused=t>=seg.end,head={seg,u,paused,finished:elapsed>=track.duration},trail=[],distance=seg.from+seg.d*u,oldest=Math.max(0,distance-TRAIL_METERS);
 for(let k=lo;k>=0;k--){
  const s=segs[k];if(s.to<=oldest)break;
  const u0=Math.max(0,(oldest-s.from)/s.d),u1=k===lo?u:1;
  if(u1>u0)trail.push({seg:s,u0,u1,a0:trailAlpha(distance,s.from+u0*s.d),a1:trailAlpha(distance,s.from+u1*s.d)});
 }
 return {head,trail,distance};
}

function mount(map,host,auth,onExpired){
 if(!route()||!auth())return null;
 const abort=new AbortController(),doc=root.document,T=root.THREE,ML=root.maplibregl;
 let db=null,disposed=false,loading=false,generation=0,registered=false,scene,camera,renderer,geometry=[],originMatrix,pointObject,lineObject,trailObject,birdObject,curtainObject,columnObject,cumulativeObject,cumulativeCurtainObject,popup=null,terrainStamp="",animationTracks=[],cachedSegments=new Set(),animationTime=0,lastFrame=null,playbackCount=0,thermalCount=0,clockMeta={start:0,total:0},cumTimes=[],cumPieces=[],cumCurtainOffsets=null,clock=0,paused=false,filterStamp="",kdeCache=null,kdeTiles=[],volumeInput=null,volumeGrid=null,volumeStamp="",volumeJob=0,volumeMesh=null,volumePending=null,volumeRenderJob=0,volumeRenderKey="",volumeSurfaces=new Map(),volumeSurfaceBytes=0;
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
 const [visL,visible]=check("Покажи GPS",true),[pointL,showPoints]=check("Покажи всички GPS точки",true),[linksL,showLinks]=check("Връзки между измерени точки (3D)",false),[animateL,animate]=check("Анимирай точки и следи (3D, модел)",!(root.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches)),[cumL,showCum]=check("Натрупана следа до общото време",true),[cumCurtainL,showCumCurtain]=check("Полупрозрачна проекция на натрупаната следа до DEM",false),[columnL,showColumn]=check("Полупрозрачна проекция до DEM",true),[footL,footprints]=check("2D проекции на точки с височина",false),[unknownL,unknown]=check("Точки без надеждна височина (само 2D)",true),[reviewL,review]=check("Покажи височини за проверка (само 2D)",false);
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
 const [volumeL,showVolume]=check("KDE 3D — обемна плътност по AGL",false),volumeSettings=make("div"),volumeH=make("select"),volumeZ=make("select"),volumeMax=make("select"),volumeThreshold=make("select"),volumeInfo=make("small");
 volumeSettings.style.cssText="display:none;gap:4px;padding:5px 0 7px 12px";
 const volumeSelect=(s,caption,values,initial,suffix)=>{s.setAttribute("aria-label",caption);for(const n of values)opt(s,String(n),n==="auto"?"Автоматично според данните":suffix===" km"&&n<1?(n*1000)+" m":n+suffix);s.value=String(initial);const l=make("label",caption);l.append(s);return l;};
 volumeSettings.append(volumeSelect(volumeH,"3D хоризонтално σ",[.5,1,2,5],1," km"),volumeSelect(volumeZ,"3D вертикално σ",["auto",25,50,100,200],"auto"," m"),volumeSelect(volumeMax,"Максимална височина AGL",["auto",300,600,1200,3000,6000],"auto"," m"),volumeSelect(volumeThreshold,"Външна повърхност (% от максимума)",[1,2,5,10,20,40,60],2,"%"),volumeInfo,make("small","Плавни изоповърхности на сумарния 3D KDE: синьо — ниска, зелено — средна, оранжево — висока плътност (km/km³). Гаусово ядро по проверените 3D GPS връзки, без симулирани спирали; AGL по DEM на проби ≤100 m. Автоматично σz: 2 × 90-и персентил на съседните AGL изменения (20–120 m, закръглено до 10 m). Релефна мрежа 500 m с изходен DEM и наличен текущ DEM при близък изглед. Не е риск от сблъсък."));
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
 const note=make("small","AGL = GPS EGM96 − DEM. Светлата следа избледнява до нула на 50 km; натрупаната моделна траектория остава като по-бледа линия до текущия общ момент, независимо от анимацията. Нейната полупрозрачна DEM проекция се включва отделно и използва наличните моделни проби на терена. Общ часовник с един множител за всички прелети; при относително време началата се изравняват, без да се изравняват продължителностите. Сезонната ос обединява години по календарна дата, историческата пази UTC. Прекъсване >24 h отделя епизод; при липса на измервания точката е избледняла на последната известна позиция. Пропуски не се свързват. Спиралите са условен DEM-проверен модел, не измерено поведение.");
 const controls=make("div");controls.style.cssText="display:none;gap:6px";controls.append(visL,pointL,source,track,start,end,minAGL,maxAGL,kdeL,kdeSettings,volumeL,volumeSettings,linksL,animateL,cumL,cumCurtainL,axisL,speedL,clockLabel,seek,timeControls,columnL,live,footL,unknownL,reviewL,zoom,clear,note);
 body.append(remote,ll,status,controls);panel.append(body);host.append(panel);
 const currentTheme=()=>doc.documentElement.getAttribute("data-theme")==="light"?"light":"dark";
 const themeObserver=new root.MutationObserver(()=>{if(active()&&map.getSource(POINTS))sync();});
 themeObserver.observe(doc.documentElement,{attributes:true,attributeFilter:["data-theme"]});
 function active(){return !disposed&&route()&&!!auth()&&!!db&&visible.checked;}
 function remove(){
  popup?.remove();popup=null;
  removeKDE();clearVolume(true);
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
 function disposeGeometry(){live.hidden=true;for(const g of geometry)g.dispose();geometry=[];for(const o of [pointObject,lineObject,trailObject,birdObject,curtainObject,columnObject,cumulativeObject,cumulativeCurtainObject])if(o){scene?.remove(o);o.material.dispose();}pointObject=lineObject=trailObject=birdObject=curtainObject=columnObject=cumulativeObject=cumulativeCurtainObject=null;animationTracks=[];cumTimes=[];cumPieces=[];cumCurtainOffsets=null;cachedSegments.clear();}
 const layer={id:ID,type:"custom",renderingMode:"3d",
 onAdd(m,gl){if(!T||!ML)return;scene=new T.Scene();camera=new T.Camera();renderer=new T.WebGLRenderer({canvas:m.getCanvas(),context:gl,antialias:true});renderer.autoClear=false;rebuild3d();},
 render(gl,matrix){
  if(!active()||!renderer||root.wxMode!=="3d"||!originMatrix){lastFrame=null;return;}
  const mat=matrix?.defaultProjectionData?.mainMatrix||matrix;if(!mat||mat.length!==16)return;
  camera.projectionMatrix.fromArray(mat).multiply(originMatrix);
  const c=map.getCanvas(),dpr=c.clientWidth?c.width/c.clientWidth:1;
  for(const o of [lineObject,trailObject,birdObject,columnObject,cumulativeObject])if(o){const u=o.material.uniforms;if(u.uResolution)u.uResolution.value.set(c.width,c.height);if(u.uWidth)u.uWidth.value=(o===columnObject?4.5:1.75)*dpr;if(u.uSize)u.uSize.value=4*dpr;}
  const now=(root.performance?.now?.()||0)/1000,playing=animate.checked&&!paused&&clock<clockMeta.total&&animationTracks.length>0&&doc.visibilityState!=="hidden";
  if(playing){if(lastFrame!==null)animationTime+=Math.min(.2,Math.max(0,now-lastFrame));lastFrame=now;}else lastFrame=null;
  if(pointObject)pointObject.visible=showPoints.checked;if(lineObject)lineObject.visible=showLinks.checked;
  updatePlayback();renderer.resetState();renderer.render(scene,camera);
  if(playing&&clock<clockMeta.total)map.triggerRepaint();
 },
 onRemove(){dropVolumeMesh();disposeGeometry();renderer?.dispose();scene=camera=renderer=originMatrix=null;lastFrame=null;}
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
  const pos=[],col=[];for(const i of indices){pos.push(...xy(i));const c=new T.Color(themeColor(db.points[i].source,currentTheme()));col.push(c.r,c.g,c.b);}
  const g=new T.BufferGeometry();g.setAttribute("position",new T.Float32BufferAttribute(pos,3));g.setAttribute("color",new T.Float32BufferAttribute(col,3));geometry.push(g);
  pointObject=new T.Points(g,new T.PointsMaterial({vertexColors:true,size:4,sizeAttenuation:false}));pointObject.frustumCulled=false;pointObject.visible=showPoints.checked;scene.add(pointObject);
  if(view.links.length){
   lineObject=makeRibbon(view.links.length,false);
   for(let k=0;k<view.links.length;k++){const [i,j]=view.links[k],c=new T.Color(themeColor(db.points[i].source,currentTheme()));writeRibbon(lineObject,k,xy(i),xy(j),c,.58,.58);}
   flushRibbon(lineObject,view.links.length,false);lineObject.visible=showLinks.checked;
   const playback=makePlayback(db.points,view.links,db.models);playbackCount=playback.count;thermalCount=playback.thermal;clockMeta=playback.axes[axisSelect.value];
   const project=(p,ground)=>{
    let display=ground;if(canSample&&bounds.contains([p[0],p[1]])){try{const d=map.queryTerrainElevation([p[0],p[1]]);if(Number.isFinite(d))display=d;}catch(_){}}
    const top=ML.MercatorCoordinate.fromLngLat([p[0],p[1]],display+Math.max(0,p[2]-ground)),bottom=ML.MercatorCoordinate.fromLngLat([p[0],p[1]],display);
    return {top:[top.x-base.x,top.y-base.y,top.z],ground:[bottom.x-base.x,bottom.y-base.y,bottom.z],agl:Math.max(0,p[2]-ground)};
   };
   animationTracks=playback.tracks.map(tr=>({...tr,project,color:new T.Color(themeColor(tr.source,currentTheme()))}));
   if(playbackCount){
    trailObject=makeRibbon(playback.maxPieces,true);birdObject=makeDots(animationTracks.length);curtainObject=makeCurtain(playback.maxPieces);
    columnObject=makeRibbon(animationTracks.length,true);columnObject.userData.veBirdGpsTrail=false;columnObject.userData.veBirdGpsColumn=true;columnObject.renderOrder=4;
    // Retain the model geometry (including spirals) after the bright 50 km trail fades.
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
  buildVolumeMesh();
 }
 function wantedVolume(){return JSON.stringify([filterStamp,volumeH.value,volumeZ.value,volumeMax.value]);}
 function disposeVolumeMesh(){if(volumeMesh){volumeMesh.parent?.remove(volumeMesh);for(const o of volumeMesh.children){o.geometry?.dispose();o.material?.dispose();}volumeMesh=null;}}
 function dropVolumeMesh(){volumeRenderJob++;volumeRenderKey="";disposeVolumeMesh();}
 function clearVolume(all=false){volumeJob++;dropVolumeMesh();volumeGrid=null;volumeStamp="";volumeSurfaces.clear();volumeSurfaceBytes=0;if(all){volumeInput=null;volumePending=null;}}
 const delayVolume=()=>new Promise(r=>root.setTimeout(r,0));
 async function syncVolume(){
  volumeSettings.style.display=showVolume.checked?"grid":"none";
  if(!active()||!showVolume.checked){clearVolume();return;}
  const stamp=wantedVolume();if(volumeGrid&&volumeStamp===stamp){buildVolumeMesh();map.triggerRepaint();return;}
  const job=++volumeJob,owner=db;dropVolumeMesh();volumeGrid=null;volumeStamp="";volumeSurfaces.clear();volumeSurfaceBytes=0;volumeInfo.textContent="Зареждане и проверка на частните 3D AGL проби…";
  const alive=()=>job===volumeJob&&active()&&showVolume.checked&&owner===db;
  try{
   if(!volumeInput){if(!volumePending)volumePending=readKDE3D(owner,auth,abort.signal);const pending=volumePending;try{const input=await pending;if(!alive())return;volumeInput=input;}finally{if(volumePending===pending)volumePending=null;}}
   if(!alive())return;
   volumeInfo.textContent="Сумиране на ядрата по траекториите…";await delayVolume();if(!alive())return;
   const grid=volumeKDE(owner.points,view.links,volumeInput,Number(volumeH.value),volumeZ.value==="auto"?"auto":Number(volumeZ.value),volumeMax.value==="auto"?"auto":Number(volumeMax.value),true);
   if(!grid){volumeInfo.textContent="Няма проверени връзки за избраните филтри.";return;}
   let last=root.performance.now();for(let i=0;i<grid.tiles.length;i++){accumulateTile(grid,grid.tiles[i]);if(root.performance.now()-last>35){volumeInfo.textContent="Сумиране на ядрата · "+Math.round(100*(i+1)/grid.tiles.length)+"%";await delayVolume();if(!alive())return;last=root.performance.now();}}
   if(!alive())return;volumeStamp=stamp;volumeGrid=grid;
   if(!(grid.peak>0)){volumeInfo.textContent="Няма плътност в избрания обхват и филтри.";return;}buildVolumeMesh();map.triggerRepaint();
  }catch(e){if(alive())volumeInfo.textContent="KDE 3D: "+e.message;}
 }
 function rememberSurface(key,s){const bytes=s.positions.byteLength+s.indices.byteLength;volumeSurfaces.set(key,s);volumeSurfaceBytes+=bytes;while(volumeSurfaceBytes>64*1024*1024&&volumeSurfaces.size>1){const first=volumeSurfaces.keys().next().value,old=volumeSurfaces.get(first);volumeSurfaces.delete(first);volumeSurfaceBytes-=old.positions.byteLength+old.indices.byteLength;}}
 function visibleVolumeTiles(g){const b=map.getBounds?.();if(!b)return g.tiles;const x0=kdeProject({lon:Math.max(-180,b.getWest()),lat:42})[0],x1=kdeProject({lon:Math.min(180,b.getEast()),lat:42})[0],y0=kdeProject({lon:25,lat:Math.max(-85,b.getSouth())})[1],y1=kdeProject({lon:25,lat:Math.min(85,b.getNorth())})[1],side=VOL_TILE*g.cell,margin=side;
  return g.tiles.filter(t=>(t.tx+1)*side>=x0-margin&&t.tx*side<=x1+margin&&(t.ty+1)*side>=y0-margin&&t.ty*side<=y1+margin);}
 async function buildVolumeMesh(){
  if(!showVolume.checked||!volumeGrid||!volumeInput||!scene||!originMatrix||!active()||volumeStamp!==wantedVolume()){if(volumeMesh&&volumeStamp!==wantedVolume())dropVolumeMesh();return;}
  if(root.wxMode!=="3d")return;
  const g=volumeGrid,cut=Number(volumeThreshold.value)/100,zoom=map.getZoom(),step=zoom>=10?1:2,zStep=zoom>=10?1:2,tiles=visibleVolumeTiles(g).filter(t=>t.renderPeak>=cut*g.peak),levels=[cut,Math.min(.9,Math.max(cut*3,.12)),Math.min(.98,Math.max(cut*6,.45))].filter((v,i,a)=>i===0||v>a[i-1]+1e-6),key=JSON.stringify([volumeStamp,cut,step,zStep,currentTheme(),terrainStamp,originMatrix.elements[12],originMatrix.elements[13],tiles.map(t=>[t.tx,t.ty])]);
  if(volumeRenderKey===key)return;const job=++volumeRenderJob,renderScene=scene;volumeRenderKey=key;const alive=()=>job===volumeRenderJob&&g===volumeGrid&&showVolume.checked&&active()&&scene===renderScene&&volumeStamp===wantedVolume();
  const parts=levels.map(()=>[]);let last=root.performance.now();volumeInfo.textContent="Извличане на плавните 3D повърхности…";
  try{
   for(let i=0;i<tiles.length;i++){const t=tiles[i];let f=null;for(let k=0;k<levels.length;k++){const rel=levels[k];if(t.renderPeak<rel*g.peak)continue;const id=[t.tx,t.ty,step,zStep,rel].join(":"),cached=volumeSurfaces.get(id);let m=cached;if(!m){if(!f)f=volumeTile(g,t);m=volumeSurface(g,t,f,rel*g.peak,step,zStep);rememberSurface(id,m);}if(m.indices.length)parts[k].push(m);}if(root.performance.now()-last>35){volumeInfo.textContent="Извличане на обема · "+Math.round(100*(i+1)/Math.max(1,tiles.length))+"%";await delayVolume();if(!alive())return;last=root.performance.now();}}
   if(!alive())return;const group=new T.Group(),terrain=volumeInput.terrain,ox=originMatrix.elements[12],oy=originMatrix.elements[13],tr=map.getTerrain?.(),bounds=map.getBounds?.(),ready=zoom>=12&&terrainReady(tr),liveGround=new Map();let totalFaces=0;
   // Interpolate the private 500 m DEM; close views may additionally use the already
   // loaded display DEM. No remote requests are made for private trajectory coordinates.
   const sampleLive=(x,y)=>{const key=x+":"+y;if(liveGround.has(key))return liveGround.get(key);let d=terrainAt3D(terrain,x,y),lon=kdeLon(x),lat=kdeLat(y);if(ready&&bounds?.contains([lon,lat]))try{const z=map.queryTerrainElevation([lon,lat]);if(Number.isFinite(z))d=z;}catch(_){}liveGround.set(key,d);return d;};
   const groundAt=(x,y)=>{if(!ready||!bounds?.contains([kdeLon(x),kdeLat(y)]))return terrainAt3D(terrain,x,y);const cell=.125,i=Math.floor(x/cell)*cell,j=Math.floor(y/cell)*cell,u=x/cell-Math.floor(x/cell),v=y/cell-Math.floor(y/cell),a=sampleLive(i,j),b=sampleLive(i+cell,j),c=sampleLive(i,j+cell),d=sampleLive(i+cell,j+cell);if([a,b,c,d].some(v=>v===null))return terrainAt3D(terrain,x,y);return (a*(1-u)+b*u)*(1-v)+(c*(1-u)+d*u)*v;};
   for(let k=levels.length-1;k>=0;k--){const list=parts[k];if(!list.length)continue;const n=list.reduce((s,p)=>s+p.positions.length/3,0),nidx=list.reduce((s,p)=>s+p.indices.length,0),pos=new Float32Array(n*3),indices=new Uint32Array(nidx),valid=new Uint8Array(n);let off=0,ii=0;
    for(const part of list){const a=part.positions;for(let i=0;i<a.length;i+=3){const x=a[i],y=a[i+1],z=a[i+2],d=groundAt(x,y);if(d!==null){const v=ML.MercatorCoordinate.fromLngLat([kdeLon(x),kdeLat(y)],d+1000*z);pos.set([v.x-ox,v.y-oy,v.z],3*off+i);valid[off+i/3]=1;}}
     for(let i=0;i<part.indices.length;i+=3){const a=off+part.indices[i],b=off+part.indices[i+1],c=off+part.indices[i+2];if(valid[a]&&valid[b]&&valid[c]){indices[ii++]=a;indices[ii++]=b;indices[ii++]=c;}}off+=a.length/3;
     if(root.performance.now()-last>35){await delayVolume();if(!alive()){for(const o of group.children){o.geometry.dispose();o.material.dispose();}return;}last=root.performance.now();}
    }
    if(ii===0)continue;const geo=new T.BufferGeometry();geo.setAttribute("position",new T.BufferAttribute(pos,3));geo.setIndex(new T.BufferAttribute(indices.subarray(0,ii),1));geo.computeVertexNormals();geo.computeBoundingSphere();
    const palette=currentTheme()==="light"?[0x395cba,0x07a88c,0xec5628]:[0x4ab7ff,0x26efc5,0xffa143],colors=new T.Color(palette[Math.min(k,2)]),opacity=[.17,.23,.38][Math.min(k,2)];
    const mat=new T.ShaderMaterial({transparent:true,depthTest:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,uniforms:{uColor:{value:colors},uOpacity:{value:opacity}},vertexShader:`varying vec3 vNormal;void main(){vNormal=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,fragmentShader:`uniform vec3 uColor;uniform float uOpacity;varying vec3 vNormal;void main(){vec3 n=normalize(vNormal);float shade=.63+.37*abs(dot(n,normalize(vec3(.4,.25,.88))));gl_FragColor=vec4(uColor*shade,uOpacity);
     #include <tonemapping_fragment>
     #include <colorspace_fragment>
    }`});const mesh=new T.Mesh(geo,mat);mesh.renderOrder=-5+(levels.length-1-k);mesh.frustumCulled=false;mesh.userData.veBirdGpsVolumeSurface=true;mesh.userData.isoDensity=levels[k]*g.peak;group.add(mesh);totalFaces+=ii/3;
   }
   if(!alive()){for(const o of group.children){o.geometry.dispose();o.material.dispose();}return;}disposeVolumeMesh();group.userData.veBirdGpsVolume=true;group.userData.triangles=totalFaces;group.userData.surfaceCount=group.children.length;volumeMesh=group;scene.add(group);map.triggerRepaint();
   const fmt=v=>v.toLocaleString("bg-BG",{maximumSignificantDigits:3});volumeInfo.textContent="σz "+g.sigmaZ+" m · до "+g.maxAGL+" m AGL · мрежа "+Math.round(g.cell*1000)+" × "+Math.round(g.cell*1000)+" × "+Math.round(g.dz*1000)+" m · максимум "+fmt(g.peak)+" km/km³. Повърхности: "+levels.map(v=>fmt(v*g.peak)).join(" / ")+" km/km³"+(step>1?" · обзорна детайлност":"");
  }catch(e){if(alive()){volumeRenderKey="";volumeInfo.textContent="3D повърхности: "+e.message;}}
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
 function updatePlayback(){
  clock=commonClock(clockMeta.total,animationTime,playbackSpeed.value);
  seek.value=String(clockMeta.total?Math.round(10000*clock/clockMeta.total):0);
  const hh=Math.floor(clock/3600),mm=Math.floor(clock/60)%60,ss=Math.floor(clock)%60;
  const formatted=axisSelect.value==="relative"?hh+" h "+String(mm).padStart(2,"0")+" m "+String(ss).padStart(2,"0")+" s":new Date((clockMeta.start+clock)*1000).toISOString().slice(axisSelect.value==="season"?5:0,16).replace("T"," ")+" UTC";
  const label="Общо време: "+formatted;if(clockLabel.textContent!==label)clockLabel.textContent=label;
  playPause.textContent=clock>=clockMeta.total?"Повтори":paused?"Продължи":"Пауза";
  if(cumulativeObject){let lo=0,hi=cumTimes.length;while(lo<hi){const mid=(lo+hi)>>1;if(cumTimes[mid]<=clock)lo=mid+1;else hi=mid;}flushRibbon(cumulativeObject,lo,false);cumulativeObject.visible=showCum.checked;
   if(showCumCurtain.checked){buildCumCurtain();if(cumulativeCurtainObject){flushCurtain(cumulativeCurtainObject,cumCurtainOffsets[lo],false);cumulativeCurtainObject.visible=true;}}
   else dropCumCurtain();
  }
  if(!trailObject||!birdObject||!curtainObject||!columnObject){live.hidden=true;return;}
  trailObject.visible=animate.checked;birdObject.visible=animate.checked&&showPoints.checked;curtainObject.visible=animate.checked&&showColumn.checked;columnObject.visible=animate.checked&&showColumn.checked&&showPoints.checked;if(!animate.checked){live.hidden=true;return;}
  let liveText="";let tails=0,heads=0,curtains=0,columns=0;const nowCached=new Set();const zoomNow=map.getZoom(),bounds=map.getBounds();
  for(const tr of animationTracks){
   const elapsed=trackElapsed(tr,clock,axisSelect.value,clockMeta),state=playbackState(tr,elapsed),c=tr.color;
   for(const t of state.trail){
    const s=t.seg,arc=pathArc(s),n=arc.length-1;nowCached.add(s);
    // At national scales decimate dense ground samples, never drop entire trajectories.
    // Near the active map view retain every DEM sample and every spiral vertex.
    const detailed=zoomNow>=12&&(bounds.contains([s.a.lon,s.a.lat])||bounds.contains([s.b.lon,s.b.lat]));
    const stride=detailed?1:(s.model[3]?3:6),parts=[t.u0];
    let l=0,h=n;while(l<h){const mid=(l+h)>>1;if(arc[mid]<=t.u0)l=mid+1;else h=mid;}
    for(let k=l;k<n&&arc[k]<t.u1;k+=stride)parts.push(arc[k]);parts.push(t.u1);
    let a=arcAt(tr,s,parts[0]),alpha=trailAlpha(state.distance,s.from+parts[0]*s.d);
    for(let k=1;k<parts.length;k++){const u=parts[k],b=arcAt(tr,s,u),al=trailAlpha(state.distance,s.from+u*s.d);
     if(s.model[3]||detailed)writeRibbon(trailObject,tails++,a.top,b.top,c,alpha,al);
     if(showColumn.checked)writeCurtain(curtainObject,curtains++,a,b,c,alpha,al);
     a=b;alpha=al;
    }
    if(!s.model[3]&&!detailed){const p=arcAt(tr,s,t.u0),q=arcAt(tr,s,t.u1);writeRibbon(trailObject,tails++,p.top,q.top,c,t.a0,t.a1);}
   }
   if(state.head&&showPoints.checked){const {seg,u}=state.head,p=arcAt(tr,seg,u);nowCached.add(seg);if(animationTracks.length===1){const t=Math.min(elapsed,tr.duration),phase=Math.min(1,Math.max(0,(t-seg.start)/seg.duration)),v=seg.v0+(seg.v1-seg.v0)*phase;liveText=state.head.paused?"Последна известна позиция (пауза или край)":"Модел: "+(["пряк / активен","термично реене","планиране"][seg.model[2]])+" · AGL "+Math.round(p.agl)+" m · интерп. GPS скорост "+v.toFixed(1)+" m/s";}writeDot(birdObject,heads++,p.top,c,state.head.paused?.35:1);if(showColumn.checked&&!state.head.paused)writeRibbon(columnObject,columns++,p.ground,p.top,c,.10,.55);}
  }
  live.hidden=!liveText;if(liveText&&live.textContent!==liveText)live.textContent=liveText;
  for(const s of cachedSegments)if(!nowCached.has(s))s.renderNodes=null;cachedSegments=nowCached;
  flushRibbon(trailObject,tails,true);flushCurtain(curtainObject,curtains);flushRibbon(columnObject,columns,true);flushDots(birdObject,heads);
 }

 function sync(){
  if(!active()){remove();return;}
  const fstamp=JSON.stringify([source.value,track.value,start.value,end.value,minAGL.value,maxAGL.value,review.checked]);if(fstamp!==filterStamp){filterStamp=fstamp;animationTime=0;lastFrame=null;paused=false;}
  view=filtered(db,{source:source.value,track:track.value,start:start.value,end:end.value,includeReview:review.checked,minAGL:minAGL.value,maxAGL:maxAGL.value});terrainStamp="";
  const data=fc(view.indices.map(i=>{const p=db.points[i];return {type:"Feature",id:i,geometry:{type:"Point",coordinates:[p.lon,p.lat]},properties:{idx:i,hasZ:renderable(p),color:"#"+themeColor(p.source,currentTheme()).toString(16).padStart(6,"0")}};}));
  if(!map.getSource(POINTS))map.addSource(POINTS,{type:"geojson",data});else map.getSource(POINTS).setData(data);
  if(!map.getLayer(KNOWN))map.addLayer({id:KNOWN,type:"circle",source:POINTS,filter:["==",["get","hasZ"],true],paint:{"circle-color":["get","color"],"circle-radius":3,"circle-opacity":0.65}});
  if(!map.getLayer(UNKNOWN))map.addLayer({id:UNKNOWN,type:"circle",source:POINTS,filter:["==",["get","hasZ"],false],paint:{"circle-color":"#a8a8a8","circle-radius":3,"circle-stroke-width":1,"circle-stroke-color":"#333333","circle-opacity":0.8}});
  if(T&&ML&&!map.getLayer(ID))map.addLayer(layer);
  syncKDE();viewVisibility();rebuild3d();syncVolume();map.triggerRepaint();
  const zCount=view.indices.reduce((sum,i)=>sum+(renderable(db.points[i])?1:0),0),aCount=view.indices.reduce((sum,i)=>sum+(Number.isFinite(db.points[i].agl_m)?1:0),0);status.textContent=view.indices.length.toLocaleString("bg-BG")+" GPS точки · "+aCount.toLocaleString("bg-BG")+" с AGL · "+zCount.toLocaleString("bg-BG")+" в 3D · "+view.links.length.toLocaleString("bg-BG")+" връзки · "+playbackCount.toLocaleString("bg-BG")+" в симулацията · "+thermalCount.toLocaleString("bg-BG")+" моделни спирали · "+animationTracks.length.toLocaleString("bg-BG")+" прелета." ;
 }
 function viewVisibility(){if(!active()){if(db)remove();return;}const set=(id,value)=>{if(map.getLayer(id)&&map.getLayoutProperty(id,"visibility")!==value)map.setLayoutProperty(id,"visibility",value);};if(pointObject)pointObject.visible=showPoints.checked;set(KNOWN,showPoints.checked&&(root.wxMode!=="3d"||footprints.checked||!T)?"visible":"none");set(UNKNOWN,showPoints.checked&&unknown.checked?"visible":"none");footprints.disabled=unknown.disabled=!showPoints.checked;}
 function onIdle(){
  viewVisibility();if(!active()||!scene||root.wxMode!=="3d")return;
  const t=map.getTerrain?.(),b=map.getBounds?.(),z=map.getZoom?.(),ready=terrainReady(t);
  const stamp=ready?JSON.stringify([t.source,t.exaggeration,z,b?.getWest(),b?.getSouth(),b?.getEast(),b?.getNorth()]):"offline";
  if(stamp!==terrainStamp){terrainStamp=stamp;rebuild3d();map.triggerRepaint();}
  if(showVolume.checked)buildVolumeMesh();
 }
 function onTerrainData(e){if(e.sourceId===map.getTerrain?.()?.source&&!map.isMoving?.()&&terrainReady(map.getTerrain?.()))onIdle();}
 function click(e){if(!active()||root.wxRulerOn||root.wxAreaMode||e.originalEvent?.shiftKey||e.defaultPrevented)return;const layers=[KNOWN,UNKNOWN].filter(id=>map.getLayer(id)&&map.getLayoutProperty(id,"visibility")!=="none");if(!layers.length)return;
 const f=map.queryRenderedFeatures(e.point,{layers})[0];if(!f)return;const p=db.points[Number(f.properties.idx)];if(!p)return;
 const box=make("div");for(const [k,v] of [["Бял щъркел",p.track_id],["UTC",p.timestamp_utc],["Източник",p.source_keys.join(", ")],["GPS елипсоид (m)",p.h_ellipsoid_m],["Надморска височина EGM96 (m)",p.h_egm96_m],["Релеф DEM (m)",p.dem_m],["Височина над терена AGL (m)",p.agl_m],["Контрол на височината",p.vertical_qc],["Скорост m/s",p.ground_speed_mps],["Поведение (код)",p.behaviour_code]]){box.append(make("div",k+": "+(v??"неуточнено")));}popup?.remove();popup=new ML.Popup({maxWidth:"300px"}).setLngLat([p.lon,p.lat]).setDOMContent(box).addTo(map);}
 async function load(read){if(!route()||!auth()||disposed||loading)return;loading=true;const g=++generation;remote.disabled=local.disabled=true;status.textContent="Проверка и зареждане на личния архив…";try{
  const result=await loadFiles(read);if(disposed||g!==generation||!route()||!auth())return;remove();db=result;animationTime=0;lastFrame=null;clock=0;paused=false;filterStamp="";source.replaceChildren();track.replaceChildren();opt(source,"","Всички източници");for(const [k,a] of Object.entries(db.manifest.summary.sources))opt(source,k,a[0]);opt(track,"","Всички серии");for(const id of [...new Set(db.points.map(p=>p.track_id))].sort())opt(track,id,id);start.value=end.value=minAGL.value=maxAGL.value="";controls.style.display="grid";if(!registered){map.on("style.load",sync);map.on("moveend",onIdle);map.on("sourcedata",onTerrainData);map.on("idle",onIdle);map.on("click",click);registered=true;}sync();
 }catch(e){if(!disposed&&g===generation){status.textContent="GPS: "+e.message;if(e.status===401)onExpired?.();}}finally{loading=false;if(!disposed){remote.disabled=local.disabled=false;}}}
 remote.onclick=()=>load(remoteRead(auth,abort.signal));
 local.onchange=()=>{const files=new Map([...local.files].map(f=>[f.name,f]));load(async name=>{const f=files.get(name);if(!f)throw Error("Липсва "+name);return new Uint8Array(await f.arrayBuffer());});};
 for(const c of [visible,source,track,start,end,minAGL,maxAGL,footprints,unknown,review])c.onchange=sync;
 showKDE.onchange=kdeBandwidth.onchange=()=>{syncKDE();map.triggerRepaint();};
 showVolume.onchange=volumeH.onchange=volumeZ.onchange=volumeMax.onchange=syncVolume;
 volumeThreshold.onchange=()=>{dropVolumeMesh();buildVolumeMesh();map.triggerRepaint();};
 kdeOpacity.oninput=()=>{if(active())for(const {id} of kdeTiles)if(map.getLayer(id))map.setPaintProperty(id,"raster-opacity",Number(kdeOpacity.value)/100);};
 showLinks.onchange=()=>{if(pointObject)pointObject.visible=showPoints.checked;if(lineObject)lineObject.visible=showLinks.checked;map.triggerRepaint();};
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
 clear.onclick=()=>{generation++;db=null;view={indices:[],links:[]};remove();controls.style.display="none";local.value="";status.textContent="Личният GPS слой е изчистен от паметта.";};
 return {ownsClick(point){if(!active())return false;const ids=[KNOWN,UNKNOWN].filter(id=>map.getLayer(id)&&map.getLayoutProperty(id,"visibility")!=="none");try{return ids.length>0&&map.queryRenderedFeatures(point,{layers:ids}).length>0;}catch(_){return false;}},reset(){visible.checked=false;sync();},dispose(){disposed=true;generation++;themeObserver.disconnect();abort.abort();remove();if(registered){map.off?.("style.load",sync);map.off?.("moveend",onIdle);map.off?.("sourcedata",onTerrainData);map.off?.("idle",onIdle);map.off?.("click",click);registered=false;}db=null;view={indices:[],links:[]};local.value="";panel.remove();}};
}
if(typeof module==="object"&&module.exports){module.exports={validateManifest,decode,loadFiles,filtered,renderable,renderAltitude,themeColor,makePlayback,progressAt,playbackState,horizontalDistance,modelGeo,pathArc,trackElapsed,commonFactor,commonClock,trackOffset,inverseProgress,lineKDE,kdeRGBA,kdeImage,decodeKDE3D,volumeKDE,volumeTile,volumeSurface,autoVolumeVertical,terrainAt3D,remoteRead,route};return;}
root.veMountPrivateBirdGPS=mount;
})(typeof window==="object"?window:globalThis);

/* Via Eolica — publicly visible, owner-edited wind-development parcel layer.
 * Original verified geometry only. The private source is edited by its owner;
 * public visitors read an independently synchronized mirror. Credentials stay in page memory. */
(function(root){
"use strict";
const REPO="ladenspark-beep/Via-Eolica",PUBLIC_REPO="Via-Eolica/via-eolica.github.io",BRANCH="wind-parcels-data",FILE="wind-development-parcels.geojson";
const OWNER="ladenspark-beep",API="https://api.github.com",SOURCE="ve-wind-parcels",FILL=SOURCE+"-fill",LINE=SOURCE+"-line",MAX_BYTES=15*1024*1024,SELECTION=SOURCE+"-selection",SELECT_FILL=SELECTION+"-fill",SELECT_LINE=SELECTION+"-line",MAX_BOX=5000,PUBLIC_REFRESH_MS=90000;
const TITLE="Имоти за вятърна енергия";
const CATEGORIES=Object.freeze({
 turbine:Object.freeze({bg:"Устроен за ветрогенератор",en:"Designated for a wind turbine",color:"#e93c93"}),
 substation:Object.freeze({bg:"Устроен за подстанция",en:"Designated for a substation",color:"#f59e0b"}),
 prepared:Object.freeze({bg:"Подготвен за устройване за ВГ",en:"Prepared for wind turbine designation",color:"#12b9da"})
});
const ALLOWED=["cadnum","oldident","ekatte","AREA","PERIM","purpcode","purptype","usecode","usetype","propcode","proptype","cattype","scope_ekatte","province","municipality","land"];
const blank=()=>({type:"FeatureCollection",features:[]});
const hasCategory=k=>Object.prototype.hasOwnProperty.call(CATEGORIES,k);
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
 function mountPrivateRegistry(m,host,auth,onExpired){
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

if(typeof module==="object"&&module.exports){module.exports={CATEGORIES,validGeometry,makeRecord,validateCollection,replace,replaceMany,at,signature,remote,publicReader,encode,decode,BRANCH,FILE,OWNER,REPO,PUBLIC_REPO,MAX_BYTES,HISTORY_BRANCH,HISTORY_SEED,HISTORY_FIELDS,investorKey,investorColor,validHistoryFeature,validateHistoryEdits,historyView,makeManualHistoryFeature,historyChange,historyRemote,histSig,REGISTRY_SEED,REGISTRY_CLASSES,REG_TABLES,registryMan,validateRegistryData,registryRemote};return;}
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
// Public UI has no password field, editor controls, selection or write path.
function mountPublic(m,host){
 if(root.veWindParcels)return root.veWindParcels;
 let collection=blank(),commit=null,loaded=false,loading=false,lastAttempt=0;
 const reader=publicReader((...args)=>root.fetch(...args));
 const section=node("section");section.className="psec";section.id="veWindParcelsPanel";
 const details=node("details");details.append(node("summary",TITLE));section.append(details);
 const toggle=node("input");toggle.type="checkbox";toggle.id="veWindParcelsToggle";toggle.checked=true;
 const label=node("label");label.style.cssText="display:flex;align-items:center;gap:6px;margin:6px 0";label.append(toggle,node("span","Покажи класифицираните имоти"));details.append(label);
 const legend=node("div");legend.style.cssText="display:grid;gap:5px;margin:8px 0";
 for(const info of Object.values(CATEGORIES)){const row=node("div"),sw=node("span");row.style.cssText="display:flex;align-items:center;gap:6px";sw.style.cssText="display:inline-block;width:15px;height:12px;flex-shrink:0;border:1px solid "+info.color+";background:"+info.color;sw.setAttribute("aria-hidden","true");row.append(sw,node("span",info.bg));legend.append(row);}
 const status=node("small");status.setAttribute("role","status");status.style.display="block";
 const note=node("small","Ръчно въведен статус във Via Eolica — не е официален атрибут на кадастъра.");note.style.display="block";details.append(legend,status,note);host.append(section);
 function applyVisibility(){
  for(const id of [FILL,LINE])if(m.getLayer(id))m.setLayoutProperty(id,"visibility",loaded&&toggle.checked?"visible":"none");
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
  popupContent(id){if(!loaded||!toggle.checked)return null;const f=at(collection,id);if(!f)return null;const box=node("div");box.className="ve-wind-parcels-public-popup";box.dataset.cadnum=id;box.style.cssText="display:grid;gap:6px;border-top:1px solid #8885;margin:8px 0;padding-top:8px";box.append(node("strong","Статус във Via Eolica"),node("span",CATEGORIES[f.properties.wind_status].bg));return box;},
  reset(){toggle.checked=false;applyVisibility();},
  legend:()=>loaded&&toggle.checked?{id:"wind-parcels",title:TITLE,entries:Object.values(CATEGORIES).map(x=>({label:x.bg,background:x.color}))}:null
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
 const legend=node("div");legend.style.cssText="display:grid;gap:5px;margin:8px 0";
 for(const info of Object.values(CATEGORIES)){const row=node("div"),sw=node("span");row.style.cssText="display:flex;align-items:center;gap:6px";sw.style.cssText="display:inline-block;width:15px;height:12px;flex-shrink:0;border:1px solid "+info.color+";background:"+info.color;sw.setAttribute("aria-hidden","true");row.append(sw,node("span",info.bg));legend.append(row);}
 details.append(legend);
 const status=node("div","Зареждане на личния слой…");status.setAttribute("role","status");status.style.cssText="font-size:12px;overflow-wrap:anywhere;margin:5px 0";details.append(status);
 const syncStatus=node("small");syncStatus.setAttribute("role","status");syncStatus.style.cssText="display:block;margin:5px 0";details.append(syncStatus);
 const note=node("small","Ръчно въведен статус във Via Eolica — не е официален атрибут на кадастъра.");note.style.display="block";details.append(note);
 const buttons=node("div");buttons.style.cssText="display:flex;flex-wrap:wrap;gap:5px;margin:8px 0";
 const lockButton=node("button","Заключи редактирането");lockButton.type="button";
 const boxButton=node("button","Селекция с правоъгълник");boxButton.type="button";boxButton.id="veWindBoxSelect";buttons.append(boxButton,lockButton);
 const clickToggle=node("input");clickToggle.type="checkbox";clickToggle.id="veWindClickSelect";clickToggle.checked=true;
 const clickLabel=node("label");clickLabel.style.cssText="display:flex;align-items:center;gap:6px;margin:6px 0";clickLabel.append(clickToggle,node("span","Селекция с клик"));
 details.append(clickLabel,node("small","Клик: избира един имот. Shift + клик: добавя или маха имот. Изключете селекцията с клик за балон с атрибути."),buttons);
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
 function renderAuth(){unlockButton.disabled=authBusy;cancelButton.disabled=authBusy;lockButton.disabled=saving||!!historyEditor?.busy();boxButton.disabled=clickToggle.disabled=!token||!loaded||saving||authBusy;}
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
  cancelBox();clearClickNotice();restoreBoxZoom();
  // Do not retain classified geometries in the map or any popup after logout.
  try{for(const id of [LINE,FILL])if(m.getLayer(id))m.removeLayer(id);if(m.getSource(SOURCE))m.removeSource(SOURCE);}catch(_){try{m.getSource(SOURCE)?.setData(blank());for(const id of [FILL,LINE])if(m.getLayer(id))m.setLayoutProperty(id,"visibility","none");}catch(__){}}
  section.remove();listeners.clear();root.dispatchEvent(new Event("ve-private-layer-locked"));
  document.querySelectorAll(".ve-wind-parcels-popup").forEach(el=>el.remove());
  root.veRefreshMapLegend?.();loginStatus.textContent=message||"Редактирането е заключено.";loginStatus.style.borderLeft=message?"3px solid #e35d55":"";loginStatus.style.padding=message?"6px 8px":"";showLogin();
 }
 cancelButton.onclick=()=>{const url=new URL(root.location.href);url.searchParams.delete("private");root.location.replace(url.href);};
 function applyVisibility(){
  for(const id of [FILL,LINE])if(m.getLayer(id))m.setLayoutProperty(id,"visibility",token&&loaded&&toggle.checked?"visible":"none");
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
  const expected=sha;syncBusy=true;lastSyncCheck=Date.now();
  try{const response=await root.fetch(API+"/repos/"+PUBLIC_REPO+"/contents/"+FILE+"?ref="+BRANCH,{cache:"no-store",credentials:"omit",redirect:"error",headers:{Accept:"application/vnd.github.object+json"}});
   if(!response.ok)throw new Error();const published=(await response.json()).sha;if(token&&sha===expected)syncStatus.textContent=published===expected?"Публичното копие е обновено.":"Промените очакват публично обновяване.";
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
   toggle.checked=true;clickToggle.checked=true;disableBoxZoom();applyVisibility();section.hidden=false;section.style.display="";host.append(section);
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
 let boxZoomWasEnabled=false,clickNotice=null,clickNoticeTimer=null;
 function disableBoxZoom(){boxZoomWasEnabled=!!m.boxZoom?.isEnabled?.();if(boxZoomWasEnabled)m.boxZoom.disable();}
 function restoreBoxZoom(){if(boxZoomWasEnabled)m.boxZoom?.enable?.();boxZoomWasEnabled=false;}
 function clearClickNotice(){clearTimeout(clickNoticeTimer);clickNotice?.remove();clickNotice=null;}
 function showClickNotice(message){
  say(message);clearClickNotice();clickNotice=node("div",message);clickNotice.id="veWindClickNotice";clickNotice.setAttribute("role","status");
  clickNotice.style.cssText="position:fixed;z-index:2101;top:76px;left:50%;transform:translateX(-50%);max-width:calc(100% - 32px);width:max-content;background:var(--glass-bg,#fff);color:var(--fg,#17252d);border:1px solid var(--border,#bbb);border-radius:8px;padding:8px 12px;box-shadow:0 2px 12px #0005;pointer-events:none";
  document.body.append(clickNotice);clickNoticeTimer=setTimeout(clearClickNotice,4200);
 }
 clickToggle.onchange=()=>{cancelBox();clearClickNotice();};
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
  actions.append(attributes);panel.append(count,node("small","Shift + клик: добавете или махнете имот от селекцията."),select,actions,feedback);document.body.append(panel);
  select.onchange=()=>{saveButton.disabled=!select.value||saving;};
  cancel.onclick=()=>cancelBox();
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
    setData(result);cancelBox();toggle.checked=true;applyVisibility();say("Избраните имоти са записани в личния слой.");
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
 root.addEventListener("keydown",e=>{if(e.key==="Escape"&&(drag||boxItems.length)){e.preventDefault();cancelBox();}});
 m.on("movestart",()=>invalidateBoxSelection("view"));m.on("resize",()=>invalidateBoxSelection("view"));m.on("style.load",()=>invalidateBoxSelection());
 // The primary DOM path and the cadastral map-click hook share one handler.
 // A click replaces the selection; Shift toggles. The map hook also covers
 // clients forwarding map click events instead of a native canvas click.
 const shiftCanvas=m.getCanvas?.(),shiftContainer=m.getCanvasContainer?.(),handledClicks=new WeakSet();
 function handleParcelClick(point,event){
  if(event&&handledClicks.has(event))return true;
  const multiple=!!event?.shiftKey;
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
    const result=await service.save(authToken,id,old,record);setData(result);dirty=false;toggle.checked=true;applyVisibility();say("Промяната е записана в личния слой.");feedback.textContent="Промяната е записана в личния слой.";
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
 root.veWindParcels={editor:true,hit,isHit,popupContent,handleParcelClick,setBoxSelector(selector){boxSelector=selector;},invalidateBoxSelection,isBoxSelecting:()=>!!drag,reset(){cancelBox();toggle.checked=false;applyVisibility();historyEditor?.reset();registryEditor?.reset();birdGpsEditor?.reset();},legend:()=>token&&loaded&&toggle.checked?{id:"wind-parcels",title:TITLE,entries:Object.values(CATEGORIES).map(x=>({label:x.bg,background:x.color}))}:null};
 root.addEventListener("focus",()=>{if(token&&!document.hidden)reload();});
 // A back/forward-cached page must never resurrect an unlocked private session.
 root.addEventListener("pagehide",()=>{if(token)clearSession();});
 root.setInterval(()=>{if(token&&!document.hidden)reload();},180000);
 root.setInterval(()=>{if(token&&!document.hidden)checkPublication();},30000);
 renderAuth();showLogin();return root.veWindParcels;
}
root.veWindParcelsMount=mount;
})(typeof window!=="undefined"?window:globalThis);
