/* Via Eolica wind project turbine locations and registry links. */
(function(){
"use strict";
const SOURCE="ve-wind-projects";
const LAYER=SOURCE+"-turbines";
const STYLED_LAYER=LAYER+"-styled";
const MODEL_LAYER="ve-wind-turbines-3d";
const MARKER_LAYERS=[LAYER,STYLED_LAYER];
const IMAGE=SOURCE+"-qml-marker";
const DETAIL_ZOOM=12.5;
const EXISTING_ROTOR_RPM=14;
const PROJECT_ROTOR_RPM=8;
const RADIANS_PER_RPM_MILLISECOND=2*Math.PI/60000;
const ROTOR_TILT_DEGREES=5;
const ROTOR_FRONT_CLEARANCE=1.15; // metres forward along the tilted shaft
// Cartographic rotor diameters, not factual turbine dimensions.
const PROJECT_RD=185;
const EXISTING_RD=90;
// Upstream obstacles/index.json defines the typical total height as 125 m.
const DEFAULT_EXISTING_TIP_HEIGHT=125;
const EXISTING_SOURCE="ve-wind-existing";
const EXISTING_LAYER=EXISTING_SOURCE+"-turbines";
const EXISTING_STYLED=EXISTING_LAYER+"-styled";
const EXISTING_LAYERS=[EXISTING_LAYER,EXISTING_STYLED];
const EXISTING_DATA="data/wind-existing.geojson?v=4";
const INACTIVE_SOURCE="ve-wind-inactive";
const GHOST_LAYER="ve-wind-ghost-turbines";
const GHOST_STYLED=GHOST_LAYER+"-styled";
const DEMOLISHED_LAYER="ve-wind-demolished-turbines";
const INACTIVE_LAYERS=[GHOST_LAYER,GHOST_STYLED,DEMOLISHED_LAYER];
const INACTIVE_DATA="data/wind-removed-or-unbuilt.geojson?v=1";
const GHOST_STATUS="pad_components";
const isGhost=feature=>feature.properties.audit_status===GHOST_STATUS;
const ghostExpression=(ghost,normal)=>["case",["==",["get","audit_status"],GHOST_STATUS],ghost,normal];
// Transparent, diffuse and unlit: no specular reflections, shadows or beacon.
const GHOST_OPACITY=.34;
const EXISTING_ATTR='<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>';
function overviewPaint(color){
 return {"circle-color":color,"circle-radius":["interpolate",["linear"],["zoom"],6,2.4,10,4.2,14,6],
   "circle-opacity":0.95,"circle-stroke-width":1,"circle-stroke-color":"#fff"};
}
function turbineLayout({pixels,metres},rd=PROJECT_RD){
 // The raster circle was drawn at PROJECT_RD. Scale it and the same image
 // together so its ground diameter is exactly rd, in either map view.
 const iconSize=zoom=>["*",512*2**zoom*metres/pixels.width*(rd/PROJECT_RD),["get","mercator_units_per_metre"]];
 return {"icon-image":IMAGE,
   "icon-size":["interpolate",["exponential",2],["zoom"],DETAIL_ZOOM,iconSize(DETAIL_ZOOM),24,iconSize(24)],
   "icon-allow-overlap":true,"icon-ignore-placement":true,
   "icon-rotation-alignment":"map","icon-pitch-alignment":"map"};
}
const DATA="data/wind-projects.geojson?v=2";

async function loadTurbineStyle(){
 const image=new Image();
 image.src="data:image/webp;base64,"+TURBINE_WEBP;
 await image.decode();

 // The centered raster marker and dotted circle from the supplied QGIS style.
 const diameter=PROJECT_RD,angle=-89*Math.PI/180,height=diameter*image.height/image.width;
 const offsetX=5,offsetY=-35,outlineWidth=2;
 const cos=Math.cos(angle),sin=Math.sin(angle);
 const xExtent=Math.abs(offsetX*cos-offsetY*sin)+(Math.abs(cos)*diameter+Math.abs(sin)*height)/2;
 const yExtent=Math.abs(offsetX*sin+offsetY*cos)+(Math.abs(sin)*diameter+Math.abs(cos)*height)/2;
 const metres=2*Math.ceil(Math.max((diameter+outlineWidth)/2,xExtent,yExtent)+2);
 const canvas=document.createElement("canvas");
 canvas.width=canvas.height=768;
 const ctx=canvas.getContext("2d");
 ctx.translate(canvas.width/2,canvas.height/2);
 ctx.scale(canvas.width/metres,canvas.height/metres);
 ctx.save();
 ctx.rotate(angle);
 ctx.translate(offsetX,offsetY);
 ctx.drawImage(image,-diameter/2,-height/2,diameter,height);
 ctx.restore();

 ctx.strokeStyle="#e31a1c";
 ctx.lineWidth=outlineWidth;
 ctx.lineCap="square";
 ctx.setLineDash([outlineWidth,outlineWidth*2]);
 ctx.beginPath();
 ctx.arc(0,0,diameter/2,0,2*Math.PI);
 ctx.stroke();
 return {pixels:ctx.getImageData(0,0,canvas.width,canvas.height),metres};
}

function readTurbineMesh(three,view,offset){
 const vertices=view.getUint16(offset,true),indicesCount=3*view.getUint16(offset+2,true);
 const firstVertex=offset+4,indexOffset=firstVertex+vertices*12;
 const nextOffset=indexOffset+indicesCount*2;
 if(!vertices||!indicesCount||nextOffset>view.byteLength)
   throw Error("Invalid turbine geometry");
 const positions=new Float32Array(vertices*3),normals=new Float32Array(vertices*3);
 const colors=new Float32Array(vertices*3),indices=new Uint16Array(indicesCount);
 const color=new three.Color();
 for(let vertex=0;vertex<vertices;vertex++){
   const offset=firstVertex+vertex*12;
   for(let axis=0;axis<3;axis++){
     positions[vertex*3+axis]=view.getInt16(offset+axis*2,true)/200;
     normals[vertex*3+axis]=view.getInt8(offset+6+axis)/127;
   }
   color.setRGB(view.getUint8(offset+9)/255,view.getUint8(offset+10)/255,
     view.getUint8(offset+11)/255,three.SRGBColorSpace).toArray(colors,vertex*3);
 }
 for(let i=0;i<indicesCount;i++)indices[i]=view.getUint16(indexOffset+i*2,true);
 const geometry=new three.BufferGeometry();
 geometry.setAttribute("position",new three.BufferAttribute(positions,3));
 geometry.setAttribute("normal",new three.BufferAttribute(normals,3));
 geometry.setAttribute("color",new three.BufferAttribute(colors,3));
 geometry.setIndex(new three.BufferAttribute(indices,1));
 return {geometry,nextOffset};
}

// Refine the original airfoil without replacing the authored hub or paint bands.
// The three blades are radial around the Y axis. Preserve their span and
// leading edge; widen the mid chord subtly and smooth the vertex normals
// across tessellation and stripe boundaries.
function refineBladeProfiles(three,geometry){
 const pos=geometry.getAttribute("position"),normal=geometry.getAttribute("normal");
 const originalNormals=normal.array.slice(),blade=new Uint8Array(pos.count);
 const keys=[],smooth=new Map();
 for(let i=0;i<pos.count;i++){
   const x=pos.getX(i),z=pos.getZ(i);
   const angle=Math.round(Math.atan2(x,z)/(2*Math.PI/3))*(2*Math.PI/3);
   const sin=Math.sin(angle),cos=Math.cos(angle);
   const span=x*sin+z*cos,chord=x*cos-z*sin;
   if(span<2.875)continue;
   blade[i]=1;
   // Rounded blend at both ends leaves the root connection and tip intact.
   const t=Math.max(0,Math.min(1,(span-2.88)/(50.31-2.88)));
   const gain=1+0.12*Math.pow(Math.sin(Math.PI*t),2);
   const c=-0.53+(chord+0.53)*gain;
   keys[i]=[Math.round(x*200),Math.round(pos.getY(i)*200),Math.round(z*200)].join(",");
   pos.setX(i,span*sin+c*cos);pos.setZ(i,span*cos-c*sin);
 }
 pos.needsUpdate=true;
 geometry.computeVertexNormals();
 const v=new three.Vector3();
 for(let i=0;i<pos.count;i++)if(blade[i]){
   if(!smooth.has(keys[i]))smooth.set(keys[i],new three.Vector3());
   smooth.get(keys[i]).add(v.fromBufferAttribute(normal,i));
 }
 for(let i=0;i<pos.count;i++){
   if(blade[i]){
     v.copy(smooth.get(keys[i])).normalize();
     if(v.lengthSq()>0)normal.setXYZ(i,v.x,v.y,v.z);
     else {
       v.fromArray(originalNormals,i*3).normalize();
       normal.setXYZ(i,v.x,v.y,v.z);
     }
   }else {
     v.fromArray(originalNormals,i*3).normalize();
     normal.setXYZ(i,v.x,v.y,v.z);
   }
 }
 normal.needsUpdate=true;
}

// The DAE rotor contains coincident front/back triangles (opposite normals).
// Keep one physical surface per position triple and make all duplicated
// airfoil vertices share a consistently outward normal. Paint is untouched.
function removeRotorDoubleFaces(three,geometry){
 const pos=geometry.getAttribute("position"),normal=geometry.getAttribute("normal"),index=geometry.index.array;
 const profiles=[new Map(),new Map(),new Map()],info=[],groups=new Map();
 const key=i=>[pos.getX(i),pos.getY(i),pos.getZ(i)].map(x=>Math.round(x*100000)).join("/");
 for(let i=0;i<pos.count;i++){
   const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i),k=Math.round(Math.atan2(x,z)/(2*Math.PI/3)),a=k*2*Math.PI/3,si=Math.sin(a),co=Math.cos(a);
   const r=x*si+z*co,c=x*co-z*si,b=((k%3)+3)%3;
   const data={x,y,z,si,co,r,c,b};info.push(data);
   const id=key(i);if(!groups.has(id))groups.set(id,[]);groups.get(id).push(i);
   if(r<2.875)continue;
   const slot=Math.round(r*4),map=profiles[b];let q=map.get(slot);
   if(!q){q={r:slot/4,minC:c,maxC:c,minY:y,maxY:y,n:0};map.set(slot,q);}
   q.minC=Math.min(q.minC,c);q.maxC=Math.max(q.maxC,c);q.minY=Math.min(q.minY,y);q.maxY=Math.max(q.maxY,y);q.n++;
 }
 const rings=profiles.map(m=>[...m.values()].filter(q=>q.maxC-q.minC>.015&&q.maxY-q.minY>.015));
 const N=new three.Vector3(),out=new three.Vector3(),sum=new three.Vector3(),fallback=new three.Vector3();
 for(const ids of groups.values()){
   const d=info[ids[0]];
   if(d.r>=2.875&&rings[d.b].length){
     let q=rings[d.b][0];for(const v of rings[d.b])if(Math.abs(v.r-d.r)<Math.abs(q.r-d.r))q=v;
     const c=d.c-(q.minC+q.maxC)/2,y=d.y-(q.minY+q.maxY)/2;
     out.set(c*d.co,y,-c*d.si);
     // At a blade tip the span direction completes the outward normal.
     if(d.r>51)out.addScaledVector(fallback.set(d.si,0,d.co),Math.min(.2,(d.r-51)*.06));
   }else out.set(d.x,(d.y+1.6)*.8,d.z);
   if(out.lengthSq()<1e-12)out.set(0,1,0);else out.normalize();
   sum.set(0,0,0);
   for(const i of ids){N.fromBufferAttribute(normal,i).normalize();if(N.dot(out)<0)N.negate();sum.add(N);}
   if(sum.lengthSq()<1e-12)sum.copy(out);else sum.normalize();
   for(const i of ids)normal.setXYZ(i,sum.x,sum.y,sum.z);
 }
 const unique=new Set(),faces=[],a=new three.Vector3(),b=new three.Vector3(),c=new three.Vector3(),cross=new three.Vector3();
 for(let i=0;i<index.length;i+=3){
   const ia=index[i],ib=index[i+1],ic=index[i+2],id=[key(ia),key(ib),key(ic)].sort().join("|");
   if(unique.has(id))continue;unique.add(id);
   a.fromBufferAttribute(pos,ia);b.fromBufferAttribute(pos,ib).sub(a);c.fromBufferAttribute(pos,ic).sub(a);cross.crossVectors(b,c);
   sum.fromBufferAttribute(normal,ia).add(N.fromBufferAttribute(normal,ib)).add(N.fromBufferAttribute(normal,ic));
   if(cross.dot(sum)<0)faces.push(ia,ic,ib);else faces.push(ia,ib,ic);
 }
 geometry.setIndex(new three.BufferAttribute(new Uint16Array(faces),1));normal.needsUpdate=true;
}

// The exported red/white seams contain overlapping, independently triangulated
// airfoil strips (up to 48 nearly coincident points instead of 24 per ring).
// Reconnect the original outer-blade profiles as a single watertight skin.
// Preserve the original paint transitions, tip and inner blade attachment.
function repairBladePaintSurface(three,geometry){
 const pos=geometry.getAttribute("position"),normal=geometry.getAttribute("normal"),color=geometry.getAttribute("color");
 const key=p=>p.map(x=>Math.round(x*100000)).join("/");
 const blades=[[],[],[]],points=new Map(),vertex=[];
 for(let i=0;i<pos.count;i++){
   const p=[pos.getX(i),pos.getY(i),pos.getZ(i)],k=Math.round(Math.atan2(p[0],p[2])/(2*Math.PI/3)),a=k*2*Math.PI/3;
   const si=Math.sin(a),co=Math.cos(a),r=p[0]*si+p[2]*co,c=p[0]*co-p[2]*si,b=(k+3)%3;
   const red=color.getX(i)>2*color.getY(i),id=key(p);
   let v=points.get(id);
   if(!v){v={p,r,c,b,red,white:!red,ids:[]};points.set(id,v);if(r>20)blades[b].push(v);}
   else{v.red||=red;v.white||=!red;}
   v.ids.push(i);vertex.push(v);
 }
 const plans=[];
 for(const blade of blades){
   const rings=[];
   for(const v of blade.sort((a,b)=>a.r-b.r)){
     const last=rings[rings.length-1];
     if(!last||v.r-last[last.length-1].r>.10)rings.push([v]);else last.push(v);
   }
   const first=rings.findIndex(r=>r.some(v=>v.red&&v.white));
   if(first<1||rings.length-first!==6)return;
   const outer=rings.slice(first-1),threshold=outer[0][0].r-.12;
   const profiles=[];
   for(const ring of outer){
     if(ring.length<24||ring.length>48)return;
     // Near-duplicates only occur at color transitions. Keep one authored
     // point from each closest pair, never collapse the thin rounded tip.
     const points=ring.map(v=>v);
     while(points.length>24){
       let best=Infinity,ai=-1,bi=-1;
       for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++){
         const d=Math.hypot(...points[i].p.map((x,k)=>x-points[j].p[k]));
         if(d<best){best=d;ai=i;bi=j;}
       }
       if(best>.065)return;
       points.splice(bi,1);
     }
     const cc=(Math.min(...points.map(v=>v.c))+Math.max(...points.map(v=>v.c)))/2,
       yc=(Math.min(...points.map(v=>v.p[1]))+Math.max(...points.map(v=>v.p[1])))/2;
     const dc=Math.max(.001,...points.map(v=>Math.abs(v.c-cc))),dy=Math.max(.001,...points.map(v=>Math.abs(v.p[1]-yc)));
     const uv=v=>[(v.c-cc)/dc,(v.p[1]-yc)/dy];
     points.sort((a,b)=>Math.atan2(uv(a)[1],uv(a)[0])-Math.atan2(uv(b)[1],uv(b)[0]));
     // Align successive airfoils even if the angular sort crosses its seam.
     if(profiles.length){
       const prev=profiles[profiles.length-1].uv;
       let best=Infinity,shift=0;
       for(let s=0;s<24;s++){let cost=0;for(let i=0;i<24;i++){const u=uv(points[(i+s)%24]);cost+=(u[0]-prev[i][0])**2+(u[1]-prev[i][1])**2;}if(cost<best){best=cost;shift=s;}}
       points.push(...points.splice(0,shift));
     }
     profiles.push({points,uv:points.map(uv),red:ring.some(v=>v.red),white:ring.some(v=>v.white)});
   }
   plans.push({threshold,profiles});
 }
 const P=[],N=[],C=[],faces=[],old=new Map(),smooth=new Map(),affected=new Set();
 const read=(a,i)=>[a.getX(i),a.getY(i),a.getZ(i)];
 const add=(p,n,c)=>{const i=P.length/3;P.push(...p);N.push(...n);C.push(...c);return i;};
 const keep=i=>{if(!old.has(i))old.set(i,add(vertex[i].p,read(normal,i),read(color,i)));return old.get(i);};
 const ix=geometry.index.array;
 for(let i=0;i<ix.length;i+=3){
   const tri=[ix[i],ix[i+1],ix[i+2]],v=tri.map(t=>vertex[t]),b=v[0].b;
   if(v.every(p=>p.b===b&&p.r>=plans[b].threshold))continue;
   faces.push(...tri.map(keep));
 }
 const red=new three.Color().setRGB(217/255,25/255,32/255,three.SRGBColorSpace).toArray();
 const white=[1,1,1];
 for(const {profiles} of plans){
   const addRing=(profile,paint)=>profile.points.map(v=>{affected.add(key(v.p));return add(v.p,[0,0,0],paint);});
   for(let r=0;r<profiles.length-1;r++){
     const a=profiles[r],b=profiles[r+1];
     const paint=(a.red&&!a.white||b.red&&!b.white)?red:white;
     const lo=addRing(a,paint),hi=addRing(b,paint);
     for(let j=0;j<24;j++){const k=(j+1)%24;faces.push(lo[j],lo[k],hi[j],lo[k],hi[k],hi[j]);}
   }
   const tip=profiles[profiles.length-1],hi=addRing(tip,red);
   const p=[0,0,0];for(const v of tip.points)for(let k=0;k<3;k++)p[k]+=v.p[k]/24;
   affected.add(key(p));const mid=add(p,[0,0,0],red);
   for(let j=0;j<24;j++)faces.push(hi[j],hi[(j+1)%24],mid);
 }
 // Angle-weighted normals from the single skin, including the adjoining
 // original blade faces. Duplicate color vertices have exactly one normal.
 const a=new three.Vector3(),b=new three.Vector3(),c=new three.Vector3(),u=new three.Vector3(),v=new three.Vector3(),n=new three.Vector3();
 for(let i=0;i<faces.length;i+=3){
   const ids=faces.slice(i,i+3),keys=ids.map(t=>key(P.slice(t*3,t*3+3)));
   if(!keys.some(k=>affected.has(k)))continue;
   a.fromArray(P,ids[0]*3);b.fromArray(P,ids[1]*3);c.fromArray(P,ids[2]*3);
   n.crossVectors(u.subVectors(b,a),v.subVectors(c,a)).normalize();
   const verts=[a,b,c];
   for(let j=0;j<3;j++)if(affected.has(keys[j])){
     const angle=u.subVectors(verts[(j+1)%3],verts[j]).angleTo(v.subVectors(verts[(j+2)%3],verts[j]));
     if(!smooth.has(keys[j]))smooth.set(keys[j],new three.Vector3());
     smooth.get(keys[j]).addScaledVector(n,angle);
   }
 }
 for(let i=0;i<P.length/3;i++){const v=smooth.get(key(P.slice(i*3,i*3+3)));if(v&&v.lengthSq()>1e-12)v.clone().normalize().toArray(N,i*3);}
 geometry.setAttribute("position",new three.Float32BufferAttribute(P,3));
 geometry.setAttribute("normal",new three.Float32BufferAttribute(N,3));
 geometry.setAttribute("color",new three.Float32BufferAttribute(C,3));
 geometry.setIndex(new three.BufferAttribute(new Uint16Array(faces),1));
 return true;
}

function makeContactShadow(three,count){
 const canvas=document.createElement("canvas");canvas.width=canvas.height=64;
 const ctx=canvas.getContext("2d");
 const g=ctx.createRadialGradient(32,32,1,32,32,31.5);
 g.addColorStop(0,"rgba(25,28,30,0.52)");
 g.addColorStop(0.35,"rgba(25,28,30,0.36)");
 g.addColorStop(1,"rgba(25,28,30,0)");
 ctx.fillStyle=g;ctx.fillRect(0,0,64,64);
 const texture=new three.CanvasTexture(canvas);
 const material=new three.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,
   polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,side:three.DoubleSide});
 const mesh=new three.InstancedMesh(new three.PlaneGeometry(1,1),material,count);
 mesh.instanceMatrix.setUsage(three.DynamicDrawUsage);mesh.count=0;
 return mesh;
}

// Lightweight shadow silhouettes: tower, nacelle and three animated blades.
function shadowGeometry(three,geometry){
 const hub=geometry.hub,body=geometry.body.getAttribute("position"),rotor=geometry.rotor.getAttribute("position");
 let base=0,top=0,radius=0;
 for(let i=0;i<body.count;i++){
   const h=body.getZ(i),r=Math.hypot(body.getX(i),body.getY(i));
   if(h<2)base=Math.max(base,r);
   if(h>hub.z*.93&&h<hub.z*.98)top=Math.max(top,r);
 }
 for(let i=0;i<rotor.count;i++)radius=Math.max(radius,Math.hypot(rotor.getX(i),rotor.getZ(i)));
 base=Math.max(1,Math.min(5,base));top=Math.max(.7,Math.min(base,top));
 const tower=new three.CylinderGeometry(top,base,hub.z,8,1,false);
 tower.rotateX(Math.PI/2);tower.translate(0,0,hub.z/2);
 // Nacelle and mast share a single proxy (no shadow-map render pass).
 const nacelle=new three.BoxGeometry(3.2,6.8,3.2);nacelle.translate(hub.x,hub.y+1.5,hub.z);
 const vertices=[];
 for(const g of [tower,nacelle]){
   const non=g.toNonIndexed();vertices.push(...non.attributes.position.array);non.dispose();g.dispose();
 }
 const towerProxy=new three.BufferGeometry();towerProxy.setAttribute("position",new three.Float32BufferAttribute(vertices,3));
 const blade=[];
 for(let n=0;n<3;n++){
   const a=n*2*Math.PI/3,cos=Math.cos(a),sin=Math.sin(a);
   const pts=[[0,0],[radius*.13,-radius*.025],[radius*.36,-radius*.042],[radius*.70,-radius*.025],[radius,0],[radius*.65,radius*.012],[radius*.21,radius*.018]];
   const v=pts.map(([r,c])=>[r*sin+c*cos,0,r*cos-c*sin]);
   for(let j=1;j<v.length-1;j++)blade.push(...v[0],...v[j],...v[j+1]);
 }
 const rotorProxy=new three.BufferGeometry();rotorProxy.setAttribute("position",new three.Float32BufferAttribute(blade,3));
 return [towerProxy,rotorProxy];
}
function obstructionLights(three,count){
 const g=new three.BufferGeometry(),positions=new Float32Array(count*3);
 g.setAttribute("position",new three.BufferAttribute(positions,3).setUsage(three.DynamicDrawUsage));
 g.setDrawRange(0,0);
 const m=new three.ShaderMaterial({transparent:true,depthWrite:false,depthTest:true,blending:three.AdditiveBlending,
   uniforms:{pulse:{value:1},pixelRatio:{value:Math.min(window.devicePixelRatio||1,2)}},
   vertexShader:`uniform float pixelRatio;void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=8.*pixelRatio;}`,
   fragmentShader:`uniform float pulse;void main(){float r=length(gl_PointCoord-.5)*2.;float a=exp(-r*r*5.)*(1.-smoothstep(.75,1.,r));float core=1.-smoothstep(.08,.30,r);gl_FragColor=vec4(1.,.045+.64*core,.012+.35*core,a*pulse);}`});
 const lights=new three.Points(g,m);lights.frustumCulled=false;return lights;
}

async function loadTurbineGeometry(three){
 const compressed=Uint8Array.from(atob(TURBINE_MODEL),character=>character.charCodeAt(0));
 const stream=new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip"));
 const view=new DataView(await new Response(stream).arrayBuffer());
 const hub=new three.Vector3(view.getInt16(0,true)/200,view.getInt16(2,true)/200,view.getInt16(4,true)/200);
 const body=readTurbineMesh(three,view,6);
 const rotor=readTurbineMesh(three,view,body.nextOffset);
 if(rotor.nextOffset!==view.byteLength)throw Error("Invalid turbine model length");
 refineBladeProfiles(three,rotor.geometry);
 removeRotorDoubleFaces(three,rotor.geometry);
 if(!repairBladePaintSurface(three,rotor.geometry))console.warn("Via Eolica: unexpected blade profile topology, retaining original surface");
 rotor.geometry.computeBoundingSphere();
 // Keep the sphere valid at every angle around the hub.
 const sphere=rotor.geometry.boundingSphere;
 sphere.radius+=sphere.center.length();
 sphere.center.set(0,0,0);
 return {hub,body:body.geometry,rotor:rotor.geometry};
}

// Total height above the model's base when a blade is at its highest point.
// Measure the actual mesh, including shaft offset and rotor tilt, rather than
// treating the hub height as the blade-tip height.
function modelTipHeight(geometry){
 const tilt=-ROTOR_TILT_DEGREES*Math.PI/180,sin=Math.sin(tilt),cos=Math.cos(tilt);
 const body=geometry.body.getAttribute("position"),rotor=geometry.rotor.getAttribute("position");
 let top=0;
 for(let i=0;i<body.count;i++)top=Math.max(top,body.getZ(i));
 const hubZ=geometry.hub.z-ROTOR_FRONT_CLEARANCE*sin;
 for(let i=0;i<rotor.count;i++){
   const radius=Math.hypot(rotor.getX(i),rotor.getZ(i));
   top=Math.max(top,hubZ+rotor.getY(i)*sin+radius*cos);
 }
 return top;
}
function turbineModelScale(feature,tipHeight){
 // Project models retain their authored dimensions. Existing OSM turbines
 // have total (blade-tip) heights, many of which are explicitly typical.
 if(feature.properties.k!=="turbine")return 1;
 const h=Number(feature.properties.height_m);
 return (Number.isFinite(h)&&h>0?h:DEFAULT_EXISTING_TIP_HEIGHT)/tipHeight;
}
// Use the very same Open-Meteo 120 m forecast as the weather chip.
// Prefer its exact nearby cell, then the cached 120 m wind-layer grid,
// and only request missing local cells in a small deduplicated batch.
function rotorForecast(map,onUpdate){
 const cache=new Map(),requested=new Map();
 let timer=0,controller=null,nextRequest=0,stopped=false,pending=[];
 const key=([lng,lat])=>Math.round(lat*20)+"/"+Math.round(lng*20);
 function sample(c){
   const chip=window.veWeather120?.(c[0],c[1]);
   if(chip&&Number.isFinite(chip.direction)&&chip.speed>.1)return chip;
   const cell=cache.get(key(c));
   if(cell&&Date.now()-cell.at<900000){
     const time=new Date(Date.now()+(window.wxFcState?.hour||0)*3600000).toISOString().slice(0,13);
     const i=cell.hourly.time.findIndex(t=>t.slice(0,13)===time);
     const direction=cell.hourly.wind_direction_120m[i],speed=cell.hourly.wind_speed_120m[i];
     if(Number.isFinite(direction)&&Number.isFinite(speed)&&speed>.1)return {direction,speed};
   }
   const state=window.wxWindState;
   if(state?.data?.u120&&Date.now()-state.at<900000){
     const v=window.veWind120At?.(c[0],c[1]);
     if(v&&v.spd>.1)return {direction:(Math.atan2(-v.u,-v.v)*180/Math.PI+360)%360,speed:v.spd};
   }
   return null;
 }
 async function load(){
   timer=0;
   if(stopped||controller||map.isMoving()||window.wxMode!=="3d")return;
   const now=Date.now();
   if(now<nextRequest){timer=setTimeout(load,nextRequest-now);return;}
   const cells=new Map();
   for(const c of pending){
     const k=key(c),old=cache.get(k);
     if(sample(c)||old&&now-old.at<900000||now-(requested.get(k)||0)<90000)continue;
     cells.set(k,c);
     if(cells.size>=12)break;
   }
   if(!cells.size)return;
   for(const k of cells.keys())requested.set(k,now);
   const coords=[...cells.values()],keys=[...cells.keys()];
   const params=new URLSearchParams({latitude:coords.map(c=>c[1].toFixed(4)).join(","),longitude:coords.map(c=>c[0].toFixed(4)).join(","),
     hourly:"wind_speed_120m,wind_direction_120m",wind_speed_unit:"ms",timezone:"UTC",forecast_days:"4"});
   controller=new AbortController();const ctl=controller;
   nextRequest=now+30000;
   try{
     const response=await fetch("https://api.open-meteo.com/v1/forecast?"+params,{signal:ctl.signal});
     if(!response.ok){nextRequest=Date.now()+120000;return;}
     const data=await response.json(),rows=Array.isArray(data)?data:[data];
     if(rows.length!==keys.length)return;
     rows.forEach((v,i)=>{if(v?.hourly?.time&&v.hourly.wind_direction_120m&&v.hourly.wind_speed_120m)cache.set(keys[i],{at:Date.now(),hourly:v.hourly});});
     while(cache.size>240)cache.delete(cache.keys().next().value);
     while(requested.size>300)requested.delete(requested.keys().next().value);
     onUpdate();
   }catch(error){if(!ctl.signal.aborted)nextRequest=Date.now()+120000;}
   finally{controller=null;}
 }
 return {sample,request(coords){pending=coords;if(!timer&&!controller&&!stopped)timer=setTimeout(load,700);},
   resume(){stopped=false;},stop(){stopped=true;clearTimeout(timer);timer=0;controller?.abort();}};
}
// Keep the authored material in daylight, but suppress bluish baked
// vertex tints on the white composite at night. Red paint remains red.
function turbineSurfaceMaterial(three,mat,nightUniform){
 window.veSolarScene?.correctSurfaceMaterial(three,mat);
 const correct=mat.onBeforeCompile;
 mat.onBeforeCompile=function(shader){
   correct?.call(this,shader);
   shader.uniforms.veTurbineNight=nightUniform;
   shader.fragmentShader="uniform float veTurbineNight;\n"+shader.fragmentShader.replace("#include <color_fragment>",
     "#include <color_fragment>\nif(veTurbineNight>.5 && diffuseColor.b>diffuseColor.r*1.08){float l=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(l),.92);}");
 };
 mat.customProgramCacheKey=()=>"ve-authored-world-normals-neutral-night-v2";
}
function createTurbineModels(map,features,isVisible,geometry,three){
 const tipHeight=modelTipHeight(geometry);
 const goldenAngle=Math.PI*(3-Math.sqrt(5));
 const locations=features.map((feature,index)=>{
   const coordinates=feature.geometry.coordinates;
   const anchor=maplibregl.MercatorCoordinate.fromLngLat(coordinates);
   const groundScale=anchor.meterInMercatorCoordinateUnits();
   const rotorRpm=isGhost(feature)?0:feature.properties.k==="turbine"?EXISTING_ROTOR_RPM:PROJECT_ROTOR_RPM;
   return {feature,coordinates,anchor,groundScale,scale:groundScale*turbineModelScale(feature,tipHeight),
     rotorAngle:((index+1)*goldenAngle)%(2*Math.PI),rotorSpeed:rotorRpm*RADIANS_PER_RPM_MILLISECOND};
 });
 const origin=locations[0].anchor;
 const forecast=rotorForecast(map,()=>{dirty=true;map.triggerRepaint();});
 const yawMatrix=new three.Matrix4(),yawOffset=new three.Vector3();
 let windKey="",windRefreshAt=0;
 const originMatrix=new three.Matrix4().makeTranslation(origin.x,origin.y,0);
 const camera=new three.Camera(),projection=new three.Matrix4();
 const instance=new three.Matrix4(),size=new three.Vector3(),ray=new three.Raycaster();
 const rotorTilt=new three.Matrix4().makeRotationX(-three.MathUtils.degToRad(ROTOR_TILT_DEGREES));
 const rotorOffset=new three.Vector3(0,-ROTOR_FRONT_CLEARANCE,0).applyMatrix4(rotorTilt);
 const rotorCenter=geometry.hub.clone().add(rotorOffset);
 geometry.body.computeBoundingSphere();
 const modelBounds=geometry.body.boundingSphere.clone()
   .union(geometry.rotor.boundingSphere.clone().translate(rotorCenter));
 const frustum=new three.Frustum(),footprint=new three.Box3();
 const corner=new three.Vector3(),bounds=new three.Sphere();
 const displayed=[],solidDisplayed=[],ghostDisplayed=[];
 let renderer,scene,material,rotorMaterial,ghostMaterial,shadowMesh,meshes=[],ghostMeshes=[],dirty=true,rendered=false,
     shadowParts=[],castMaterial,lights,ambient,daylight,solarKey="",solarState=null;
 const shadowMatrix=new three.Matrix4(),localProjection=new three.Matrix4(),bodyMatrix=new three.Matrix4();
 const proxies=shadowGeometry(three,geometry),nightUniform={value:0};
 const updateSolar=()=>{
   const state=window.veSolarScene?.state(map);
   if(!state)return;
   const c=map.getCenter(),key=[state.minute,state.mode,Math.round(c.lng*10),Math.round(c.lat*10)].join("/");
   if(key===solarKey)return;
   solarKey=key;solarState=state;dirty=true;
   const {sun,night}=state;
   nightUniform.value=night?1:0;
   daylight.position.set(sun.east,sun.south,Math.max(0.01,sun.up));
   daylight.intensity=night?.30:1.75*Math.min(1,Math.max(0,sun.up)*4);
    daylight.color.set(night?0xe1e3e5:0xfff5e6);
    if(night)daylight.position.set(-1,1,1.8);
   ambient.intensity=night?.32:.95;
   ambient.color.set(night?0xc0c3c6:0xe4efff);
    ambient.groundColor.set(night?0x777777:0x939184);
   shadowMesh.visible=!night&&sun.up>0;
   castMaterial.opacity=.30*Math.min(1,Math.max(0,(sun.elevation-2)/6));
   for(const shadow of shadowParts)shadow.visible=!night&&sun.elevation>2;
   lights.visible=night;
 };
 function projectShadow(location,x,y,z){
   if(!solarState||solarState.night||solarState.sun.elevation<=2)return null;
   const {coordinates,groundScale,scale}=location;
   const sun=window.veSolarScene.sunPosition(new Date(solarState.minute*60000),coordinates[0],coordinates[1]);
   if(sun.elevation<=2)return null;
   const horizontal=Math.hypot(sun.east,sun.south);
   const range=Math.min(2500,tipHeight*scale/groundScale*horizontal/Math.max(.035,sun.up));
   let gx=0,gy=0;
   if(range>1&&horizontal>1e-6){
     // Fit the ground along the shadow's direction rather than flattening
     // it at sea level. The DEM remains the occluder for intervening hills.
     const dx=-sun.east/horizontal,dy=-sun.south/horizontal;
     const anchor=location.anchor;
     const target=new maplibregl.MercatorCoordinate(anchor.x+dx*range*groundScale,anchor.y+dy*range*groundScale,0).toLngLat();
     const e=map.queryTerrainElevation(target);
     if(Number.isFinite(e)){const slope=(e-z/groundScale)/range;gx=dx*slope;gy=dy*slope;}
   }
   const a=window.veSolarScene.shadowProjection(sun,gx,gy);
   if(!a)return null;
   return new three.Matrix4().set(a[0],a[1],a[2],0,a[3],a[4],a[5],0,a[6],a[7],a[8],0,0,0,0,1);
 }


 function refreshInstances(){
   frustum.setFromProjectionMatrix(camera.projectionMatrix);
   footprint.makeEmpty();
   for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1])
     footprint.expandByPoint(corner.set(x,y,z).applyMatrix4(camera.projectionMatrixInverse));
   displayed.length=0;solidDisplayed.length=0;ghostDisplayed.length=0;
   for(const location of locations){
     const {feature,coordinates,anchor,groundScale,scale,rotorAngle,rotorSpeed}=location;
     if(!isVisible(feature))continue;
     const x=anchor.x-origin.x,y=anchor.y-origin.y;
     bounds.radius=modelBounds.radius*scale;
     bounds.center.copy(modelBounds.center).multiplyScalar(scale);
     bounds.center.x+=x;
     bounds.center.y+=y;
     // Reject distant bases before sampling terrain, using the full 3D view.
     if(bounds.center.x+bounds.radius<footprint.min.x||bounds.center.x-bounds.radius>footprint.max.x||
        bounds.center.y+bounds.radius<footprint.min.y||bounds.center.y-bounds.radius>footprint.max.y)continue;
     const elevation=map.queryTerrainElevation(coordinates);
     const z=Number.isFinite(elevation)?elevation*groundScale:0;
     bounds.center.z+=z;
     if(!frustum.intersectsSphere(bounds))continue;
     const ghost=isGhost(feature);
     const wind=ghost?null:forecast.sample(coordinates);
     // Meteorological direction is FROM north clockwise. The authored rotor
     // faces local -Y (north), so +Z rotation turns it towards the wind.
     if(wind)location.yaw=wind.direction*Math.PI/180;
     const yaw=location.yaw||0;
     yawMatrix.makeRotationZ(yaw);
     instance.copy(yawMatrix).scale(size.setScalar(scale));
     instance.setPosition(x,y,z);
     const batch=ghost?ghostDisplayed:solidDisplayed,index=batch.length;
     (ghost?ghostMeshes:meshes)[0].setMatrixAt(index,instance);
     const groundZ=z+.32*groundScale;
     let shadow=null;
     if(!ghost){
       // Ghosts represent uncertain structures, so never cast shadows or emit obstruction lights.
       instance.makeScale(12*scale,12*scale,scale);
       instance.setPosition(x,y,z+0.16*groundScale);
       shadowMesh.setMatrixAt(index,instance);
       const shadowKey=solarKey+"/"+Math.round(z/groundScale);
       if(location.shadowKey!==shadowKey){location.shadowKey=shadowKey;location.shadow=projectShadow(location,x,y,z);}
       shadow=location.shadow;
       if(shadow){
         shadowMatrix.copy(shadow).multiply(yawMatrix).scale(size.setScalar(scale)).setPosition(x,y,groundZ);
       }else shadowMatrix.makeScale(0,0,0).setPosition(x,y,groundZ);
       shadowParts[0].setMatrixAt(index,shadowMatrix);
       yawOffset.copy(geometry.hub).applyMatrix4(yawMatrix);
       lights.geometry.attributes.position.setXYZ(index,x+yawOffset.x*scale,y+yawOffset.y*scale,z+(geometry.hub.z+2.6)*scale);
     }
     yawOffset.copy(rotorCenter).applyMatrix4(yawMatrix);
     const item={feature,coordinates,scale,rotorAngle,rotorSpeed,yaw,shadow,baseX:x,baseY:y,groundZ,
       rotorX:yawOffset.x*scale,rotorY:yawOffset.y*scale,rotorZ:yawOffset.z*scale,
       x:x+yawOffset.x*scale,y:y+yawOffset.y*scale,z:z+yawOffset.z*scale};
     batch.push(item);displayed.push(item);
   }
   for(const [batch,rows] of [[meshes,solidDisplayed],[ghostMeshes,ghostDisplayed]]){
     batch[0].count=rows.length;batch[1].count=rows.length;
     batch[0].instanceMatrix.needsUpdate=true;batch[0].computeBoundingSphere();
   }
   shadowMesh.count=solidDisplayed.length;
   shadowMesh.instanceMatrix.needsUpdate=true;
   shadowMesh.computeBoundingSphere();
   for(const mesh of shadowParts){mesh.count=solidDisplayed.length;mesh.instanceMatrix.needsUpdate=true;}
   lights.geometry.setDrawRange(0,solidDisplayed.length);lights.geometry.attributes.position.needsUpdate=true;
   if(!map.isMoving())forecast.request(solidDisplayed.map(d=>d.coordinates));
   dirty=false;
 }
 function turnRotors(now){
   const rotor=meshes[1];
   for(let index=0;index<solidDisplayed.length;index++){
     const {scale,rotorAngle,rotorSpeed,x,y,z,yaw}=solidDisplayed[index];
     const phase=(now*rotorSpeed)%(2*Math.PI);
     // Looking from the front, the up vector turns towards screen right.
     instance.makeRotationY(-rotorAngle-phase).premultiply(rotorTilt).premultiply(yawMatrix.makeRotationZ(yaw)).scale(size.setScalar(scale));
     instance.setPosition(x,y,z);
     rotor.setMatrixAt(index,instance);
     const d=solidDisplayed[index];
     if(!shadowParts[1].visible)continue;
     if(d.shadow){
       // Use the same instantaneous rotation and shaft tilt as the visible rotor.
       shadowMatrix.copy(instance).setPosition(d.rotorX,d.rotorY,d.rotorZ);
       shadowMatrix.premultiply(d.shadow);
       const e=shadowMatrix.elements;e[12]+=d.baseX;e[13]+=d.baseY;e[14]+=d.groundZ;
     }else shadowMatrix.makeScale(0,0,0).setPosition(d.baseX,d.baseY,d.groundZ);
     shadowParts[1].setMatrixAt(index,shadowMatrix);
   }
   // Only upload visible instances, not the entire nationwide allocation.
   const update=(mesh,count)=>{mesh.instanceMatrix.clearUpdateRanges();if(count)mesh.instanceMatrix.addUpdateRange(0,count*16);mesh.instanceMatrix.needsUpdate=true;};
   update(rotor,solidDisplayed.length);if(shadowParts[1].visible)update(shadowParts[1],solidDisplayed.length);
   if(lights.visible)lights.material.uniforms.pulse.value= .035+.965*Math.pow(.5+.5*Math.cos(now*2*Math.PI/2000),7);
 }
 function setGhostRotors(){
   for(let index=0;index<ghostDisplayed.length;index++){
     const {scale,rotorAngle,x,y,z,yaw}=ghostDisplayed[index];
     instance.makeRotationY(-rotorAngle).premultiply(rotorTilt).premultiply(yawMatrix.makeRotationZ(yaw)).scale(size.setScalar(scale));
     instance.setPosition(x,y,z);ghostMeshes[1].setMatrixAt(index,instance);
   }
   ghostMeshes[1].instanceMatrix.needsUpdate=true;ghostMeshes[1].computeBoundingSphere();
 }
 // MapLibre coalesces repaint requests on its native animation frame.
 // No independent 30 Hz timer: preserve continuous time-based rotor phase.
 function animateVisibleRotors(){
   if(window.wxMode==="3d"&&map.getZoom()>=DETAIL_ZOOM&&solidDisplayed.length)
     map.triggerRepaint();
 }
 function invalidate(){
   dirty=true;
 }
 function pick(point){
   if(!rendered||!displayed.length||window.wxMode!=="3d"||map.getZoom()<DETAIL_ZOOM)return;
   const canvas=map.getCanvas();
   const x=2*point.x/canvas.clientWidth-1,y=1-2*point.y/canvas.clientHeight;
   const inverse=camera.projectionMatrixInverse;
   const start=ray.ray.origin.set(x,y,-1).applyMatrix4(inverse);
   ray.ray.direction.set(x,y,0).applyMatrix4(inverse).sub(start).normalize();
   const hit=ray.intersectObjects([...meshes,...ghostMeshes],false)[0];
   return hit&&(ghostMeshes.includes(hit.object)?ghostDisplayed:solidDisplayed)[hit.instanceId]?.feature;
 }
 const layer={
   id:MODEL_LAYER,type:"custom",renderingMode:"3d",
   onAdd(map,gl){
     renderer=new three.WebGLRenderer({canvas:map.getCanvas(),context:gl});
     renderer.autoClear=false;
     scene=new three.Scene();
     // Daylight and muted ground bounce give the white composite a shaded,
     // satin finish instead of uniformly white, flat surfaces.
     ambient=new three.HemisphereLight(0xe4efff,0x939184,0.95);scene.add(ambient);
     daylight=new three.DirectionalLight(0xfff5e6,1.65);
     daylight.position.set(-1,1,2);
     scene.add(daylight);
     material=new three.MeshPhongMaterial({vertexColors:true,side:three.DoubleSide,
       specular:0x282828,shininess:24});
     turbineSurfaceMaterial(three,material,nightUniform);
     rotorMaterial=new three.MeshPhongMaterial({vertexColors:true,side:three.DoubleSide,specular:0x111111,shininess:12});
     turbineSurfaceMaterial(three,rotorMaterial,nightUniform);
     shadowMesh=makeContactShadow(three,locations.length);
     scene.add(shadowMesh);
     castMaterial=new three.MeshBasicMaterial({color:0x273125,opacity:.30,transparent:true,depthWrite:false,
       side:three.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
     shadowParts=proxies.map(part=>{
       const mesh=new three.InstancedMesh(part,castMaterial,locations.length);
       mesh.count=0;mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(three.DynamicDrawUsage);mesh.visible=false;
       scene.add(mesh);return mesh;
     });
     lights=obstructionLights(three,locations.length);lights.visible=false;scene.add(lights);
     solarKey="";forecast.resume();
     meshes=[geometry.body,geometry.rotor].map((part,i)=>new three.InstancedMesh(part,i?rotorMaterial:material,locations.length));
     ghostMaterial=new three.MeshBasicMaterial({color:0xb8d3d9,transparent:true,opacity:GHOST_OPACITY,
       side:three.FrontSide,depthWrite:false,depthTest:true,toneMapped:false});
     const ghostCount=Math.max(1,locations.filter(l=>isGhost(l.feature)).length);
     ghostMeshes=[geometry.body,geometry.rotor].map(part=>new three.InstancedMesh(part,ghostMaterial,ghostCount));
     for(const mesh of [...meshes,...ghostMeshes]){
       mesh.instanceMatrix.setUsage(three.DynamicDrawUsage);
       mesh.count=0;
       scene.add(mesh);
     }
     invalidate();
   },
   render(gl,input){
     rendered=false;
     const matrix=input?.defaultProjectionData?.mainMatrix||input;
     if(!matrix||matrix.length!==16)return;
     if(!renderer||window.wxMode!=="3d"||map.getZoom()<DETAIL_ZOOM)return;
     projection.fromArray(matrix).multiply(originMatrix);
     if(!camera.projectionMatrix.equals(projection)){
       camera.projectionMatrix.copy(projection);
       camera.projectionMatrixInverse.copy(projection).invert();
       invalidate();
     }
     updateSolar();
     const now=Date.now(),nextWindKey=[Math.floor(now/3600000),window.wxFcState?.hour||0,window.veWeather120Revision?.()||0,window.wxWindState?.at||0].join("/");
     if(nextWindKey!==windKey||now-windRefreshAt>15000){windKey=nextWindKey;windRefreshAt=now;dirty=true;}
     const updateBounds=dirty;
     if(updateBounds){refreshInstances();setGhostRotors();}
     if(!displayed.length)return;
     turnRotors(performance.now());
     if(updateBounds)meshes[1].computeBoundingSphere();
     renderer.resetState();
     renderer.render(scene,camera);
     rendered=true;
     animateVisibleRotors();
   },
   onRemove(){
     forecast.stop();
     for(const mesh of [...meshes,...ghostMeshes])mesh.dispose();
     material?.dispose();rotorMaterial?.dispose();ghostMaterial?.dispose();
     for(const m of shadowParts)m.dispose();
     
     castMaterial?.dispose();lights?.geometry.dispose();lights?.material.dispose();
     shadowParts=[];lights=null;
     if(shadowMesh){shadowMesh.material.map.dispose();shadowMesh.material.dispose();shadowMesh.geometry.dispose();shadowMesh.dispose();shadowMesh=null;}
     
     renderer?.dispose();
     meshes=[];ghostMeshes=[];
     renderer=scene=material=ghostMaterial=null;
     rendered=false;
   }
 };
 return {layer,invalidate,pick};
}

function init(){
 const m=window.map,panel=document.getElementById("panel");
 if(!m||!panel||document.getElementById("veWindProjectsPanel"))return;
 const makeSection=(id,title)=>{
   const section=document.createElement("section");section.id=id;section.className="psec ve-native-layer";
   const details=document.createElement("details");details.open=true;
   const header=document.createElement("summary");header.textContent=title;
   const list=document.createElement("div");
   const status=document.createElement("div");status.className="flnote";status.setAttribute("role","status");
   details.append(header,list,status);section.append(details);panel.append(section);
   return {section,list,status};
 };
 const existing=makeSection("veWindExistingPanel","Вятърни паркове в експлоатация (OSM)");
 const info=document.createElement("small");info.className="flnote";info.textContent="3D ориентация: прогноза Open-Meteo на 120 m; не е телеметрия от турбините. При липса на данни се запазва последната ориентация.";existing.section.append(info);
 const inactive=makeSection("veWindInactivePanel","Премахнати или неизградени ВГ");
 const projectsPanel=makeSection("veWindProjectsPanel","Проектни вятърни паркове");
 const createToggle=(parent,labelText,id)=>{
   const label=document.createElement("label");label.className="ve-native-label";
   const box=document.createElement("input");box.type="checkbox";box.id=id;box.checked=true;
   const labelNode=document.createElement("span");labelNode.textContent=labelText;
   label.append(box,labelNode);parent.append(label);
   return {box,label:labelNode};
 };
 const existingToggle=createToggle(existing.list,"Съществуващи ветрогенератори","veWindExistingToggle");
 const inactiveToggle=createToggle(inactive.list,"Премахнати или неизградени ВГ","veWindInactiveToggle");
 inactiveToggle.box.checked=false;
 const ghostNote=document.createElement("div");ghostNote.className="flnote";inactive.list.append(ghostNote);
 const missingNote=document.createElement("div");missingNote.className="flnote";inactive.list.append(missingNote);
 const projectToggle=createToggle(projectsPanel.list,"Всички проектни паркове","veWindProjectsToggle");
 projectToggle.box.disabled=true;
 existing.status.textContent="Зареждане на съществуващите турбини…";
 inactive.status.textContent="Зареждане на премахнатите или неизградените ВГ…";
 projectsPanel.status.textContent="Зареждане на проектите…";
 const note=document.createElement("div");note.className="flnote";
 note.textContent="Картографирани в OpenStreetMap; експлоатационният статус не е потвърден от официален регистър.";
 existing.list.append(note);
 const projects=new Map(),visible=new Set(),projectBoxes=new Map();
 let data=null,existingData=null,inactiveData=null,existingMeta={},popup=null,turbineStyle=null,styleFailed=false;
 let catalogsReady=false,models=null,loadingModels=false,modelFailed=false;

 function setVisibility(id,shown){
   const visibility=shown?"visible":"none";
   if(m.getLayer(id)&&m.getLayoutProperty(id,"visibility")!==visibility)
     m.setLayoutProperty(id,"visibility",visibility);
 }
 function refreshModels(){
   if(!models)return;
   models.invalidate();
   m.triggerRepaint();
 }

 const projectFilter=()=>["in",["get","project_id"],["literal",[...visible]]];
 function syncProjectVisibility(){
   const filter=projectFilter();
   for(const id of MARKER_LAYERS)if(m.getLayer(id))m.setFilter(id,filter);
   projectToggle.box.checked=projects.size>0&&visible.size===projects.size;
   projectToggle.box.indeterminate=visible.size>0&&visible.size<projects.size;
   refreshModels();
   popup?.remove();
 }
 function syncExistingVisibility(){
   setVisibility(EXISTING_LAYER,existingToggle.box.checked);
   setVisibility(EXISTING_STYLED,existingToggle.box.checked&&!m.getLayer(MODEL_LAYER));
   refreshModels();
   popup?.remove();
 }
 existingToggle.box.addEventListener("change",syncExistingVisibility);
 inactiveToggle.box.addEventListener("change",()=>{
   setVisibility(GHOST_LAYER,inactiveToggle.box.checked);
   setVisibility(GHOST_STYLED,inactiveToggle.box.checked&&!m.getLayer(MODEL_LAYER));
   setVisibility(DEMOLISHED_LAYER,inactiveToggle.box.checked);
   refreshModels();popup?.remove();
 });
 projectToggle.box.addEventListener("change",()=>{
   for(const [id,box] of projectBoxes){
     box.checked=projectToggle.box.checked;
     if(box.checked)visible.add(id);else visible.delete(id);
   }
   syncProjectVisibility();
 });
 function registerImage(){
   if(!m.hasImage(IMAGE))m.addImage(IMAGE,turbineStyle.pixels);
 }
 function addPair(source,overview,styled,geojson,paint,filter,shown,attribution,rd=PROJECT_RD){
   if(!geojson||!m.getStyle())return;
   if(!m.getSource(source))m.addSource(source,{type:"geojson",data:geojson,...(attribution?{attribution}:{})});
   const layout={visibility:shown?"visible":"none"};
   if(!m.getLayer(overview))m.addLayer({id:overview,type:"circle",source,layout,paint,...(filter?{filter}:{})});
   if(turbineStyle&&!m.getLayer(styled)){
     registerImage();
     m.addLayer({id:styled,type:"symbol",source,minzoom:DETAIL_ZOOM,
       ...(filter?{filter}:{}),layout:{...turbineLayout(turbineStyle,rd),...layout},
       ...(source===INACTIVE_SOURCE?{paint:{"icon-opacity":ghostExpression(.38,1)}}:{})});
     m.setLayerZoomRange(overview,0,DETAIL_ZOOM);
   }
 }
 function sync3D(){
   if(!catalogsReady||!m.getStyle())return;
   const mode3D=window.wxMode==="3d",three=window.THREE;
   const detailed=mode3D&&m.getZoom()>=DETAIL_ZOOM;
   if(detailed&&three&&!models&&!loadingModels&&!modelFailed){
     const features=[...(data?.features||[]),...(existingData?.features||[]),...(inactiveData?.features||[]).filter(isGhost)];
     if(!features.length)return;
     const isVisible=feature=>projects.has(feature.properties.project_id)?
       visible.has(feature.properties.project_id):isGhost(feature)?inactiveToggle.box.checked:existingToggle.box.checked;
     loadingModels=true;
     loadTurbineGeometry(three).then(geometry=>{
       models=createTurbineModels(m,features,isVisible,geometry,three);
       sync3D();
     }).catch(error=>{
       modelFailed=true;
       console.warn("Via Eolica 3D turbine geometry",error);
     }).finally(()=>{loadingModels=false;});
   }
   if(detailed&&models&&!modelFailed&&!m.getLayer(MODEL_LAYER)){
     try{m.addLayer(models.layer);}
     catch(error){
       if(m.getLayer(MODEL_LAYER))m.removeLayer(MODEL_LAYER);
       modelFailed=true;
       console.warn("Via Eolica 3D turbines",error);
     }
   }
   if(!mode3D&&m.getLayer(MODEL_LAYER))m.removeLayer(MODEL_LAYER);
   const hasModels=Boolean(m.getLayer(MODEL_LAYER));
   setVisibility(STYLED_LAYER,!hasModels);
   setVisibility(EXISTING_STYLED,existingToggle.box.checked&&!hasModels);
   setVisibility(GHOST_STYLED,inactiveToggle.box.checked&&!hasModels);
   if(!turbineStyle){
     for(const id of [LAYER,EXISTING_LAYER,GHOST_LAYER])
       if(m.getLayer(id))m.setLayerZoomRange(id,0,hasModels?DETAIL_ZOOM:24);
   }
 }
 function restore(){
   if(existingData)try{
     addPair(EXISTING_SOURCE,EXISTING_LAYER,EXISTING_STYLED,existingData,overviewPaint("#536273"),null,existingToggle.box.checked,EXISTING_ATTR,EXISTING_RD);
     existing.status.textContent=styleFailed?"Изображението на турбината не се зареди.":"";
   }catch(error){existing.status.textContent="Съществуващите турбини не се заредиха.";console.error("Via Eolica existing turbines",error);}
   if(inactiveData)try{
     const ghostPaint={...overviewPaint(ghostExpression("#9bbcc7","#536273")),
       "circle-opacity":ghostExpression(.32,.95),"circle-stroke-opacity":ghostExpression(.45,1)};
     addPair(INACTIVE_SOURCE,GHOST_LAYER,GHOST_STYLED,inactiveData,ghostPaint,["==",["get","audit_status"],GHOST_STATUS],inactiveToggle.box.checked,EXISTING_ATTR,EXISTING_RD);
     if(!m.getLayer(DEMOLISHED_LAYER))m.addLayer({id:DEMOLISHED_LAYER,type:"circle",source:INACTIVE_SOURCE,
       filter:["==",["get","audit_status"],"demolished"],layout:{visibility:inactiveToggle.box.checked?"visible":"none"},
       paint:{"circle-radius":["interpolate",["linear"],["zoom"],6,3,14,7,20,11],"circle-color":"#bf6544",
         "circle-opacity":.15,"circle-stroke-color":"#d26b43","circle-stroke-width":2,"circle-stroke-opacity":.95}});
     inactive.status.textContent=styleFailed?"Изображението на турбината не се зареди.":"";
   }catch(error){inactive.status.textContent="Премахнатите или неизградените ВГ не се заредиха.";console.error("Via Eolica inactive wind",error);}
   if(data)try{
     const colors=[...projects.values()].flatMap(project=>[project.id,project.color]);
     addPair(SOURCE,LAYER,STYLED_LAYER,data,overviewPaint(["match",["get","project_id"],...colors,"#536273"]),projectFilter(),true);
     projectsPanel.status.textContent=styleFailed?"Изображението на турбината не се зареди.":"";
   }catch(error){projectsPanel.status.textContent="Проектните турбини не се заредиха.";console.error("Via Eolica wind projects",error);}
   sync3D();
 }
 m.on("style.load",restore);
 m.once("load",restore);
 m.on("terrain",()=>{refreshModels();sync3D();});
 m.on("zoomend",sync3D);
 m.on("move",()=>models?.invalidate());
 m.on("sourcedata",event=>{if(event.sourceId==="dem")models?.invalidate();});
 window.vePickWindTurbine3D=point=>models?.pick(point);

 function showProject(project){
   const row=document.createElement("div");row.className="ve-native-label";
   row.style.alignItems="center";
   const box=document.createElement("input");box.type="checkbox";box.checked=visible.has(project.id);
   box.dataset.project=project.id;
   projectBoxes.set(project.id,box);
   box.setAttribute("aria-label","Покажи "+project.name);
   const dot=document.createElement("span");dot.setAttribute("aria-hidden","true");
   dot.style.cssText="width:10px;height:10px;flex:none;border-radius:50%;background:"+project.color;
   const focus=document.createElement("button");focus.type="button";focus.className="pbtn";
   focus.textContent=project.name+" · "+project.count;
   focus.title="Приближи до "+project.name;
   box.addEventListener("change",()=>{
     if(box.checked)visible.add(project.id);else visible.delete(project.id);
     syncProjectVisibility();
   });
   focus.addEventListener("click",()=>{
     box.checked=true;visible.add(project.id);syncProjectVisibility();
     window.closePanel?.();
     m.fitBounds(project.bounds,{padding:48,maxZoom:14});
   });
   row.append(box,dot,focus);projectsPanel.list.append(row);
 }
 function detail(box,text){
   const line=document.createElement("div");line.textContent=text;box.append(line);
 }
 function reference(box,label,url){
   const line=document.createElement("div"),link=document.createElement("a");
   link.href=url;link.target="_blank";link.rel="noopener noreferrer";link.textContent=label;
   line.append(link);box.append(line);
 }
 function showTurbine(event){
   if(window.wxRulerOn)return;
   const modelHit=window.vePickWindTurbine3D(event.point);
   const layers=[...MARKER_LAYERS,...EXISTING_LAYERS,...INACTIVE_LAYERS].filter(id=>m.getLayer(id)&&m.getLayoutProperty(id,"visibility")!=="none");
   const hits=modelHit||!layers.length?[]:m.queryRenderedFeatures(event.point,{layers});
   const point=modelHit||hits.find(f=>MARKER_LAYERS.includes(f.layer.id))||hits[0];
   if(!point)return;
   if(modelHit)event.veWindTurbine=true;
   const p=point.properties,box=document.createElement("div"),heading=document.createElement("strong");
   const project=projects.get(p.project_id);
   box.className="ve-wind-turbine-popup";
   if(project){
     heading.textContent=project.name;box.append(heading);
     detail(box,"Проектна турбина"+(p.turbine_id?" "+p.turbine_id:"")+(p.local_id?" · "+p.local_id:""));
     if(p.settlement)detail(box,p.settlement);
     if(p.parcel_id)detail(box,"ПИ "+p.parcel_id);
     detail(box,project.procedure);
     // Independent official publications remain accessible even when
     // the central EIA register cannot respond. Keep the original deep link.
     if(project.decision)reference(box,"Решение на компетентния орган",project.decision);
     if(project.announcement)reference(box,"Официално съобщение на РИОСВ",project.announcement);
     if(project.registry)reference(box,"Преписка в регистъра на МОСВ",project.registry);
     if(project.notice)reference(box,"Координатна таблица в уведомлението (регистър)",project.notice);
     if(project.decision||project.announcement)detail(box,"При недостъпен регистър ползвайте официалния документ по-горе.");
   }else{
     heading.textContent=p.audit_status==="demolished"?"Демонтиран ветрогенератор":p.farm_name||p.name||"Ветрогенератор (OSM)";box.append(heading);
     if(p.name&&p.name!==heading.textContent)detail(box,p.name);
     if(p.audit_status!=="demolished"&&p.farm_model)detail(box,"Тип за парка (по източника): "+p.farm_model);
     if(p.audit_status!=="demolished"&&Number(p.height_m)>0)detail(box,(p.height_typical?"Височина до върха на перката (ориентировъчна): ~":"Височина до върха на перката (по източника): ")+p.height_m+" м");
     else if(p.audit_status!=="demolished")detail(box,"Няма височина по източника; 3D моделът използва типична височина 125 м.");
     if(p.audit_status===GHOST_STATUS)detail(box,p.classification_source?"Ghost позиция по допълнително уточнение; моделът е условен.":"Ортофото/Esri: площадка, фундамент или компоненти; завършен ротор не е потвърден. Моделът е условен.");
     else if(p.audit_status==="demolished")detail(box,"Историческа позиция: демонтиран по уточнение от потребителя; не е действащ модел.");
     else if(p.audit_status==="confirmed_both")detail(box,"Изградена турбина: разпозната по Esri и ортофото 2024.");
     else if(p.audit_status==="confirmed_ortho")detail(box,"Изградена турбина: разпозната по ортофото 2024.");
     else if(p.audit_status==="confirmed_esri")detail(box,"Изградена турбина: разпозната по Esri.");
     if(p.esri_date_metadata)detail(box,"Дата Esri: "+p.esri_date_metadata.split("; ").map(dateLabel).join("; "));
     if(p.audit_date)detail(box,"Визуална проверка: "+dateLabel(p.audit_date));
     if(p.audit_note_bg)detail(box,p.audit_note_bg);
     if(p.classification_note_bg)detail(box,p.classification_note_bg);
     if(p.classification_date)detail(box,"Допълнително уточнение: "+dateLabel(p.classification_date));
     if(p.audit_status!=="demolished")detail(box,"Експлоатационният статус не е официално потвърден.");
     if(existingMeta.source_date)detail(box,"Данни от "+dateLabel(existingMeta.source_date));
     reference(box,"OpenStreetMap · източник и лиценз","https://www.openstreetmap.org/copyright");
   }
   popup?.remove();
   popup=new maplibregl.Popup({maxWidth:"300px"}).setLngLat(point.geometry.coordinates).setDOMContent(box).addTo(m);
 }
 m.on("click",showTurbine);
 for(const id of [...MARKER_LAYERS,...EXISTING_LAYERS,...INACTIVE_LAYERS]){
   m.on("mouseenter",id,()=>{if(!window.wxRulerOn)m.getCanvas().style.cursor="pointer";});
   m.on("mouseleave",id,()=>{if(!window.wxRulerOn)m.getCanvas().style.cursor="";});
 }
 function dateLabel(date){
   return /^\d{4}-\d{2}-\d{2}$/.test(date)?date.split("-").reverse().join(".")+" г.":date;
 }
 function prepareFeatures(features){
   for(const feature of features){
     const location=maplibregl.MercatorCoordinate.fromLngLat(feature.geometry.coordinates);
     feature.properties.mercator_units_per_metre=location.meterInMercatorCoordinateUnits();
   }
   return {type:"FeatureCollection",features};
 }
 function loadJson(url){
   return fetch(url).then(response=>{if(!response.ok)throw Error("HTTP "+response.status);return response.json();});
 }
 loadTurbineStyle().then(style=>{turbineStyle=style;restore();}).catch(error=>{
   styleFailed=true;restore();console.error("Via Eolica turbine marker",error);
 });
 const existingRequest=loadJson(EXISTING_DATA).then(catalog=>{
   if(catalog.type!=="FeatureCollection"||!catalog.features?.length)throw Error("Невалидни данни за съществуващите ветрогенератори.");
   if(catalog.features.some(f=>isGhost(f)||f.properties.audit_status==="demolished"))throw Error("Несъвместима класификация на съществуващите ВГ.");
   existingMeta=catalog.metadata||{};
   existingData=prepareFeatures(catalog.features);
   existingToggle.label.textContent="Съществуващи ветрогенератори · "+catalog.features.length;
   if(existingMeta.source_date)note.textContent+=" Данни от "+dateLabel(existingMeta.source_date)+".";
   restore();
 }).catch(error=>{existing.status.textContent="Данните за съществуващите турбини не се заредиха.";console.error("Via Eolica existing turbines",error);});
 const inactiveRequest=loadJson(INACTIVE_DATA).then(catalog=>{
   if(catalog.type!=="FeatureCollection"||!Array.isArray(catalog.features)||catalog.features.some(f=>!isGhost(f)&&f.properties.audit_status!=="demolished"))throw Error("Невалидни данни за премахнатите или неизградените ВГ.");
   inactiveData=prepareFeatures(catalog.features);
   const ghosts=catalog.features.filter(isGhost).length;
   inactiveToggle.label.textContent="Премахнати или неизградени ВГ · "+catalog.features.length;
   ghostNote.textContent=`${ghosts} Ghost – площадки/фундаменти или компоненти; полупрозрачни условни модели.`;
   missingNote.textContent=`${catalog.features.length-ghosts} демонтирани – исторически маркери без 3D модел.`;
   restore();
 }).catch(error=>{inactive.status.textContent="Данните за премахнатите или неизградените ВГ не се заредиха.";console.error("Via Eolica inactive wind",error);});
 const projectRequest=loadJson(DATA).then(catalog=>{
   if(catalog.type!=="FeatureCollection"||!catalog.projects?.length||!catalog.features?.length)
     throw Error("Невалидни данни за вятърните паркове.");
   for(const project of catalog.projects){
     projects.set(project.id,{...project,bounds:new maplibregl.LngLatBounds(),count:0});
     if(projectToggle.box.checked)visible.add(project.id);
   }
   for(const feature of catalog.features){
     const project=projects.get(feature.properties.project_id);
     project.bounds.extend(feature.geometry.coordinates);
     project.count++;
   }
   for(const project of projects.values())showProject(project);
   data=prepareFeatures(catalog.features);
   projectToggle.box.disabled=false;
   syncProjectVisibility();restore();
 }).catch(error=>{projectsPanel.status.textContent="Данните за вятърните паркове не се заредиха.";console.error("Via Eolica wind projects",error);});
 Promise.all([existingRequest,projectRequest,inactiveRequest]).then(()=>{catalogsReady=true;sync3D();});
}
// Original supplied WebP, embedded so the marker loads with this script.
const TURBINE_WEBP=[
 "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",
].join("");

// Assembled from Base_04(1).dae and Blade_04(1).dae in their authored units.
// Gzip layout: XYZ hub position, then a tower mesh and a hub-centred rotor mesh.
// Each mesh has uint16 vertex and face counts, 12 bytes per colored vertex and uint16 indices.
// Positions use signed 5 mm units. Normals are signed bytes and colors are sRGB bytes.
const TURBINE_MODEL=[
 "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",
 "bZi0vjdpfW/SqlvSqnPSupakdY1J69qTVpskrbZKWu2ZtNozabV50uqLpNVHSavvklafJq0YSFr9nrTiIWmNl6Q1jpJWXCWt2EtaMZm0YjVpxXDSiu2kFf9J",
 "K/6T1hhJWmMnaY2ppDXWktYYTFpjM2mN2aQ1rpPWuE5aYz9pzQnav0efPauvz56F84x15iohXF1Pm5Pihs7DzGeNaoneOq5s3ism6DzMfE6piHhNx6TN34nh",
 "Og8zn3HKov+vBse2zVH6f7dwHmY+R3RaDNTxb3MpMULnYeazRjtFTx3/Nj8opug8zHweabl4So8Fm9uKpToPM4+LKaKuPrOkWPp7ih3/x9WZgEdRZHG8Jxfk",
 "hATIDYQr3Ge45BAEATkVUXAVXWQFBFFADoFAZhPCDYqIIKCgiHjgtYKIIKgrCMiN3CABAoQzmWRyJ12zr97r+U+733yZ+fHnTU919av3qququ6ELS3uZbyRh",
 "XZOXtZ5qXIUuLO1IjoWsd/Ky1uXYiS4sbUpylqyJ8rLWJceJLixtTXKZrJvystYlV4ouLG1Qcpmsp/Ky1iX3iS4sbVB8Q9Zc2Vl8SWyExW/FN2Rdlp3Fl8RG",
 "WHxbfEPWntlZfElshKWNiG/IujU7iy+JjbC0L/ENWfNmZ/ElsRGWNiu+Ievl7Cy+JDbC0vbFN2TdnZe1Lr4kurDEEPENWbPnZa2LL4kuXOjpaYuNvrWmen+P",
 "IJb2RCytZ/jWoJ4n/RziUk/EpWMe39rODqTnILb71qbqPlKRx7cG1bStC/U3fGtcQxFLfWs+D5Meh9jrW7/6J+mNEKt7IlZneXzrQhNIb2tby+rNcWGGb41r",
 "paenLT/2tPU9etryck/kZWubTttvOW1lcNrK5rSV2WnbF6dtH522fXfa6sRpqyunrQ6dtrp12urcaTsWTtsxctqOndN2TJ22Y+20+YDVp/Kt57T8xNafGWl8",
 "hn5CL2MV6kFY9l1shDcbz8BmrzER2/HqvaBLPyTZWIg6t/NFYxZshKU/U4XbuBw7O5dxGxebMus5UjrO3zbm4fjaOdaYCxth6RscNpbjuNu5gzEVNsLSZ/jG",
 "2AB/sPNQYzRshKUvsdbYAT/xstbHGQOgC0sfY7FxBv7jZa2/YTSHLiz9kHSjFH7lZa07jarQhaV/kmkkwN+8rPU5xk3owtJvWWF0gx96WeuTjX3QhaU/I8dd",
 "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",
].join("");

if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);
else init();
})();
