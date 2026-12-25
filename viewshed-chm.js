/* Via Eolica – range-read the same Meta/WRI CHMv2 COGs used by the vegetation layer. GPL-3.0-or-later. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.VeViewshedCHM=api;
})(typeof self!=='undefined'?self:globalThis,function(){
  'use strict';
  const ROOT='https://data.source.coop/tge-labs/meta-chm-v2/chm/', WORLD=2*Math.PI*6378137, UNKNOWN=255;
  function quad(x,y){let s='';for(let i=9;i>=0;i--)s+=String(((x>>i)&1)+2*((y>>i)&1));return s;}
  // Each chunk aligns exactly with the DEM mosaic; split at native z10 COG boundaries.
  function chunks(p){
    const scale=2**(p.z-10),out=[],r=WORLD/2;
    for(let cy=Math.floor(p.y0/scale);cy<=Math.floor(p.y1/scale);cy++)for(let cx=Math.floor(p.x0/scale);cx<=Math.floor(p.x1/scale);cx++){
      const left=Math.max(p.x0,cx*scale),right=Math.min(p.x1,(cx+1)*scale-1);
      const top=Math.max(p.y0,cy*scale),bottom=Math.min(p.y1,(cy+1)*scale-1);
      out.push({url:ROOT+quad(cx,cy)+'.tif',x:(left-p.x0)*256,y:(top-p.y0)*256,width:(right-left+1)*256,height:(bottom-top+1)*256,
        bbox:[left*p.unit-r,r-(bottom+1)*p.unit,(right+1)*p.unit-r,r-top*p.unit]});
    }
    return out;
  }
  function normalize(h){return Number.isFinite(h)&&h>=0&&h<=254?Math.round(h):UNKNOWN;}
  function sampler(array,width,height,p){
    const factor=256/p.unit;
    return (x,y)=>{
      const ix=Math.floor(x*factor-p.x0*256),iy=Math.floor(y*factor-p.y0*256);
      if(ix<0||iy<0||ix>=width||iy>=height)return NaN;
      const h=array[iy*width+ix];return h===UNKNOWN?NaN:h;
    };
  }
  async function load(p,GT,progress=()=>{}){
    const w=(p.x1-p.x0+1)*256,h=(p.y1-p.y0+1)*256,values=new Uint8Array(w*h);values.fill(UNKNOWN);
    const jobs=chunks(p);let next=0,done=0,failed=0,positive=0,zero=0,missing=0;
    async function read(){
      while(next<jobs.length){
        const job=jobs[next++],ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),60000);
        try{
          const tiff=await GT.fromUrl(job.url,{allowFullFile:false,blockSize:65536,cacheSize:24},ctl.signal);
          const data=await tiff.readRasters({bbox:job.bbox,width:job.width,height:job.height,samples:[0],interleave:true,resampleMethod:'nearest',fillValue:UNKNOWN,signal:ctl.signal});
          if(data.length!==job.width*job.height)throw Error('Invalid CHM raster size');
          for(let j=0;j<job.height;j++)for(let i=0;i<job.width;i++){
            const height=normalize(Number(data[j*job.width+i]));
            values[(job.y+j)*w+job.x+i]=height;
            if(height===UNKNOWN)missing++;else if(height===0)zero++;else positive++;
          }
        }catch(e){failed++;missing+=job.width*job.height;console.warn('Visibility CHM tile',job.url,e.message);}
        finally{clearTimeout(timer);progress(++done,jobs.length,failed);}
      }
    }
    progress(0,jobs.length,0);
    await Promise.all(Array.from({length:Math.min(3,jobs.length)},read));
    if(failed===jobs.length||positive+zero===0)throw Error('CHM_UNAVAILABLE');
    return {sample:sampler(values,w,h,p),failed,total:jobs.length,positive,zero,missing};
  }
  return {ROOT,UNKNOWN,quad,chunks,normalize,sampler,load};
});
