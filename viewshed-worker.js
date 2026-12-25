/* Via Eolica – load elevation tiles and calculate park visibility off the UI thread. GPL-3.0-or-later. */
'use strict';
importScripts('viewshed-core.js?v=4');
const C=VeViewshedCore;
function plan(grid,maxZoom){
  for(let z=Math.min(13,maxZoom);z>=10;z--){
    const n=2**z,unit=C.WORLD/n;
    const x0=Math.floor((grid.minX-2*unit/256)/unit),x1=Math.floor((grid.maxX+2*unit/256)/unit);
    const y0=Math.floor((grid.minY-2*unit/256)/unit),y1=Math.floor((grid.maxY+2*unit/256)/unit);
    const count=(x1-x0+1)*(y1-y0+1);
    if(count<=180&&x0>=0&&y0>=0&&x1<n&&y1<n)return {z,x0,x1,y0,y1,count,unit};
  }
  throw Error('DEM_EXTENT_LIMIT');
}
async function readTile(url){
  const ctl=new AbortController(),timeout=setTimeout(()=>ctl.abort(),20000);
  try{
    const res=await fetch(url,{signal:ctl.signal});
    if(!res.ok)throw Error('HTTP '+res.status);
    const image=await createImageBitmap(await res.blob(),{colorSpaceConversion:'none'});
    try{
      if(image.width!==256||image.height!==256)throw Error('Unexpected DEM tile dimensions');
      const canvas=new OffscreenCanvas(256,256),ctx=canvas.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(image,0,0);
      return ctx.getImageData(0,0,256,256).data;
    }finally{image.close();}
  }finally{clearTimeout(timeout);}
}
async function mosaic(grid,template,maxZoom){
  const p=plan(grid,maxZoom),w=(p.x1-p.x0+1)*256,h=(p.y1-p.y0+1)*256;
  const dem=new Float32Array(w*h);dem.fill(NaN);
  const queue=[];
  for(let y=p.y0;y<=p.y1;y++)for(let x=p.x0;x<=p.x1;x++)queue.push([x,y]);
  let next=0,done=0,failed=0;
  async function load(){
    while(next<queue.length){
      const [x,y]=queue[next++];
      const url=template.replace('{z}',p.z).replace('{x}',x).replace('{y}',y);
      try{
        const rgba=await readTile(url),ox=(x-p.x0)*256,oy=(y-p.y0)*256;
        for(let j=0;j<256;j++)for(let i=0;i<256;i++){
          const k=(j*256+i)*4;
          if(rgba[k+3])dem[(oy+j)*w+ox+i]=C.terrainHeight(rgba[k],rgba[k+1],rgba[k+2]);
        }
      }catch(error){failed++;console.warn('Visibility DEM tile',p.z,x,y,error.message);}
      postMessage({type:'dem',done:++done,total:p.count,failed,zoom:p.z});
    }
  }
  postMessage({type:'dem',done:0,total:p.count,failed,zoom:p.z});
  await Promise.all(Array.from({length:Math.min(6,queue.length)},load));
  if(failed===p.count)throw Error('DEM_UNAVAILABLE');
  const factor=256/p.unit;
  function sample(x,y){
    const fx=x*factor-p.x0*256-.5,fy=y*factor-p.y0*256-.5,ix=Math.floor(fx),iy=Math.floor(fy);
    if(ix<0||iy<0||ix+1>=w||iy+1>=h)return NaN;
    const o=iy*w+ix,a=dem[o],b=dem[o+1],c=dem[o+w],d=dem[o+w+1],tx=fx-ix,ty=fy-iy;
    return (a+(b-a)*tx)*(1-ty)+(c+(d-c)*tx)*ty;
  }
  return {sample,plan:p,zoom:p.z,failed,step:p.unit/256*grid.scale};
}
self.onmessage=async e=>{
  const {turbines,radius,eyeHeight,cell,template,maxZoom,includeCanopy}=e.data;
  try{
    if(typeof OffscreenCanvas==='undefined'||typeof createImageBitmap!=='function')throw Error('UNSUPPORTED_BROWSER');
    if(!Array.isArray(turbines)||!turbines.length||turbines.length>1000||turbines.some(t=>!Number.isFinite(t.height)||t.height<=0))throw Error('INVALID_HEIGHTS');
    if(![5000,10000,15000,20000,30000,40000].includes(radius)||![50,100,200,400].includes(cell)||!Number.isFinite(eyeHeight)||eyeHeight<0||eyeHeight>20)throw Error('INVALID_SETTINGS');
    if(!/^https:\/\//.test(template)||!['{z}','{x}','{y}'].every(k=>template.includes(k)))throw Error('INVALID_DEM');
    const grid=C.createGrid(turbines,radius,cell);
    const dem=await mosaic(grid,template,maxZoom);
    let chm=null;
    if(includeCanopy){
      try{importScripts('vendor/geotiff-2.1.3.js','viewshed-chm.js?v=1');}catch(e){throw Error('CHM_UNAVAILABLE');}
      if(!self.GeoTIFF||!self.VeViewshedCHM)throw Error('CHM_UNAVAILABLE');
      chm=await VeViewshedCHM.load(dem.plan,GeoTIFF,(done,total,failed)=>postMessage({type:'chm',done,total,failed}));
    }
    const result=C.analyze({grid,radius,eyeHeight,step:dem.step,sample:dem.sample,canopySample:chm?.sample,
      progress:(done,total)=>postMessage({type:'analysis',done,total,cell:grid.cell,step:dem.step})});
    const colors=C.colorize(result,turbines.length);
    const {points,...extent}=grid;
    postMessage({type:'result',extent,rgba:colors.rgba,visible:result.visible,covered:result.covered,unknown:result.unknown,
      parkVisible:result.parkVisible,parkCovered:result.parkCovered,parkUnknown:result.parkUnknown,
      stats:colors.stats,bins:colors.bins,zoom:dem.zoom,step:dem.step,rays:result.rays,failed:dem.failed,
      chm:chm?{failed:chm.failed,total:chm.total,positive:chm.positive,zero:chm.zero,missing:chm.missing}:null},
      [colors.rgba.buffer,result.visible.buffer,result.covered.buffer,result.unknown.buffer,result.parkVisible.buffer,result.parkCovered.buffer,result.parkUnknown.buffer]);
  }catch(error){postMessage({type:'error',message:error.message});}
};
