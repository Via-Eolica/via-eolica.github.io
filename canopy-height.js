/* Meta/WRI CHMv2 canopy height, streamed from Taylor Geospatial's CORS COG mirror.
   3D symbols are centered on source raster pixels at native detail, not detected plants. */
(function(){
"use strict";
const ROOT="https://data.source.coop/tge-labs/meta-chm-v2/";
const R=20037508.342789244, WORLD=2*R, LIMIT=[22.2,41.0,28.8,44.4];
const DLT_ROOT="https://image.discomap.eea.europa.eu/arcgis/rest/services/GioLandPublic/HRL_DominanteLeafType_2018/ImageServer";
const DLT_LINK="https://www.eea.europa.eu/en/datahub/datahubitem-view/7e5a685c-7890-47da-910b-2942f06a287a";
const ATTR='<a href="https://registry.opendata.aws/dataforgood-fb-forestsv2/" target="_blank" rel="noopener">Meta/WRI CHMv2</a> · <a href="https://source.coop/tge-labs/meta-chm-v2" target="_blank" rel="noopener">Taylor Geospatial / Source Cooperative</a> · CC BY 4.0 · <a href="'+DLT_LINK+'" target="_blank" rel="noopener">Copernicus CLMS / EEA DLT 2018 (10 m)</a>';
// Keep the GPU workload small enough for a phone recording a 3D map.
const DESKTOP_TRIANGLES=600000, MOBILE_TRIANGLES=260000;
const MOTION_TRIANGLES=typeof window!=="undefined"&&(matchMedia("(pointer:coarse)").matches||window.innerWidth<700)?65000:150000;
const DESKTOP_POINTS=3600, MOBILE_POINTS=1600;
const BUILD_SLICE_MS=3, QUIET_MS=450;
const mobile=typeof window!=="undefined"&&(matchMedia("(pointer:coarse)").matches||window.innerWidth<700);
const pointBudget=mobile?MOBILE_POINTS:DESKTOP_POINTS;
const triangleBudget=mobile?MOBILE_TRIANGLES:DESKTOP_TRIANGLES;
// Coarsen occupied spatial cells instead of dropping isolated trees.
// Fixed Mercator scale per view, bounded number of passes. The tallest
// observed positive height in a coarse cell is retained, never amplified.
function spatialLOD(list,limit){
 if(list.length<=limit)return list;
 if(limit<1)return [];
 const scale=Math.max(.2,Math.cos(list[0].coordinates[1]*Math.PI/180));
 const points=list.map(p=>{const [x,y]=xy(...p.coordinates,0);return {p,x:x*WORLD*scale,y:y*WORLD*scale};});
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 for(const {x,y} of points){minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);}
 const w=maxX-minX,h=maxY-minY;
 let size=Math.max(list[0].spacing||1,Math.sqrt(w*h/limit),Math.max(w,h)/limit,1);
 let cells;
 do{
   cells=new Map();
   for(const {p,x,y} of points){
     const key=Math.floor((x-minX)/size)+"/"+Math.floor((y-minY)/size);
     let c=cells.get(key);
     if(!c){c={x:0,y:0,area:0,height:0,conifer:0,classified:0};cells.set(key,c);}
     const area=p.spacing*p.spacing*(p.coverage??1);
     c.x+=p.coordinates[0]*area;c.y+=p.coordinates[1]*area;c.area+=area;
     c.height=Math.max(c.height,p.height);
     if(p.leafType)c.classified+=area;
     if(p.leafType===2)c.conifer+=area;
   }
   if(cells.size<=limit)break;
   size*=1.8;
 }while(true);
 return [...cells.values()].filter(c=>c.area>0).map(c=>({coordinates:[c.x/c.area,c.y/c.area],height:c.height,spacing:size,coverage:Math.min(1,c.area/(size*size)),native:false,leafType:c.classified?(c.conifer>c.classified/2?2:1):0}));
}
// Model one compact symbol at an occupied sample, never a stretched cell.
 // Coarsen by selecting existing representatives, preserving real sample
 // positions and their observed heights. Native detail survives under budget.
function representativeSamples(list,limit){
 if(list.length<=limit)return list;
 if(limit<1)return [];
 const scale=Math.max(.2,Math.cos(list[0].coordinates[1]*Math.PI/180));
 const pts=list.map(p=>{const [x,y]=xy(...p.coordinates,0);return {p,x:x*WORLD*scale,y:y*WORLD*scale};});
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 for(const {x,y} of pts){minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);}
 let size=Math.max(1,Math.sqrt((maxX-minX)*(maxY-minY)/limit),Math.max(maxX-minX,maxY-minY)/limit);
 let cells;
 do{
   cells=new Map();
   for(const q of pts){
     const key=Math.floor((q.x-minX)/size)+"/"+Math.floor((q.y-minY)/size);
     const old=cells.get(key);
     if(!old||q.p.height>old.height)cells.set(key,q.p);
   }
   if(cells.size<=limit)break;
   size*=1.35;
 }while(true);
 return [...cells.values()];
}
function individualModel(p){
 // Coarse CHM cells indicate vegetation coverage, not tree diameter.
 // Never scale a crown to the cell's width: that produces flat square mats.
 const sample={...p,spacing:Math.min(p.spacing,1.5),coverage:undefined};
 const a=vegetationAppearance(sample);
 const d=modelDimensions(sample.height,sample.spacing,undefined,a);
 return {a,d};
}
function spreadOrder(list){
 const n=list.length;if(n<2)return list;
 let step=Math.max(1,Math.floor(n*.618));
 const gcd=(a,b)=>b?gcd(b,a%b):a;
 while(gcd(step,n)!==1)step--;
 return Array.from({length:n},(_,i)=>list[i*step%n]);
}
function sampleEvenly(list,limit){
 if(list.length<=limit)return list;
 if(limit<=0)return [];
 return Array.from({length:limit},(_,i)=>list[Math.floor((i+.5)*list.length/limit)]);
}
// Above the horizon getBounds() describes a distant/unstable ground
// intersection. Render only a local neighborhood of the actual camera.
function localVegetationBounds(camera,distance,bearing){
 const angle=bearing*Math.PI/180;
 const radius=Math.min(5000,Math.max(35,distance*(mobile?3:4)));
 const [lng,phi]=camera,scale=Math.max(.2,Math.cos(phi*Math.PI/180));
 const [cx,cy]=xy(lng,phi,0);
 const d=radius/(WORLD*scale);
 const dx=Math.sin(angle)*d*.35,dy=-Math.cos(angle)*d*.35;
 return [lon((cx+dx-d-.5)*WORLD),lat((.5-cy-dy-d)*WORLD),
         lon((cx+dx+d-.5)*WORLD),lat((.5-cy-dy+d)*WORLD)];
}
const ID="ve-chm", FLAT=ID+"-raster", VOLUME=ID+"-3d", SIZE=mobile?24:32, MAX_TILES=mobile?12:20, NATIVE_ZOOM=20, MIN_3D_ZOOM=12.5;
const STOPS=[[1,"#b8d78a"],[3,"#94bb5f"],[5,"#5da14b"],[10,"#378348"],[20,"#17603e"],[30,"#103d32"]];
function quad(x,y,z){let s="";for(let i=z-1;i>=0;i--)s+=String(((x>>i)&1)+2*((y>>i)&1));return s;}
function tileBounds(z,x,y){const span=WORLD/2**z;return [-R+x*span,R-(y+1)*span,-R+(x+1)*span,R-y*span];}
function lon(x){return x/R*180;}
function lat(y){return 180/Math.PI*Math.atan(Math.sinh(y/R*Math.PI));}
function xy(lng,phi,z){const n=2**z;return [(lng+180)/360*n,(1-Math.asinh(Math.tan(phi*Math.PI/180))/Math.PI)/2*n];}
function urlFor(z,x,y){if(z<10)return ROOT+"overview/chm_overview_z8.tif";const shift=z-10;return ROOT+"chm/"+quad(x>>shift,y>>shift,10)+".tif";}
// Use a parent classification tile at high zoom: 128 samples at z15
// give ~9.55 m Mercator spacing. The actual leaf-type source is 10 m.
function leafTile(z,x,y){
 const lz=Math.min(15,z),factor=2**(z-lz);
 return [lz,Math.floor(x/factor),Math.floor(y/factor),lz===15?128:256];
}
function leafUrl(z,x,y,size,root=DLT_ROOT){
 return root+"/exportImage?"+new URLSearchParams({
   bbox:tileBounds(z,x,y).join(","),bboxSR:"3857",imageSR:"3857",
   size:size+","+size,format:"tiff",pixelType:"U8",interpolation:"RSP_NearestNeighbor",
   adjustAspectRatio:"false",compression:"LZ77",f:"image"
 }).toString();
}
function leafTypeAt(grid,coordinates){
 if(!grid)return 0;
 const {tile,values}=grid,[z,x,y,size]=tile,[tx,ty]=xy(...coordinates,z);
 const u=Math.floor((tx-x)*size),v=Math.floor((ty-y)*size);
 if(u<0||u>=size||v<0||v>=size)return 0;
 const code=Number(values[v*size+u]);
 // EEA DLT codes: 1 broadleaved, 2 coniferous. All other codes unknown.
 return code===1||code===2?code:0;
}
function color(h){let c=STOPS[0][1];for(const [v,col] of STOPS){if(h<v)break;c=col;}return c;}
function valid(h){return Number.isFinite(h)&&h>=1&&h<=254;}
function within(lng,phi){return lng>=LIMIT[0]&&lng<=LIMIT[2]&&phi>=LIMIT[1]&&phi<=LIMIT[3];}
function tilesFor(bounds,zoom){
 if(!bounds.every(Number.isFinite)||!Number.isFinite(zoom))return [];
 const w=Math.max(bounds[0],LIMIT[0]),s=Math.max(bounds[1],LIMIT[1]),e=Math.min(bounds[2],LIMIT[2]),n=Math.min(bounds[3],LIMIT[3]);
 if(w>=e||s>=n)return [];
 for(let z=Math.min(NATIVE_ZOOM,Math.max(10,Math.floor(zoom)+2));z>=10;z--){
   const a=xy(w,n,z),b=xy(e,s,z),x0=Math.floor(a[0]),x1=Math.floor(b[0]),y0=Math.floor(a[1]),y1=Math.floor(b[1]);
   if((x1-x0+1)*(y1-y0+1)>MAX_TILES)continue;
   const out=[];for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)out.push([z,x,y]);return out;
 }
 return [];
}
// Near-horizontal viewing can make getBounds span many kilometres. Do
// not reduce the entire foreground to one very coarse LOD because of it.
// Cover a bounded strip in front of the actual eye with finer tiles.
function cameraTiles(eye,zoom,bearing,distance){
 if(!eye.every(Number.isFinite)||!Number.isFinite(zoom)||!Number.isFinite(distance))return [];
 const z=Math.min(NATIVE_ZOOM,Math.max(10,Math.floor(zoom)+1));
 const scale=Math.max(.2,Math.cos(eye[1]*Math.PI/180));
 const [cx,cy]=xy(...eye,z),tileM=WORLD*scale/2**z;
 const rad=bearing*Math.PI/180,fx=Math.sin(rad),fy=-Math.cos(rad);
 const length=Math.max(1.5,Math.min(5,distance/tileM*1.6));
 const pad=2,found=[];
 for(let y=Math.floor(cy+Math.min(0,fy*length)-pad);y<=Math.floor(cy+Math.max(0,fy*length)+pad);y++)
 for(let x=Math.floor(cx+Math.min(0,fx*length)-pad);x<=Math.floor(cx+Math.max(0,fx*length)+pad);x++){
   if(x<0||y<0||x>=2**z||y>=2**z)continue;
   const [w,s,e,n]=tileBounds(z,x,y);
   if(lon(e)<LIMIT[0]||lon(w)>LIMIT[2]||lat(n)<LIMIT[1]||lat(s)>LIMIT[3])continue;
   const dx=x+.5-cx,dy=y+.5-cy,along=dx*fx+dy*fy;
   const t=Math.max(0,Math.min(length,along));
   const cross=Math.hypot(dx-t*fx,dy-t*fy);
   // Front-of-eye detail first, with a tighter penalty for off-axis tiles.
   found.push({tile:[z,x,y],score:cross*1.6+Math.hypot(dx,dy)*.6+Math.max(0,-along)*.8});
 }
 return found.sort((a,b)=>a.score-b.score).slice(0,MAX_TILES).map(p=>p.tile);
}
// Use a single plant symbol per positive sample. Width is illustrative, height is measured.
function sample(h,x,y,spacing,native){
 const lng=lon(x),phi=lat(y);
 if(!valid(h)||!within(lng,phi))return null;
 return {coordinates:[lng,phi],height:h,spacing:spacing*Math.cos(phi*Math.PI/180),native};
}
function samplePoints(data,z,x,y,size){
 const [w,,e,n]=tileBounds(z,x,y),d=(e-w)/size,points=[];
 for(let j=0;j<size;j++)for(let i=0;i<size;i++){
   const p=sample(Number(data[j*size+i]),w+(i+.5)*d,n-(j+.5)*d,d,false);
   if(p)points.push(p);
 }
 return points;
}
// An LOD cell represents all positive sub-samples, not one nearest-neighbour pixel.
// The share of positive CHM values controls the horizontal canopy footprint.
function aggregatePoints(data,z,x,y,size,factor){
 if(factor===1)return samplePoints(data,z,x,y,size);
 const fine=size*factor;
 if(data.length!==fine*fine)throw Error("Invalid CHM aggregation grid");
 const [w,,e,n]=tileBounds(z,x,y),d=(e-w)/size,sub=d/factor,points=[];
 for(let j=0;j<size;j++)for(let i=0;i<size;i++){
   const heights=[];let sx=0,sy=0;
   for(let b=0;b<factor;b++)for(let a=0;a<factor;a++){
     const h=Number(data[(j*factor+b)*fine+i*factor+a]);
     if(!valid(h))continue;
     heights.push(h);sx+=a+.5;sy+=b+.5;
   }
   if(!heights.length)continue;
   heights.sort((a,b)=>a-b);
   // Choose the observed middle positive height; never multiply the vertical dimension.
   const h=heights[Math.floor((heights.length-1)/2)];
   const count=heights.length;
   const p=sample(h,w+i*d+sx/count*sub,n-j*d-sy/count*sub,d,false);
   if(p){
     p.coverage=count/(factor*factor);
     // At distant LOD a sparse cell must not be collapsed into one
     // arbitrary circular blob. Retain the occupied quadrants, with
     // their own observed heights, to preserve forest edges and gaps.
     if(factor>=2&&factor%2===0&&p.spacing>9&&p.coverage<.8){
       const half=factor/2,parts=[];
       for(let qy=0;qy<2;qy++)for(let qx=0;qx<2;qx++){
         const hs=[];let ax=0,ay=0;
         for(let b=qy*half;b<(qy+1)*half;b++)for(let a=qx*half;a<(qx+1)*half;a++){
           const v=Number(data[(j*factor+b)*fine+i*factor+a]);
           if(valid(v)){hs.push(v);ax+=a+.5;ay+=b+.5;}
         }
         if(!hs.length)continue;
         hs.sort((a,b)=>a-b);
         const part=sample(hs[Math.floor((hs.length-1)/2)],w+i*d+ax/hs.length*sub,n-j*d-ay/hs.length*sub,d/2,false);
         if(part){part.coverage=hs.length/(half*half);parts.push(part);}
       }
       if(parts.length)p.forestParts=parts;
     }
     points.push(p);
   }
 }
 return points;
}
function expandForestCells(points){
 return points.flatMap(p=>p.forestParts?.length?p.forestParts:[p]);
}
// Derive native pixel centroids from the TIFF georeferencing, not a resampled map tile.
function nativeWindow(bbox,origin,resolution,width,height,offset=.5){
 const [ox,oy]=origin,[dx,dy]=resolution,[w,s,e,n]=bbox;
 if(!(dx>0&&dy<0)||![ox,oy,dx,dy].every(Number.isFinite))throw Error("Неподдържана CHM геореференция.");
 const clamp=(v,max)=>Math.max(0,Math.min(max,Math.ceil(v-1e-8)));
 return [clamp((w-ox)/dx-offset,width),clamp((n-oy)/dy-offset,height),
         clamp((e-ox)/dx-offset,width),clamp((s-oy)/dy-offset,height)];
}
function nativePoints(values,window,origin,resolution,offset=.5){
 const [x0,y0,x1,y1]=window,[ox,oy]=origin,[dx,dy]=resolution,points=[],w=x1-x0;
 for(let j=y0;j<y1;j++)for(let i=x0;i<x1;i++){
   const h=Number(values[(j-y0)*w+i-x0]);
   const p=sample(h,ox+(i+offset)*dx,oy+(j+offset)*dy,Math.abs(dx),true);
   if(p)points.push(p);
 }
 return points;
}
function vegetationDimensions(h,spacing,coverage){
 const shrub=h<5;
 // Crown diameter is illustrative and limited to avoid excessive overdraw on the dense grid.
 const nativeWidth=Math.min(Math.max(shrub ? .65 : 1.0,h*(shrub ? .85 : .30)),Math.max(1.8,spacing*2.15));
 // At coarse LOD, the area of each representative crown scales with the
 // area of its occupied cell. A fully covered square needs overlapping
 // circular crowns (diameter sqrt(2) times cell pitch) to avoid grid gaps.
 const f=Number.isFinite(coverage)?Math.max(0,Math.min(1,coverage)):null;
 const circleFactor=2/Math.sqrt(Math.PI);
 const crownWidth=f===null?nativeWidth:spacing*Math.sqrt(f)*(circleFactor+(Math.SQRT2-circleFactor)*f);
 const crownHeight=h*(shrub?1:.69);
 return {shrub,crownWidth,crownHeight,crownCenter:h-crownHeight/2,
         trunkHeight:shrub?0:h*.43,trunkWidth:shrub?0:Math.min(crownWidth*.22,Math.max(.09,h*.028))};
}
// CHM supplies heights; DLT supplies dominant leaf type, never a botanical species.
const FORMS={
 "shrub-round":{ratio:.94,width:1.04,palette:["#657f3f","#768744","#58763b","#879752"]},
 "shrub-spread":{ratio:.90,width:1.16,palette:["#72824a","#546e3c","#7e8f54","#658344"]},
 "shrub-conifer":{ratio:.96,width:1.08,palette:["#365c43","#476c48","#56744a","#355c40"]},
 "broad":{ratio:.62,width:1.21,palette:["#527239","#3f683b","#657d43","#4b7641"]},
 "open":{ratio:.58,width:1.23,palette:["#638044","#537344","#6e854b","#40683a"]},
 "upright":{ratio:.82,width:.96,palette:["#4c7642","#5f824b","#587647","#38663a"]},
 "conical":{ratio:.88,width:1.11,palette:["#315943","#426548","#315f42","#53704b"]},
 "spire":{ratio:.92,width:.83,palette:["#365c43","#2e513d","#466b4c","#3b6248"]},
};
const GROVE_PALETTES={
 broad:["#466b38","#52753d","#5a7d42","#3e6437","#648346"],
 conifer:["#2f5940","#3c6245","#355f43","#466b48","#2e563c"],
 shrub:["#637e3f","#718747","#57763b","#788b4d","#5c793f"]
};
// Instanced grove meshes, each made of 4, 9 or 25 small irregular crowns.
// Small, medium and distant footprints share the same bounded geometry cost.
for(const type of Object.keys(GROVE_PALETTES))for(const n of [2,3,5])for(let variant=0;variant<2;variant++){
 FORMS["grove-"+type+"-"+n+"-"+variant]={
   ratio:type==="shrub"?.9:type==="conifer"?.9:.77,width:1,palette:GROVE_PALETTES[type]
 };
}
function isGrove(kind){return kind.startsWith("grove-");}
function groveKind(p,seed){
 if(!Number.isFinite(p.coverage)||p.spacing<=4.5)return null;
 const footprint=p.spacing*Math.sqrt(p.coverage);
 // A sparse patch smaller than one ordinary crown is still a single plant
 // symbol, never enlarged to fill the whole coarse cell.
 if(footprint<4.2)return null;
 const type=p.leafType===2?"conifer":p.height<5?"shrub":"broad";
 const target=type==="shrub"?2.4:type==="conifer"?Math.max(2.7,Math.min(5.5,p.height*.27)):Math.max(3,Math.min(7,p.height*.36));
 const count=footprint/target;
 const n=count<=2.4?2:count<=4.2?3:5;
 return "grove-"+type+"-"+n+"-"+(seed%2);
}
function hash32(v){
 v=Math.imul(v^(v>>>16),0x45d9f3b);v=Math.imul(v^(v>>>16),0x45d9f3b);return (v^(v>>>16))>>>0;
}
function coordSeed(coords,scale){
 return hash32(Math.imul(Math.floor((coords[0]+180)*scale),73856093)^Math.imul(Math.floor((coords[1]+90)*scale),19349663));
}
function vegetationAppearance(p){
 const seed=coordSeed(p.coordinates,1000000),patch=coordSeed(p.coordinates,900);
 const random=(n)=>hash32(seed+n*0x9e3779b9)/4294967296;
 const patchVar=patch/4294967296;
 let kind;
 const conifer=p.leafType===2;
 const grove=groveKind(p,seed);
 if(grove){kind=grove;}
 else if(p.height<5){
   kind=conifer?"shrub-conifer":(random(1)<.54?"shrub-round":"shrub-spread");
 }else{
   const form=patchVar*.55+random(1)*.45;
   // Only mapped conifer pixels receive needles-like, tapered silhouettes.
   // Unclassified pixels retain neutral rounded or irregular forms.
   kind=conifer?(form<.47?"spire":"conical"):(form<.28?"upright":form<.69?"broad":"open");
 }
 const f=FORMS[kind];
 return {kind,angle:grove?Math.floor(random(2)*4)*Math.PI/2:random(2)*2*Math.PI,width:f.width*(.93+random(3)*.14),
   ratio:f.ratio,foliage:f.palette[Math.floor(random(4)*f.palette.length)],
   bark:["#6d5741","#78654f","#615545","#8a7358"][Math.floor(random(5)*4)]};
}
function modelDimensions(h,spacing,coverage,appearance){
 const d=vegetationDimensions(h,spacing,coverage);
 // Preserve the aggregate footprint exactly; variation is applied to native models only.
 const broad=appearance.kind==="broad"||appearance.kind==="open";
 const upright=appearance.kind==="upright";
 // Native crowns are intentionally broader than the one-pixel footprint,
 // allowing adjacent positive canopy pixels to overlap naturally.
 const nativeTreeWidth=Math.min(Math.max(d.crownWidth,h*(broad ? .34 : upright ? .18 : .24)),
                              Math.max(broad?4.7:3.05,spacing*(broad?5.5:3.6)));
 const nativeWidth=d.shrub?d.crownWidth:nativeTreeWidth;
 // Grove envelopes are square, unlike the circular single-crown estimate.
 // A small 8% margin joins adjacent dense canopy patches without stretching
 // each individual crown to the diameter of an entire LOD cell.
 const crownWidth=isGrove(appearance.kind)?spacing*Math.sqrt(Math.max(0,Math.min(1,coverage)))*1.08:
                  Number.isFinite(coverage)?d.crownWidth:nativeWidth*appearance.width;
 const crownHeight=h*appearance.ratio;
 return {...d,crownWidth,crownHeight,crownCenter:h-crownHeight/2};
}
function meshData(){return {positions:[],colors:[],indices:[]};}
function vertex(data,x,y,z,shade){
 const i=data.positions.length/3;data.positions.push(x,y,z);
 data.colors.push(shade,shade,shade);return i;
}
function bridge(data,lower,upper){
 if(lower.length===1){for(let j=0;j<upper.length;j++)data.indices.push(lower[0],upper[(j+1)%upper.length],upper[j]);return;}
 if(upper.length===1){for(let j=0;j<lower.length;j++)data.indices.push(lower[j],lower[(j+1)%lower.length],upper[0]);return;}
 for(let j=0;j<lower.length;j++){
   const k=(j+1)%lower.length;
   data.indices.push(lower[j],lower[k],upper[j],lower[k],upper[k],upper[j]);
 }
}
// Closed organic surfaces with irregular radial lobes and gentle vertex shading.
function addSurface(data,levels,cx,cy,rx,ry,segments,seed,roughness=.15){
 let previous=null;const phase=hash32(seed)/4294967296*2*Math.PI;
 for(let r=0;r<levels.length;r++){
   const [z,radius]=levels[r],ring=[];
   if(radius===0)ring.push(vertex(data,cx,cy,z,.88));
   else for(let j=0;j<segments;j++){
     const a=2*Math.PI*j/segments;
     const noise=Math.sin(a*3+phase+r*.5)*.59+Math.sin(a*5-phase+r*.9)*.41;
     const rr=radius*(1+roughness*noise);
     const shade=.78+.20*(.5+.5*Math.sin(a*2+phase+r*1.6));
     ring.push(vertex(data,cx+rx*rr*Math.cos(a),cy+ry*rr*Math.sin(a),z,shade));
   }
   if(previous)bridge(data,previous,ring);
   previous=ring;
 }
}
function addLobe(data,x,y,z,rx,ry,rz,seed,segments=8,rings=5){
 const levels=[];
 for(let k=0;k<=rings;k++){
   const a=-Math.PI/2+k*Math.PI/rings;
   levels.push([z+rz*Math.sin(a),k===0||k===rings?0:Math.cos(a)]);
 }
 addSurface(data,levels,x,y,rx,ry,segments,seed,.21);
}
// A grove is a repeated patch of individual compact, slightly irregular
// low-poly crowns, not a few scaled spheres. Each crown has its own pitch,
// top height and tone; neighboring crowns interlock in plan view.
function groveLayout(kind){
 const [,type,number,variant]=kind.split("-"),n=Number(number);
 if(![2,3,5].includes(n)||!GROVE_PALETTES[type])throw Error("Unknown grove: "+kind);
 const result=[],pitch=1/n,baseSeed=4871+Number(variant)*8953+type.length*481;
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){
   const seed=hash32(baseSeed+j*n+i);
   const rand=k=>hash32(seed+k*0x9e3779b9)/4294967296;
   const shift=(k)=>(rand(k)-.5)*pitch*.44;
   const top=.77+.23*rand(5),base=.10+.14*rand(6);
   result.push({x:-.5+(i+.5)*pitch+shift(1),y:-.5+(j+.5)*pitch+shift(2),
      rx:pitch*(.58+.14*rand(3)),ry:pitch*(.58+.14*rand(4)),
      top,base,tone:.70+.28*rand(7),seed,type,n});
 }
 return result;
}
function addGroveCrown(data,c,economical=false){
 const {x,y,rx,ry,base,top,tone,seed,type,n}=c;
 const conifer=type==="conifer",small=type==="shrub";
 // A low polygon count keeps each patch cheap. The broadleaf upper ring
 // is relatively flat and asymmetric; the conifer crown tapers sharply.
 const levels=conifer?(economical&&n===5?[[.05,1],[.45,.72],[1,0]]:[[.05,1],[.33,.58],[.45,.71],[1,0]]):
    [[.06,.92],[small?.73:.87,.73],[1,0]];
 // Four vertices per ring suffice for the distant conifer whorls; use
 // five for the nearer outlines and uneven, broadleaf crown tops.
 const segments=economical?(n===5?4:6):conifer&&n===5?4:7;
 const phase=hash32(seed+91)/4294967296*2*Math.PI;
 let previous=null;
 for(let ring=0;ring<levels.length;ring++){
   const [height,radius]=levels[ring],z=base+(top-base)*height,indices=[];
   if(!radius){
     const ox=(conifer?.04:.17)*rx*Math.cos(phase),oy=(conifer?.04:.17)*ry*Math.sin(phase);
     indices.push(vertex(data,x+ox,y+oy,z,Math.min(1,tone*1.14)));
   }else{
     for(let j=0;j<segments;j++){
       const a=phase+Math.PI*2*j/segments;
       const irregular=1+(hash32(seed+ring*13+j*315)/4294967296-.5)*.27;
       const light=(.67+.27*height+.10*Math.sin(a+phase))*tone;
       const ripple=conifer?0:(hash32(seed+j*82+ring*17)/4294967296-.5)*(top-base)*.12;
       indices.push(vertex(data,x+rx*radius*irregular*Math.cos(a),y+ry*radius*irregular*Math.sin(a),z+ripple,Math.max(.35,Math.min(1,light))));
     }
   }
   if(previous)bridge(data,previous,indices);
   previous=indices;
 }
}
function normalizeCrown(data){
 const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<data.positions.length;i++){const a=i%3;lo[a]=Math.min(lo[a],data.positions[i]);hi[a]=Math.max(hi[a],data.positions[i]);}
 for(let i=0;i<data.positions.length;i++){
   const a=i%3;data.positions[i]=(data.positions[i]-(lo[a]+hi[a])/2)/(hi[a]-lo[a]);
 }
 return data;
}
function crownMeshData(kind, economical=false){
 const data=meshData();
 if(isGrove(kind)){
   for(const c of groveLayout(kind))addGroveCrown(data,c,economical);
   return normalizeCrown(data);
 }
 // Overlapping leaf masses produce asymmetrical, scalloped silhouettes instead of spheres.
 const lobeRecipes={
  "shrub-round":[[0,0,.53,.29,.26,.40],[-.25,.04,.32,.27,.25,.29],[.21,.17,.42,.25,.23,.33],[.12,-.24,.39,.27,.24,.31],[-.10,.19,.72,.24,.22,.28]],
  "shrub-spread":[[-.25,-.11,.41,.30,.23,.33],[.25,.03,.35,.29,.27,.28],[.02,.24,.55,.27,.25,.34],[-.04,-.23,.57,.28,.25,.33]],
  "broad":[[0,0,.51,.36,.33,.41],[-.28,-.04,.43,.27,.25,.32],[.27,.13,.55,.29,.27,.35],[.08,-.24,.65,.26,.25,.33],[-.16,.19,.74,.24,.24,.25]],
  "open":[[-.26,-.12,.39,.30,.23,.31],[.26,.04,.50,.30,.25,.30],[-.05,.24,.68,.26,.27,.30],[.05,-.13,.77,.25,.22,.23]],
  "upright":[[0,0,.45,.32,.29,.36],[-.13,.04,.28,.23,.26,.24],[.13,.08,.56,.27,.24,.31],[-.07,-.04,.77,.22,.23,.23]]
 };
 if(kind==="shrub-conifer"){
   // Several broad, overlapping whorled crowns maintain the occupied
   // footprint at coarse LOD; a low evergreen clump uses the same silhouette.
   const levels=[[0,0],[.08,.64],[.23,1],[.39,.62],[.49,.77],[.65,.42],[.74,.47],[1,0]];
   const recipe=[[0,0,1,.56],[-.29,.13,.73,.46],[.28,-.16,.83,.46]];
   recipe.forEach(([x,y,h,r],i)=>addSurface(data,levels.map(([z,w])=>[z*h,w]),x,y,r,r,6,hash32(i+143),.17));
 }else if(kind==="conical"||kind==="spire"){
   // An irregular whorled crown, with tapering branch shelves, not a perfect cone.
   const levels=kind==="conical"?
    [[0,0],[.06,.40],[.18,.52],[.29,.29],[.34,.42],[.48,.24],[.53,.32],[.66,.15],[.71,.22],[.88,.08],[1,0]]:
    [[0,0],[.07,.42],[.20,.49],[.31,.27],[.35,.39],[.49,.22],[.54,.30],[.68,.14],[.72,.21],[.86,.08],[1,0]];
   addSurface(data,levels,0,0,1,1,10,kind==="spire"?146:83,.18);
 }else{
   const recipe=lobeRecipes[kind];if(!recipe)throw Error("Unknown foliage form "+kind);
   recipe.forEach((v,j)=>addLobe(data,...v,hash32(j+kind.length*97),economical?6:8,economical?3:5));
 }
 // The crown envelope has unit width and unit height. This keeps the original
 // LOD coverage scaling and the exact CHM height at the top after instancing.
 return normalizeCrown(data);
}
// Tapering multi-segment trunks and lateral branches. Model coordinates are
// scaled horizontally by crown width and vertically by the measured CHM height.
function addTube(data,a,b,r0,r1,segments=6){
 const delta=b.map((v,i)=>v-a[i]),len=Math.hypot(...delta);
 if(len<=1e-8)return;
 const d=delta.map(v=>v/len),h=Math.hypot(d[0],d[1]);
 const u=h>1e-8?[-d[1]/h,d[0]/h,0]:[1,0,0];
 const v=[d[1]*u[2]-d[2]*u[1],d[2]*u[0]-d[0]*u[2],d[0]*u[1]-d[1]*u[0]];
 const rings=[];
 for(const [p,radius] of [[a,r0],[b,r1]]){
   const ring=[];
   for(let j=0;j<segments;j++){
     const phase=j*2*Math.PI/segments;
     const q=p.map((x,i)=>x+radius*(u[i]*Math.cos(phase)+v[i]*Math.sin(phase)));
     ring.push(vertex(data,q[0],q[1],Math.max(0,q[2]),.76+(j%3)*.08));
   }
   rings.push(ring);
 }
 bridge(data,rings[0],rings[1]);
}
function woodyMeshData(kind){
 const data=meshData();
 if(isGrove(kind)){
   const layout=groveLayout(kind);
   // Only the medium/close grove LOD receives tiny trunks; at a distant
   // view crowns have sufficient detail, and additional trunks are waste.
   if(layout[0].n<5&&layout[0].type!=="shrub"){
     for(const c of layout){
       const r=.013/layout[0].n;
       addTube(data,[c.x,c.y,0],[c.x+.013,c.y,.57*c.top],r*1.5,r*.55,4);
     }
   }
   return data;
 }
 if(kind.startsWith("shrub")){
   addTube(data,[0,0,0],[-.15,.06,.36],.035,.010,5);
   addTube(data,[0,0,0],[.13,-.11,.43],.032,.009,5);
   addTube(data,[0,0,0],[.04,.17,.36],.029,.008,5);
 }else{
   const conifer=kind==="conical"||kind==="spire",slender=conifer||kind==="upright";
   const bend=slender ? .026 : .065,radius=slender ? .045 : .062;
   addTube(data,[0,0,0],[bend,-.02,.30],radius,radius*.73);
   addTube(data,[bend,-.02,.30],[-bend*.4,.04,.61],radius*.73,radius*.38);
   addTube(data,[-bend*.4,.04,.61],[.04,.02,.84],radius*.38,.009);
   if(!conifer){
     addTube(data,[bend,-.02,.33],[-.28,-.12,.60],.033,.008,5);
     addTube(data,[0,.02,.45],[.25,.17,.72],.031,.009,5);
     if(kind==="open")addTube(data,[.01,0,.51],[.07,-.30,.72],.026,.007,5);
   }
 }
 return data;
}
// Three-dimensional silhouettes with a handful of faces: no multilobed
// crown surfaces, distant 25-tree geometry or separate branches. Use four
// inexpensive 3D crowns for aggregate patches; keep the CHM footprint.
function fastKind(kind){
 if(isGrove(kind))return "grove-"+kind.split("-")[1]+"-2-0";
 if(kind==="shrub-conifer")return kind;
 if(kind==="spire"||kind==="conical")return "conical";
 if(kind.startsWith("shrub"))return "shrub-round";
 return kind==="upright"?"upright":"broad";
}
function fastCrownMeshData(kind){
 const data=meshData();
 const grove=isGrove(kind);
 const type=grove?kind.split("-")[1]:(kind==="conical"||kind==="shrub-conifer")?"conifer":kind==="shrub-round"?"shrub":"broad";
 const layout=grove?groveLayout(kind):[{x:0,y:0,rx:1,ry:1,base:0,top:1,seed:113}];
 const conifer=type==="conifer",shrub=type==="shrub";
 for(const c of layout){
   // A narrow tapered conical top or a broad irregular crown, not a cube.
   const levels=conifer?[[0,0],[.12,1],[.48,.65],[1,0]]:
     shrub?[[0,0],[.20,1],[.59,.78],[1,0]]:
     [[0,0],[.24,.93],[.60,1],[1,0]];
   const span=c.top-c.base;
   addSurface(data,levels.map(([z,r])=>[c.base+z*span,r]),c.x,c.y,c.rx,c.ry,grove?4:6,c.seed,.16);
 }
 return normalizeCrown(data);
}
function fastWoodMeshData(kind){
 const data=meshData();
 if(!isGrove(kind)&&!kind.startsWith("shrub"))addTube(data,[0,0,0],[.015,0,.68],.035,.018,4);
 return data;
}
if(typeof module==="object"&&module.exports){
 module.exports={quad,tileBounds,urlFor,color,valid,samplePoints,aggregatePoints,nativeWindow,nativePoints,tilesFor,xy,vegetationDimensions,MIN_3D_ZOOM,vegetationAppearance,modelDimensions,crownMeshData,woodyMeshData,FORMS,leafTile,leafUrl,leafTypeAt,groveLayout,groveKind,isGrove,expandForestCells,sampleEvenly,localVegetationBounds,spatialLOD,fastKind,fastCrownMeshData,fastWoodMeshData,MOBILE_TRIANGLES,DESKTOP_TRIANGLES,MOBILE_POINTS,DESKTOP_POINTS,representativeSamples,individualModel,cameraTiles};return;
}
if(!window.maplibregl)return;
const ml=window.maplibregl, cache=new Map(), populationCache=new Map(), leafCache=new Map();
let leafRetryAt=0,fallbackTiff=null,fallbackRetryAt=0;
let readCount=0, failedCount=0, mounted=false, refreshUI=()=>{};
let runningReads=0;const readQueue=[];
function drainReads(){
 while(runningReads<(mobile?1:2)&&readQueue.length){
   const item=readQueue.shift();
   item.signal?.removeEventListener("abort",item.cancel);
   if(item.signal?.aborted){item.reject(new DOMException("Aborted","AbortError"));continue;}
   runningReads++;
   Promise.resolve().then(item.fn).then(item.resolve,item.reject).finally(()=>{runningReads--;drainReads();});
 }
}
function limitedRead(signal,fn){
 return new Promise((resolve,reject)=>{
   if(signal?.aborted){reject(new DOMException("Aborted","AbortError"));return;}
   const item={signal,fn,resolve,reject,cancel:()=>{
     const index=readQueue.indexOf(item);
     if(index>=0){readQueue.splice(index,1);reject(new DOMException("Aborted","AbortError"));}
   }};
   signal?.addEventListener("abort",item.cancel,{once:true});readQueue.push(item);drainReads();
 });
}
function getTiff(url){
 if(!cache.has(url)){
   const pending=window.GeoTIFF.fromUrl(url,{allowFullFile:false,blockSize:65536,cacheSize:mobile?24:48});
   cache.set(url,pending);pending.catch(()=>{if(cache.get(url)===pending)cache.delete(url);});
   if(cache.size>(mobile?6:12))cache.delete(cache.keys().next().value);
 }else{const p=cache.get(url);cache.delete(url);cache.set(url,p);}
 return cache.get(url);
}
async function read(z,x,y,size,signal){
 if(!window.GeoTIFF)throw Error("GeoTIFF.js не е зареден.");
 const values=await limitedRead(signal,async()=>{
   const tiff=await getTiff(urlFor(z,x,y));
   if(signal?.aborted)throw new DOMException("Aborted","AbortError");
   return tiff.readRasters({bbox:tileBounds(z,x,y),width:size,height:size,samples:[0],interleave:true,resampleMethod:"nearest",fillValue:0,signal});
 });
 if(values.length!==size*size)throw Error("Невалиден CHM растер.");
 return values;
}
async function readPopulationUncached(z,x,y,signal){
 if(z<NATIVE_ZOOM){
   const factor=Math.min(mobile?(z>=16?3:2):4,2**(NATIVE_ZOOM-z));
   const size=SIZE*factor;
   // Preserve the actual positive resampling locations instead of placing
   // one giant crown at a coarse cell centroid.
   return expandForestCells(aggregatePoints(await read(z,x,y,size,signal),z,x,y,SIZE,factor));
 }
 if(!window.GeoTIFF)throw Error("GeoTIFF.js не е зареден.");
 return limitedRead(signal,async()=>{
 const tiff=await getTiff(urlFor(z,x,y));
 const image=await tiff.getImage(0);
 if(signal.aborted)throw new DOMException("Aborted","AbortError");
 const origin=image.getOrigin(),resolution=image.getResolution();
 const offset=image.getGeoKeys()?.GTRasterTypeGeoKey===2?0:.5;
 const pixelWindow=nativeWindow(tileBounds(z,x,y),origin,resolution,image.getWidth(),image.getHeight(),offset);
 const width=pixelWindow[2]-pixelWindow[0],height=pixelWindow[3]-pixelWindow[1];
 if(width<=0||height<=0)return [];
 const values=await image.readRasters({window:pixelWindow,samples:[0],interleave:true,signal});
 if(values.length!==width*height)throw Error("Невалиден изходен CHM прозорец.");
 return nativePoints(values,pixelWindow,origin,resolution,offset);
 });
}
async function readPopulation(z,x,y,signal){
 const key=z+"/"+x+"/"+y;
 if(populationCache.has(key)){
   const cached=populationCache.get(key);
   populationCache.delete(key);populationCache.set(key,cached);
   return cached;
 }
 const points=await readPopulationUncached(z,x,y,signal);
 if(!signal.aborted){
   populationCache.set(key,points);
   if(populationCache.size>(mobile?16:32))populationCache.delete(populationCache.keys().next().value);
 }
 return points;
}
// Fetch the categorical TIFF directly, not a rendered map colour. Each grid
// is shared by all native descendant CHM tiles. Failures never fabricate type.
async function readLeafFallback(tile,signal){
 if(signal?.aborted||Date.now()<fallbackRetryAt)return null;
 try{
   if(!fallbackTiff)fallbackTiff=window.GeoTIFF.fromUrl("data/dlt2018-bg-100m.tif",{allowFullFile:true});
   const tiff=await fallbackTiff;
   const [z,x,y,size]=tile;
   const values=await limitedRead(signal,()=>tiff.readRasters({bbox:tileBounds(z,x,y),width:size,height:size,samples:[0],interleave:true,resampleMethod:"nearest",fillValue:0,signal}));
   if(values.length!==size*size)throw Error("Invalid DLT fallback");
   return {tile,values,fallback:true};
 }catch(e){if(!signal?.aborted){fallbackRetryAt=Date.now()+60000;fallbackTiff=null;}return null;}
}
async function readLeafGrid(tile,signal){
 if(signal?.aborted)return null;
 const key=tile.join("/");
 if(leafCache.has(key)){
   const cached=leafCache.get(key);
   leafCache.delete(key);leafCache.set(key,cached);return (await cached)||readLeafFallback(tile,signal);
 }
 if(Date.now()<leafRetryAt)return readLeafFallback(tile,signal);
 const pending=(async()=>{
   const control=new AbortController(),timeout=setTimeout(()=>control.abort(),mobile?3500:6000);
   const cancel=()=>control.abort();signal?.addEventListener("abort",cancel,{once:true});
   try{
     const response=await fetch(leafUrl(...tile),{signal:control.signal});
     if(!response.ok)throw Error("DLT HTTP "+response.status);
     const tiff=await window.GeoTIFF.fromArrayBuffer(await response.arrayBuffer());
     const im=await tiff.getImage(),size=tile[3];
     if(im.getWidth()!==size||im.getHeight()!==size||im.getSamplesPerPixel()!==1)throw Error("Invalid DLT grid");
     const values=await limitedRead(control.signal,()=>im.readRasters({samples:[0],interleave:true,signal:control.signal}));
     if(values.length!==size*size||!values.every(v=>v===0||v===1||v===2||v===255))throw Error("Invalid DLT classes");
     return {tile,values};
   }catch(e){if(!signal?.aborted)leafRetryAt=Date.now()+30000;return null;}
   finally{clearTimeout(timeout);signal?.removeEventListener("abort",cancel);}
 })();
 leafCache.set(key,pending);
 if(leafCache.size>(mobile?24:48))leafCache.delete(leafCache.keys().next().value);
 const grid=await pending;
 if(!grid&&leafCache.get(key)===pending)leafCache.delete(key);
 return grid||readLeafFallback(tile,signal);
}
async function classifyPopulation(groups,signal){
 const grids=new Map();
 for(const group of groups){
   const tile=leafTile(...group.tile),key=tile.join("/");
   if(!grids.has(key))grids.set(key,{tile,points:[]});
   grids.get(key).points.push(...group.points);
 }
 const entries=[...grids.values()];let failed=0,classified=0,conifer=0,fallback=0;
 for(let i=0;i<entries.length;i+=mobile?1:2){
   if(signal.aborted)return null;
   const batch=entries.slice(i,i+(mobile?1:2));
   const loaded=await Promise.all(batch.map(e=>readLeafGrid(e.tile,signal)));
   if(signal.aborted)return null;
   for(let j=0;j<batch.length;j++){
     const grid=loaded[j];
     if(!grid){failed++;continue;}
     for(const p of batch[j].points){
       p.leafType=leafTypeAt(grid,p.coordinates);
       if(p.leafType){classified++;if(grid.fallback)fallback++;if(p.leafType===2)conifer++;}
     }
   }
 }
 return {failed,classified,conifer,fallback};
}
const rgba=Array.from({length:256},(_,h)=>valid(h)?parseInt(color(h).slice(1),16):0);
function png(data,z,x,y){
 const c=document.createElement("canvas");c.width=c.height=256;
 const ctx=c.getContext("2d"),im=ctx.createImageData(256,256);
 const [w,,e,n]=tileBounds(z,x,y),d=(e-w)/256;
 const columns=Array.from({length:256},(_,i)=>{const lng=lon(w+(i+.5)*d);return lng>=LIMIT[0]&&lng<=LIMIT[2];});
 for(let j=0;j<256;j++){
   const phi=lat(n-(j+.5)*d);if(phi<LIMIT[1]||phi>LIMIT[3])continue;
   for(let i=0;i<256;i++){
     if(!columns[i])continue;
     const k=j*256+i,col=rgba[data[k]];if(!col)continue;
     im.data[k*4]=col>>16;im.data[k*4+1]=(col>>8)&255;im.data[k*4+2]=col&255;im.data[k*4+3]=255;
   }
 }
 ctx.putImageData(im,0,0);
 return new Promise((resolve,reject)=>c.toBlob(async b=>{if(!b)reject(Error("PNG"));else resolve({data:await b.arrayBuffer()});},"image/png"));
}
ml.addProtocol("vechm",async(req,controller)=>{
 const [z,x,y]=req.url.slice("vechm://".length).split("/").map(Number);
 if(![z,x,y].every(Number.isInteger)||z<0||z>17||x<0||y<0||x>=2**z||y>=2**z)throw Error("Invalid CHM tile");
 try{
   const values=await read(z,x,y,256,controller.signal);
   readCount++;refreshUI();return await png(values,z,x,y);
 }catch(e){if(!controller.signal.aborted){failedCount++;refreshUI();}throw e;}
});
function getMap(){try{return typeof map!=="undefined"&&map?.getStyle?map:window.map;}catch(_){return window.map;}}
// Share each procedural mesh across a batch of instances. No external model downloads.
function createVegetationModels(map,visible,onBusy=()=>{}){
 const T=window.THREE;
 if(!T)throw Error("Three.js не е зареден.");
 let points=[],opacity=1,naturalColors=true,scene,camera,renderer,
     crownMaterial,trunkMaterial,origin,bundles=new Map(),work=null,workFrame=0,
     quietUntil=0,settleTimer=null;
 const transform=new T.Matrix4(),projection=new T.Matrix4(),originMatrix=new T.Matrix4();
 const tint=new T.Color(),dimensions=new T.Vector3();
 function makeGeometry(data){
   const g=new T.BufferGeometry();
   g.setAttribute("position",new T.Float32BufferAttribute(data.positions,3));
   g.setAttribute("color",new T.Float32BufferAttribute(data.colors,3));
   g.setIndex(data.indices);g.computeVertexNormals();return g;
 }
 function releaseMeshes(b){
   for(const mesh of [b.crowns,b.wood,b.motion])if(mesh){scene?.remove(mesh);mesh.dispose();}
   b.crowns=b.wood=b.motion=null;b.capacity=0;
 }
 function geometryBundle(kind){
   let b=bundles.get(kind);
   if(!b){
     const wood=woodyMeshData(kind);
     b={crownGeometry:makeGeometry(crownMeshData(kind)),woodGeometry:wood.positions.length?makeGeometry(wood):null,
        motionGeometry:makeGeometry(fastCrownMeshData(isGrove(kind)?kind:fastKind(kind))),
        crowns:null,wood:null,motion:null,capacity:0};
     bundles.set(kind,b);
   }
   return b;
 }
 function bundle(kind,count){
   const b=geometryBundle(kind);
   if(b.capacity>=count)return b;
   releaseMeshes(b);
   b.capacity=Math.max(256,Math.ceil(count/256)*256);
   b.crowns=new T.InstancedMesh(b.crownGeometry,crownMaterial,b.capacity);
   if(b.woodGeometry)b.wood=new T.InstancedMesh(b.woodGeometry,trunkMaterial,b.capacity);
   b.motion=new T.InstancedMesh(b.motionGeometry,crownMaterial,b.capacity);
   for(const mesh of [b.crowns,b.wood,b.motion])if(mesh){
     mesh.count=0;mesh.frustumCulled=false;
     mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);scene.add(mesh);
   }
   return b;
 }
 function updateOpacity(){
   for(const mat of [crownMaterial,trunkMaterial]){
     if(!mat)continue;
     const transparent=opacity<.999;
     if(mat.transparent!==transparent){mat.transparent=transparent;mat.needsUpdate=true;}
     mat.opacity=opacity;
   }
 }
 function commitMesh(mesh,matrices,colors,count){
   if(!mesh)return;
   mesh.count=count;
   mesh.instanceMatrix.array.set(matrices);mesh.instanceMatrix.needsUpdate=true;
   if(!mesh.instanceColor)mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count*3),3);
   mesh.instanceColor.array.set(colors);mesh.instanceColor.needsUpdate=true;
 }
 // Build in small main-thread slices, outside WebGL render(), and keep the
 // previous complete model until the replacement is ready. Group cost is
 // allocated proportionally so the first tree type cannot crowd out others.
 function* prepare(list){
   if(!scene||!list.length)return null;
   let limit=Math.min(pointBudget,list.length),costs=[],fraction=1;
   // Aggregate occupied cells, not a random subset of trees. Keep the
   // original multi-lobed crowns and forest patches inside both GPU budgets.
   for(let pass=0;pass<6;pass++){
     const groups=new Map();
     for(const p of spatialLOD(list,limit)){
       const a=vegetationAppearance(p);
       const d=isGrove(a.kind)?modelDimensions(p.height,p.spacing,p.coverage,a):modelDimensions(p.height,Math.min(p.spacing,2),undefined,a);
       const key=a.kind;
       if(!groups.has(key))groups.set(key,[]);
       groups.get(key).push({p,a,d});yield;
     }
     costs=[...groups].map(([kind,group])=>{
       const b=geometryBundle(kind);
       return {kind,group,triangles:(b.crownGeometry.index.count+(b.woodGeometry?.index.count||0))/3,
         moving:b.motionGeometry.index.count/3,wood:!!b.woodGeometry};
     });
     const total=costs.reduce((sum,g)=>sum+g.triangles*g.group.length,0);
     const motion=costs.reduce((sum,g)=>sum+g.moving*g.group.length,0);
     fraction=Math.min(1,triangleBudget/Math.max(1,total),MOTION_TRIANGLES/Math.max(1,motion));
     if(fraction>=1||limit<=8)break;
     limit=Math.max(8,Math.floor(limit*Math.max(.20,fraction*.70)));yield;
   }
   const nextOrigin=ml.MercatorCoordinate.fromLngLat(list[0].coordinates,0);
   const groundCache=new Map(),staged=[];
   function groundAt(x,y,coords){
     const key=Math.round(x*1e10)+"/"+Math.round(y*1e10);
     if(!groundCache.has(key)){
       const position=coords||new ml.MercatorCoordinate(x,y,0).toLngLat();
       groundCache.set(key,map.queryTerrainElevation?.(position));
     }
     return groundCache.get(key);
   }
   function shearOnTerrain(matrix,gx,gy){
     const e=matrix.elements;
     e[2]+=gx*e[0]+gy*e[1];e[6]+=gx*e[4]+gy*e[5];
   }
   let remaining=triangleBudget,motionRemaining=MOTION_TRIANGLES;
   for(const {kind,group,triangles,moving,wood} of costs){
     const allowance=Math.min(group.length,Math.max(1,Math.floor(group.length*fraction)),Math.floor(remaining/Math.max(1,triangles)),Math.floor(motionRemaining/Math.max(1,moving)));
     if(!allowance)continue;
     const matrices=new Float32Array(allowance*16),colors=new Float32Array(allowance*3);
     const woodMatrices=wood?new Float32Array(allowance*16):null,woodColors=wood?new Float32Array(allowance*3):null;
     let count=0;
     for(const {p,a,d} of spreadOrder(sampleEvenly(group,allowance))){
       const anchor=ml.MercatorCoordinate.fromLngLat(p.coordinates,0);
       const scale=anchor.meterInMercatorCoordinateUnits();
       const el=groundAt(anchor.x,anchor.y,p.coordinates);
       const z=Number.isFinite(el)?el*scale:0;
       const x=anchor.x-nextOrigin.x,y=anchor.y-nextOrigin.y;
       let gx=0,gy=0;
       if(isGrove(kind)&&p.spacing>=9&&Number.isFinite(el)){
         const offset=p.spacing*scale;
         const ex=groundAt(anchor.x+offset,anchor.y),ey=groundAt(anchor.x,anchor.y+offset);
         const slope=v=>Number.isFinite(v)?Math.max(-2,Math.min(2,(v-el)/p.spacing)):0;
         gx=slope(ex);gy=slope(ey);
       }
       transform.makeRotationZ(a.angle).scale(dimensions.set(d.crownWidth*scale,d.crownWidth*scale,d.crownHeight*scale));
       shearOnTerrain(transform,gx,gy);
       transform.setPosition(x,y,z+d.crownCenter*scale);
       transform.toArray(matrices,count*16);
       tint.set(naturalColors?a.foliage:color(p.height)).toArray(colors,count*3);
       if(wood){
         transform.makeRotationZ(a.angle).scale(dimensions.set(d.crownWidth*scale,d.crownWidth*scale,p.height*scale));
         shearOnTerrain(transform,gx,gy);
         transform.setPosition(x,y,z);transform.toArray(woodMatrices,count*16);
         tint.set(a.bark).toArray(woodColors,count*3);
       }
       count++;yield;
     }
     remaining-=count*triangles;motionRemaining-=count*moving;
     staged.push({kind,count,matrices,colors,woodMatrices,woodColors});
   }
   return {nextOrigin,staged};
 }
 function commit(result){
   for(const b of bundles.values()){b.activeCount=0;if(b.crowns)b.crowns.count=0;if(b.wood)b.wood.count=0;if(b.motion)b.motion.count=0;}
   if(!result){origin=null;onBusy(false);map.triggerRepaint();return;}
   origin=result.nextOrigin;originMatrix.makeTranslation(origin.x,origin.y,0);
   for(const entry of result.staged){
     const b=bundle(entry.kind,entry.count);b.activeCount=entry.count;
     commitMesh(b.crowns,entry.matrices,entry.colors,entry.count);
     commitMesh(b.wood,entry.woodMatrices,entry.woodColors,entry.count);
     commitMesh(b.motion,entry.matrices,entry.colors,entry.count);b.motion.count=0;
   }
   onBusy(false);map.triggerRepaint();
 }
 function step(){
   workFrame=0;
   if(!work||!scene)return;
   if(map.isMoving()||performance.now()<quietUntil){
     clearTimeout(settleTimer);settleTimer=setTimeout(()=>{if(work)workFrame=requestAnimationFrame(step);},QUIET_MS);return;
   }
   const deadline=performance.now()+BUILD_SLICE_MS;
   // At least one unit of work, then yield until the next display frame.
   do{
     const result=work.next();
     if(result.done){work=null;commit(result.value);return;}
   }while(performance.now()<deadline);
   workFrame=requestAnimationFrame(step);
 }
 function invalidate(){
   if(workFrame)cancelAnimationFrame(workFrame);
   clearTimeout(settleTimer);workFrame=0;work=null;
   if(!scene)return;
   if(!points.length){commit(null);return;}
   onBusy(true);work=prepare(points);
   workFrame=requestAnimationFrame(step);
 }
 function markMoving(){quietUntil=performance.now()+QUIET_MS;}
 const layer={
   id:VOLUME,type:"custom",renderingMode:"3d",
   onAdd(m,gl){
     // Smooth shading, with subtle foliage and bark vertex tones.
     crownMaterial=new T.MeshLambertMaterial({color:0xffffff,vertexColors:true,side:T.DoubleSide});
     trunkMaterial=new T.MeshLambertMaterial({color:0xffffff,vertexColors:true,side:T.DoubleSide});
     camera=new T.Camera();scene=new T.Scene();scene.add(new T.HemisphereLight(0xe4efff,0x8c8069,1.35));const sun=new T.DirectionalLight(0xfff5e6,1.15);sun.position.set(-1,-1,2);scene.add(sun);
     renderer=new T.WebGLRenderer({canvas:m.getCanvas(),context:gl});renderer.autoClear=false;
     updateOpacity();invalidate();
   },
   render(gl,input){
     const matrix=input?.defaultProjectionData?.mainMatrix||input;
     if(!matrix||matrix.length!==16||!renderer||!visible()||!points.length||opacity<=0)return;
     if(!origin||!bundles.size)return;
     // Same lightweight, complete model while moving: no disappear/rebuild
     // cycle. Terrain sampling and instance reconstruction stay off render.

     const moving=map.isMoving();
     for(const b of bundles.values()){
       if(b.crowns)b.crowns.count=moving?0:b.activeCount||0;
       if(b.wood)b.wood.count=moving?0:b.activeCount||0;
       if(b.motion)b.motion.count=moving?b.activeCount||0:0;
     }
     projection.fromArray(matrix).multiply(originMatrix);
     camera.projectionMatrix.copy(projection);
     renderer.resetState();renderer.render(scene,camera);
   },
   onRemove(){
     for(const b of bundles.values()){releaseMeshes(b);b.crownGeometry?.dispose();b.woodGeometry?.dispose();b.motionGeometry?.dispose();}
     bundles.clear();
     for(const r of [crownMaterial,trunkMaterial,renderer])r?.dispose();
     renderer=scene=camera=crownMaterial=trunkMaterial=null;
     if(workFrame)cancelAnimationFrame(workFrame);
     clearTimeout(settleTimer);workFrame=0;work=null;
     points=[];origin=null;onBusy(false);
   }
 };
 return {layer,setPoints(list){points=list;invalidate();},
   setOpacity(value){opacity=value;updateOpacity();map.triggerRepaint();},
   setNaturalColors(value){if(naturalColors!==value){naturalColors=value;invalidate();}},
   invalidate,markMoving};
}
function init(){
 const m=getMap(),panel=document.getElementById("panel");
 if(!m||!panel){setTimeout(init,250);return;}
 if(mounted)return;mounted=true;
 let enabled=false,rasterOpacity=100,rasterIn3d=false,vegetationOpacity=100,detail=true,naturalColors=true,abort=null,timer=null,signature="",volumeNote="",lastCount=0,ui,models=null,terrainTimer=null,lastTerrainRefresh=0;
 let building=false,queued=false;
 const notice=document.createElement("div");notice.id="veChmLoadingNotice";notice.role="status";notice.setAttribute("aria-live","polite");
 notice.style.cssText="position:fixed;top:76px;left:50%;transform:translateX(-50%);z-index:9999;max-width:85vw;padding:9px 13px;border-radius:8px;background:#fff;color:#163d28;box-shadow:0 2px 12px #0004;font:13px system-ui;display:none;pointer-events:none";
 document.body.append(notice);
 function syncText(){
   const volume=enabled&&detail&&in3d()&&m.getZoom()>=MIN_3D_ZOOM&&vegetationOpacity>0;
   let raster=false;try{raster=wantsRaster()&&m.getSource(ID)&&!m.isSourceLoaded(ID);}catch{}
   const busy=enabled&&(raster||volume&&(queued||!!abort||building));
   notice.style.display=busy?"block":"none";
   notice.textContent=volume?"◌ Зареждане на 3D растителността…":"◌ Зареждане на растителността…";
   const physical=[...document.querySelectorAll('[role="status"]')].find(el=>el!==notice&&el.textContent.includes("Зареждане на физическите блокове")&&el.getBoundingClientRect().height>0);
   notice.style.top=physical?"116px":"76px";
   if(!ui?.isConnected)return;
   ui.querySelector("#veChmStatus").textContent=!enabled?"Слоят е изключен.":(volumeNote||"CHM: "+(readCount?"растерни данни заредени.":"зареждане…"))+(failedCount?" Някои плочки не са достъпни ("+failedCount+").":"");
 }
 refreshUI=syncText;
 function ensurePanel(){
   const p=document.getElementById("panel");if(!p)return;
   if(p.querySelector("#veChmPanel"))return;
   ui=document.createElement("div");ui.id="veChmPanel";ui.className="psec";
   ui.innerHTML='<label class="ve-flat-layer-head"><input type="checkbox" class="ve-flat-main-check" id="veChmToggle"><span class="ve-flat-title">ВИСОЧИНА НА РАСТИТЕЛНОСТТА · CHM v2</span></label><div class="ve-flat-root"><small>Meta/WRI · ~1 m изходни пиксели · височина над терена</small><label>Растер (височини) <input type="range" id="veChmOpacity" min="0" max="100" value="100" aria-label="Непрозрачност на растера CHM"><output id="veChmRasterValue">100%</output></label><label><input id="veChm3d" type="checkbox" checked> Показвай 3D растителност</label><label><input id="veChmRaster3d" type="checkbox"> Показвай и растера в 3D</label><label>3D дървета и храсти <input type="range" id="veChmVegetationOpacity" min="0" max="100" value="100" aria-label="Непрозрачност на 3D растителността"><output id="veChmVegetationValue">100%</output></label><label><input id="veChmNatural" type="checkbox" checked> Естествени цветове на 3D растителността</label><small>Височинни цветове (растер и аналитичен 3D режим):</small><div id="veChmLegend"></div><small id="veChmStatus" role="status" aria-live="polite"></small><div><a href="https://source.coop/tge-labs/meta-chm-v2" target="_blank" rel="noopener">Данни и лиценз</a> · <a href="https://arxiv.org/abs/2603.06382" target="_blank" rel="noopener">Методика</a></div><small>0: без корона или липса на данни. 3D символите са по пиксели, не инвентаризация на отделни растения. Отделни обемни корони; при гъста растителност се избират групи от обемни корони според покритието. Растерът запазва изходните височини. Под 5 m: храстова форма; от 5 m: дървесна форма. Типът листа е от <a href="'+DLT_LINK+'" target="_blank" rel="noopener">Copernicus DLT 2018 · 10 m</a>: иглолистни с конусовидни корони, широколистни с разклонени корони. При недостъпност на услугата: резервна извадка ~100 m (ако е налична); при липса на класификация — неутрална форма. Силуетите и цветовете не определят отделен вид.</small></div>';
   const legend=ui.querySelector("#veChmLegend");
   for(let i=0;i<STOPS.length;i++){
     const [lo,col]=STOPS[i],hi=STOPS[i+1]?.[0],row=document.createElement("div"),sw=document.createElement("span");
     row.style.cssText="display:flex;align-items:center;gap:7px;font-size:12px";
     sw.style.cssText="display:inline-block;width:18px;height:10px;border-radius:2px;background:"+col;
     row.append(sw,document.createTextNode(hi?lo+"–"+hi+" m":lo+"+ m"));legend.append(row);
   }
   p.append(ui);
   const cb=ui.querySelector("#veChmToggle"),op=ui.querySelector("#veChmOpacity"),vo=ui.querySelector("#veChmVegetationOpacity"),three=ui.querySelector("#veChm3d"),natural=ui.querySelector("#veChmNatural");
   cb.checked=enabled;op.value=rasterOpacity;vo.value=vegetationOpacity;three.checked=detail;natural.checked=naturalColors;ui.querySelector("#veChmRaster3d").checked=rasterIn3d;
   const updateReadouts=()=>{
     ui.querySelector("#veChmRasterValue").textContent=rasterOpacity+"%";
     ui.querySelector("#veChmVegetationValue").textContent=vegetationOpacity+"%";
   };
   updateReadouts();
   cb.onchange=()=>{enabled=cb.checked;if(enabled){readCount=failedCount=0;}apply();};
   op.oninput=()=>{rasterOpacity=Number(op.value);updateReadouts();paintRaster();};
   vo.oninput=()=>{const wasHidden=vegetationOpacity<=0;vegetationOpacity=Number(vo.value);updateReadouts();paintVegetation();if(wasHidden||vegetationOpacity<=0)schedule(true);};
   three.onchange=()=>{detail=three.checked;paintRaster();schedule(true);};
   ui.querySelector("#veChmRaster3d").onchange=e=>{rasterIn3d=e.target.checked;paintRaster();};
   natural.onchange=()=>{naturalColors=natural.checked;models?.setNaturalColors(naturalColors);};
   syncText();
 }
 function wantsRaster(){return enabled&&rasterOpacity>0&&(!in3d()||!detail||m.getZoom()<MIN_3D_ZOOM||rasterIn3d);}
 function paintRaster(){
   if(!m.getLayer(FLAT))return;
   const op=rasterOpacity/100,visibility=wantsRaster()?"visible":"none";
   // Never invalidate the style or restart tile work on an unchanged slider.
   if(m.getPaintProperty(FLAT,"raster-opacity")!==op)m.setPaintProperty(FLAT,"raster-opacity",op);
   if(m.getLayoutProperty(FLAT,"visibility")!==visibility)m.setLayoutProperty(FLAT,"visibility",visibility);
 }
 function paintVegetation(){models?.setOpacity(vegetationOpacity/100);}
 function beforeLabels(){return m.getStyle()?.layers?.find(l=>l.type==="symbol")?.id;}
 function install(){
   if(!m.getSource(ID))m.addSource(ID,{type:"raster",tiles:["vechm://{z}/{x}/{y}"],tileSize:256,minzoom:6,maxzoom:17,bounds:LIMIT,attribution:ATTR});
   if(!m.getLayer(FLAT))m.addLayer({id:FLAT,type:"raster",source:ID,minzoom:6,layout:{"visibility":wantsRaster()?"visible":"none"},paint:{"raster-opacity":rasterOpacity/100,"raster-resampling":"nearest","raster-fade-duration":0}},beforeLabels());

 }
 function clearVolume(){
   if(abort){abort.abort();abort=null;}
   queued=false;building=false;
   signature="";lastCount=0;
   models?.setPoints([]);
 }
 function in3d(){return typeof window.wxMode==="string"?window.wxMode==="3d":!!m.getTerrain?.()||m.getPitch()>15;}
 function apply(){
   try{
     if(enabled){install();paintRaster();paintVegetation();schedule(true);}
     else{clearVolume();if(m.getLayer(FLAT))m.setLayoutProperty(FLAT,"visibility","none");volumeNote="";syncText();}
   }catch(e){volumeNote="CHM: "+e.message;syncText();}
 }
 function schedule(force){
   clearTimeout(timer);
   if(force){signature="";if(abort){abort.abort();abort=null;}}
   queued=true;syncText();timer=setTimeout(()=>{queued=false;updateVolume();syncText();},QUIET_MS);
 }
 async function updateVolume(){
   if(!enabled)return;
   paintRaster();
   if(m.isMoving()){schedule(false);return;}
   if(!m.getSource(ID)){try{install();}catch(e){volumeNote=e.message;syncText();return;}}
   if(!detail||!in3d()||m.getZoom()<MIN_3D_ZOOM||vegetationOpacity<=0){
     clearVolume();
     volumeNote="2D височини. За 3D включете релеф и приближете (zoom 12.5+).";syncText();return;
   }
   try{
     if(!models)models=createVegetationModels(m,()=>enabled&&detail&&in3d()&&m.getZoom()>=MIN_3D_ZOOM,value=>{building=value;syncText();});
     if(!m.getLayer(VOLUME))m.addLayer(models.layer);
     models.setOpacity(vegetationOpacity/100);
     models.setNaturalColors(naturalColors);
   }catch(e){volumeNote="3D CHM: "+e.message;syncText();return;}
   const eye=m.transform?.getCameraLngLat?.()||m.getCenter();
   let list;
   if(m.getPitch()>=65){
     const distance=m.transform.cameraToCenterDistance/m.transform.worldSize/
       ml.MercatorCoordinate.fromLngLat(eye).meterInMercatorCoordinateUnits();
     list=cameraTiles([eye.lng,eye.lat],m.getZoom(),m.getBearing(),distance);
   }else{
     const b=m.getBounds();
     list=tilesFor([b.getWest(),b.getSouth(),b.getEast(),b.getNorth()],m.getZoom());
   }
   // Load near the camera first, not an arbitrary top-left tile.
   list.sort((a,b)=>{
     const dist=([z,x,y])=>{const [u,v]=xy(eye.lng,eye.lat,z);return Math.hypot(u-x-.5,v-y-.5)/2**z;};
     return dist(a)-dist(b);
   });
   if(!list.length){clearVolume();volumeNote="Извън областта или твърде широк 3D изглед.";syncText();return;}
   const key=JSON.stringify([...list].sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[2]-b[2]));
   if(key===signature)return;
   if(abort)abort.abort();const ctl=new AbortController();abort=ctl;signature=key;
   try{
   // Keep the previous models during the asynchronous LOD transition; swap atomically.
   volumeNote="Зареждане на 3D растителност…";syncText();
   const points=[],groups=[];let errors=0,sourceCount=0,previewShown=false;
   // Bound concurrent COG reads and total geometry.
   for(let i=0;i<list.length;i+=2){
     const result=await Promise.allSettled(list.slice(i,i+2).map(([z,x,y])=>readPopulation(z,x,y,ctl.signal)));
     if(ctl.signal.aborted||!enabled)return;
     for(let j=0;j<result.length;j++){
       const r=result[j];
       if(r.status==="fulfilled"){
         sourceCount+=r.value.length;
         if(r.value.length)groups.push({tile:list[i+j],points:r.value});
       }else errors++;
     }
     // First positive CHM tile is drawable immediately, without DLT or
     // waiting for every tile in the view to reach the phone.
     if(!previewShown&&groups.length){
       previewShown=true;
       models.setPoints(spatialLOD(groups.flatMap(g=>g.points),pointBudget));
       volumeNote="3D растителност: зареждане на останалите участъци…";syncText();
     }
   }
   if(ctl.signal.aborted||!enabled||!m.getLayer(VOLUME))return;
   // Allocate samples proportionally to actual positive pixels, so sparse
   // neighboring tiles do not reduce the native detail of an isolated grove.
   const fraction=Math.min(1,pointBudget*2/Math.max(1,sourceCount));
   for(const group of groups){
     group.points=spatialLOD(group.points,Math.max(1,Math.floor(group.points.length*fraction))).map(p=>({...p,leafType:0}));
     points.push(...group.points);
   }
   if(!lastCount&&(points.length||errors<list.length)&&!points.length)models.setPoints(points);
   else if(!points.length&&errors<list.length)models.setPoints([]);
   const native=list[0][0]===NATIVE_ZOOM;
   lastCount=sourceCount;
   const spacing=points[0]?.spacing??0;
   volumeNote=lastCount?"3D: "+lastCount.toLocaleString("bg-BG")+" CHM проби (адаптивна 3D геометрия), "+(native?"изходни пиксели, с адаптивно пространствено обобщаване":"групи от корони, изходна стъпка ~"+spacing.toFixed(1)+" m")+", височина 1:1.":(errors===list.length?"Новите плочки не са заредени; запазен е предишният изглед.":"Няма положителни CHM стойности в този изглед.");
   if(errors){volumeNote+=" Недостъпни 3D плочки: "+errors+".";signature="";}
   const heightNote=volumeNote;
   if(!points.length){syncText();return;}
   // Commit trees now. Classification is a visual refinement, not a dependency.
   models.setPoints(points);
   volumeNote=heightNote+" Зареждане на типа листа (DLT)…";syncText();
   const types=await classifyPopulation(groups,ctl.signal);
   if(!types||ctl.signal.aborted||!enabled||!m.getLayer(VOLUME))return;
   models.setPoints(points);
   volumeNote=heightNote+" DLT 2018 (10 m): "+types.classified.toLocaleString("bg-BG")+" класифицирани символа; "+types.conifer.toLocaleString("bg-BG")+" иглолистни.";
   if(types.fallback)volumeNote+=" За "+types.fallback.toLocaleString("bg-BG")+" символа: резервна извадка ~100 m (проекция).";
   if(types.failed){volumeNote+=" Някои DLT плочки са недостъпни; неутрални корони.";signature="";}
   syncText();
   }catch(error){if(!ctl.signal.aborted){signature="";volumeNote="3D CHM: "+error.message;syncText();}}finally{if(abort===ctl){abort=null;syncText();}}
 }
 ensurePanel();
 const observer=new MutationObserver(ensurePanel);observer.observe(panel,{childList:true});
 m.on("movestart",()=>{
   if(!enabled)return;
   clearTimeout(timer);clearTimeout(terrainTimer);
   // Keep in-flight reads. Abort only when the desired tile set changes.
   models?.markMoving();
 });
 m.on("moveend",()=>{if(enabled){paintRaster();schedule(false);}});
 m.on("terrain",()=>{if(enabled){paintRaster();models?.invalidate();schedule(true);}});
 m.on("sourcedata",e=>{
   if(e.sourceId===ID)syncText();
   if(!enabled||!models||e.sourceId!==m.getTerrain?.()?.source)return;
   clearTimeout(terrainTimer);terrainTimer=setTimeout(()=>{if(!m.isMoving()&&enabled&&detail&&in3d()&&Date.now()-lastTerrainRefresh>2500){lastTerrainRefresh=Date.now();models?.invalidate();}},1500);
 });
 m.on("idle",()=>{if(enabled)syncText();});
 m.on("style.load",()=>{signature="";if(enabled)apply();});
 m.on("load",()=>{if(enabled)apply();});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();


