/* Via Eolica – terrain-only cumulative park visibility. GPL-3.0-or-later. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.VeViewshedCore=api;
})(typeof self!=='undefined'?self:globalThis,function(){
  'use strict';
  const R=6371008.8,WORLD=2*Math.PI*6378137,TAU=2*Math.PI;
  // Uniform user-selected project visualization/analysis scenario; not permit data.
  const PROJECT_MODEL=Object.freeze({name:'Vestas V172-7.2 MW',powerMW:7.2,hub:166,rotor:172,tip:252,source:'https://www.vestas.com/en/energy-solutions/onshore-wind-turbines/enventus-platform/V172-7-2-MW'});
  const DIMENSIONS={stnikola:[105,90],kaliakra:[69,61.4],suvorovo:[80,90],kardam:[79,88],nordtank130:[27,21.5]};
  // Historical licensing parameters, not a confirmed post-replacement turbine specification.
  // Source: DКЕВ decisions R-125/2010 (Vetrokom) and R-149/2011 (Kontakt Konsul).
  // Tower height (85 m) is used as an approximation of hub height.
  const VETROKOM_MODEL=Object.freeze({
    name:'Fuhrländer FL 2500-90',powerMW:2.5,hub:85,rotor:90,tip:130,
    sources:Object.freeze(['https://www.dker.bg/files/DOWNLOAD/res_r_125_10.pdf#page=3','https://www.dker.bg/files/DOWNLOAD/res_r-149_11.pdf#page=2']),
    ownerSource:'https://www.renalfaipp.com/'
  });
  // The 29 mapped positions from the pinned OSM snapshot (2026-12-11), each confirmed
  // present in Via Eolica's imagery audit. Renalfa reports 29 turbines in the combined
  // park. Match both source ID and exact audited coordinates, never a broad spatial box.
  const VETROKOM_MEMBERS=new Map([
    ['osm-6_3-2508',[25.4146,42.73457]],
    ['osm-6_3-2517',[25.41667,42.73098]],
    ['osm-6_3-2523',[25.41788,42.7333]],
    ['osm-6_3-2535',[25.42309,42.72517]],
    ['osm-6_3-2538',[25.4234,42.734]],
    ['osm-6_3-2539',[25.42344,42.71796]],
    ['osm-6_3-2551',[25.42494,42.73177]],
    ['osm-6_3-2553',[25.42556,42.72937]],
    ['osm-6_3-2555',[25.42644,42.71914]],
    ['osm-6_3-2556',[25.42655,42.72695]],
    ['osm-6_3-2562',[25.42793,42.72386]],
    ['osm-6_3-2569',[25.42874,42.7437]],
    ['osm-6_3-2573',[25.42965,42.72058]],
    ['osm-6_3-2587',[25.43302,42.71629]],
    ['osm-6_3-2595',[25.43452,42.75655]],
    ['osm-6_3-2596',[25.43491,42.75274]],
    ['osm-6_3-2597',[25.43496,42.76049]],
    ['osm-6_3-2599',[25.43507,42.74888]],
    ['osm-6_3-2602',[25.43557,42.71413]],
    ['osm-6_3-2609',[25.43649,42.74501]],
    ['osm-6_3-2614',[25.43803,42.74722]],
    ['osm-6_3-2622',[25.44013,42.74369]],
    ['osm-6_3-2625',[25.44066,42.76142]],
    ['osm-6_3-2626',[25.44068,42.74104]],
    ['osm-6_3-2627',[25.44158,42.71213]],
    ['osm-6_3-2633',[25.44309,42.7385]],
    ['osm-6_3-2635',[25.44352,42.74413]],
    ['osm-6_3-2636',[25.4443,42.7356]],
    ['osm-6_3-2649',[25.44915,42.74391]]
  ]);
  function isVetrokom(f){
    const c=f.geometry?.coordinates,known=VETROKOM_MEMBERS.get(String(f.id));
    return f.properties?.project_id==null&&known&&c&&c[0]===known[0]&&c[1]===known[1];
  }
  const NORDTANK=new Set(['osm-10_3-1359','osm-10_3-1362']);
  function project(lon,lat){
    const a=lat*Math.PI/180;
    return [(lon+180)/360*WORLD,(.5-Math.log(Math.tan(Math.PI/4+a/2))/TAU)*WORLD];
  }
  function unproject(x,y){return [x/WORLD*360-180,Math.atan(Math.sinh(Math.PI*(1-2*y/WORLD)))*180/Math.PI];}
  function tip(feature){
    const p=feature.properties||{};
    if(p.project_id!=null)return {height:PROJECT_MODEL.tip,hub:PROJECT_MODEL.hub,rotor:PROJECT_MODEL.rotor,quality:'project-scenario'};
    if(isVetrokom(feature))return {height:VETROKOM_MODEL.tip,hub:VETROKOM_MODEL.hub,rotor:VETROKOM_MODEL.rotor,quality:'historical-park-model'};
    const known=DIMENSIONS[NORDTANK.has(String(feature.id))?'nordtank130':p.model_profile||p.farm_code];
    if(known)return {height:known[0]+known[1]/2,hub:known[0],rotor:known[1],quality:'park-model'};
    const h=Number(p.height_m);
    return Number.isFinite(h)&&h>0?{height:h,hub:null,rotor:null,quality:p.height_typical?'typical':'catalog'}:{height:null,hub:null,rotor:null,quality:'missing'};
  }
  function parks(existing,projects){
    const groups=new Map(),names=new Map((projects?.projects||[]).map(p=>[String(p.id),p.name]));
    function push(f,kind){
      const p=f.properties||{},c=f.geometry?.coordinates;
      if(f.geometry?.type!=='Point'||!c||!Number.isFinite(c[0])||!Number.isFinite(c[1])||Math.abs(c[1])>85||Math.abs(c[0])>180)return;
      if(kind==='existing'&&['demolished','pad_components'].includes(p.audit_status))return;
      const vetrokom=kind==='existing'&&isVetrokom(f);
      const id=kind==='existing'?(vetrokom?'vetrokom':p.farm_code||p.farm_name):p.project_id;
      if(!id)return;
      const key=kind+':'+id;
      if(!groups.has(key))groups.set(key,{id:key,kind,name:kind==='existing'?(vetrokom?'Ветроком (с Контакт Консулт)':p.farm_name||String(id)):(names.get(String(id))||String(id)),...(vetrokom?{referenceModel:VETROKOM_MODEL}:{}),turbines:[],seen:new Set()});
      const g=groups.get(key),coordinate=c[0]+','+c[1];
      if(g.seen.has(coordinate))return;
      g.seen.add(coordinate);g.turbines.push({lon:c[0],lat:c[1],...tip(f)});
    }
    for(const f of existing?.features||[])push(f,'existing');
    for(const f of projects?.features||[])push(f,'project');
    return [...groups.values()].map(({seen,...g})=>g).sort((a,b)=>a.kind.localeCompare(b.kind)||a.name.localeCompare(b.name,'bg'));
  }
  function terrainHeight(r,g,b){return r*256+g+b/256-32768;}
  function createGrid(turbines,radius,requestedCell){
    if(!turbines.length||!Number.isFinite(radius)||radius<=0||!Number.isFinite(requestedCell)||requestedCell<=0)throw Error('Invalid analysis geometry');
    const lat=turbines.reduce((s,t)=>s+t.lat,0)/turbines.length,scale=Math.cos(lat*Math.PI/180);
    const points=turbines.map(t=>{const [x,y]=project(t.lon,t.lat);return {...t,x,y};});
    const pad=radius/scale;
    const minX=Math.min(...points.map(t=>t.x))-pad,minY=Math.min(...points.map(t=>t.y))-pad;
    const maxX=Math.max(...points.map(t=>t.x))+pad,maxY=Math.max(...points.map(t=>t.y))+pad;
    // One square output cell in projected coordinates; bounded raster on phones.
    const cell=Math.max(requestedCell,Math.ceil(Math.max(maxX-minX,maxY-minY)*scale/600));
    const pixel=cell/scale,width=Math.ceil((maxX-minX)/pixel),height=Math.ceil((maxY-minY)/pixel);
    return {points,scale,minX,minY,maxX:minX+width*pixel,maxY:minY+height*pixel,cell,pixel,width,height};
  }
  function rayCount(radius,cell){return Math.max(360,Math.min(4096,Math.ceil(TAU*radius/cell)));}
  function curvature(d){return d*d/(2*R);}
  // Elevate only intermediate obstacles by CHM; source and observer remain above bare ground.
  function analyze({grid,radius,eyeHeight,step,sample,canopySample=null,progress=()=>{}}){
    const {points,width,height,pixel,scale,minX,minY,cell}=grid;
    if(!Number.isFinite(eyeHeight)||eyeHeight<0||!Number.isFinite(step)||step<=0)throw Error('Invalid visibility settings');
    const total=width*height,rays=rayCount(radius,cell),steps=Math.ceil(radius/step),stride=steps+1;
    if(points.length*rays*steps>250000000)throw Error('WORK_LIMIT');
    const visible=new Uint16Array(total),covered=new Uint16Array(total),unknown=new Uint16Array(total),ground=new Float32Array(total);
    const observerCanopy=canopySample?new Float32Array(total):null;
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const gx=minX+(x+.5)*pixel,gy=minY+(y+.5)*pixel,i=y*width+x;
      ground[i]=sample(gx,gy);
      if(observerCanopy)observerCanopy[i]=canopySample(gx,gy);
    }
    const horizon=new Float32Array(rays*stride);
    const parkVisible=new Uint16Array(total),parkCovered=new Uint16Array(total),parkUnknown=new Uint16Array(total),parkState=new Uint8Array(total);
    let completed=0,group=null;
    function finishPark(){
      for(let i=0;i<total;i++){const state=parkState[i];if(state&4){parkCovered[i]++;if(state&1)parkVisible[i]++;else if(state&2)parkUnknown[i]++;}}
      parkState.fill(0);
    }
    const ordered=points.slice().sort((a,b)=>(a.parkIndex??0)-(b.parkIndex??0));
    for(const t of ordered){
      const nextGroup=t.parkIndex??0;if(group!==nextGroup){if(group!==null)finishPark();group=nextGroup;}
      const source=sample(t.x,t.y)+t.height;
      if(Number.isFinite(source)){
        for(let a=0;a<rays;a++){
          let peak=-Infinity,missing=false;
          const rad=a*TAU/rays,dx=Math.cos(rad)*step/scale,dy=Math.sin(rad)*step/scale,base=a*stride;
          horizon[base]=-Infinity;
          for(let k=1;k<=steps;k++){
            const d=k*step,x=t.x+dx*k,y=t.y+dy*k,z=sample(x,y)+(canopySample?canopySample(x,y):0);
            if(!Number.isFinite(z))missing=true;
            if(!missing)peak=Math.max(peak,(z-source-curvature(d))/d);
            horizon[base+k]=missing?NaN:peak;
          }
        }
      }
      const rp=radius/scale,left=Math.max(0,Math.floor((t.x-rp-minX)/pixel)),right=Math.min(width-1,Math.floor((t.x+rp-minX)/pixel));
      const top=Math.max(0,Math.floor((t.y-rp-minY)/pixel)),bottom=Math.min(height-1,Math.floor((t.y+rp-minY)/pixel));
      for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
        const dx=(minX+(x+.5)*pixel-t.x)*scale,dy=(minY+(y+.5)*pixel-t.y)*scale,d=Math.hypot(dx,dy);
        if(d>radius)continue;
        const i=y*width+x;
        covered[i]++;parkState[i]|=4;
        if(!Number.isFinite(source)||!Number.isFinite(ground[i])||(observerCanopy&&!Number.isFinite(observerCanopy[i]))){unknown[i]++;parkState[i]|=2;continue;}
        // Opaque-canopy scenario: a ground-level observer beneath local canopy is screened.
        if(observerCanopy&&observerCanopy[i]>eyeHeight)continue;
        if(d<1e-5){visible[i]++;parkState[i]|=1;continue;}
        const a=(Math.round(Math.atan2(dy,dx)/TAU*rays)+rays)%rays;
        const k=Math.max(0,Math.min(steps,Math.ceil(d/step)-1));
        const h=horizon[a*stride+k];
        if(Number.isNaN(h)){unknown[i]++;parkState[i]|=2;continue;}
        const slope=(ground[i]+eyeHeight-source-curvature(d))/d;
        if(slope>=h-1e-8){visible[i]++;parkState[i]|=1;}
      }
      progress(++completed,points.length);
    }
    if(group!==null)finishPark();
    return {visible,covered,unknown,parkVisible,parkCovered,parkUnknown,rays,step};
  }
  // Reversed ColorBrewer Spectral (QGIS), low blue/green through yellow to high red.
  // Cynthia Brewer, Mark Harrower and The Pennsylvania State University: https://colorbrewer2.org/
  const SPECTRAL={
    1:[[215,25,28]],
    2:[[215,25,28],[43,131,186]],
    3:[[215,25,28],[255,255,191],[43,131,186]],
    4:[[215,25,28],[253,174,97],[171,221,164],[43,131,186]],
    5:[[215,25,28],[253,174,97],[255,255,191],[171,221,164],[43,131,186]]
  };
  const UNKNOWN=[139,110,175];
  function bins(n){
    const b=[{min:0,max:0,color:[0,0,0],alpha:0}],classes=Math.min(5,n);let last=0;
    for(let q=1;q<=classes;q++){
      const end=Math.ceil(q*n/classes);
      b.push({min:last+1,max:end,color:SPECTRAL[classes][classes-q],alpha:255});last=end;
    }
    return b;
  }
  function colorize(result,n){
    const b=bins(n),rgba=new Uint8ClampedArray(result.visible.length*4);
    let cells=0,visibleCells=0,unknownCells=0,knownZero=0,maxVisible=0;
    for(let i=0;i<result.visible.length;i++){
      if(!result.covered[i])continue;
      cells++;
      const count=result.visible[i],partial=result.unknown[i];
      let c;
      if(partial){unknownCells++;c=UNKNOWN;}
      else{
        if(!count){knownZero++;continue;} // Known zero is fully transparent; unknown remains distinct.
        visibleCells++;maxVisible=Math.max(maxVisible,count);
        c=b.find(v=>count<=v.max).color;
      }
      const o=i*4;rgba[o]=c[0];rgba[o+1]=c[1];rgba[o+2]=c[2];rgba[o+3]=255;
    }
    return {rgba,stats:{cells,visibleCells,unknownCells,knownZero,maxVisible},bins:b};
  }
  return {R,WORLD,PROJECT_MODEL,VETROKOM_MODEL,project,unproject,tip,parks,terrainHeight,createGrid,rayCount,curvature,analyze,bins,colorize,UNKNOWN};
});
