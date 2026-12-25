/* Real WebGL regression with a controlled worker and one existing, real CHM raster fixture. */
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright-core');
(async()=>{
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:430,height:680},deviceScaleFactor:1,isMobile:true,hasTouch:true}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.setContent('<canvas id="view" width="430" height="680" style="width:430px;height:680px"></canvas>');
  await page.addScriptTag({path:process.env.THREE_PATH});
  await page.addScriptTag({path:process.env.GEOTIFF_PATH});
  await page.addScriptTag({path:path.resolve(__dirname,'../canopy-landscape-core.js')});
  await page.addScriptTag({path:path.resolve(__dirname,'../canopy-landscape-layer.js')});
  const fixture=fs.readFileSync(path.join(__dirname,'fixtures/chm-kavarna-clip.tif')).toString('base64');
  const data=await page.evaluate(async fixture=>{
    const T=THREE,C=VECanopyCore,canvas=document.getElementById('view'),gl=canvas.getContext('webgl2',{antialias:true,preserveDrawingBuffer:true});
    if(!gl)throw Error('WebGL2 unavailable');
    const tiff=await GeoTIFF.fromArrayBuffer(Uint8Array.from(atob(fixture),v=>v.charCodeAt(0)).buffer),im=await tiff.getImage();
    const real=await im.readRasters({width:33,height:33,samples:[0],interleave:true});
    const validCount=Array.from(real).filter(C.valid).length;if(!validCount)throw Error('Real CHM fixture has no positive samples');
    const [w,s,e,n]=im.getBoundingBox();const ll=C.lnglat((w+e)/2/C.WORLD+.5,.5-(s+n)/2/C.WORLD,0);
    const z=19,[tx,ty]=C.xy(...ll,z).map(Math.floor),center=C.lnglat(tx+1.5,ty+.5,z),unit=1/(C.WORLD*Math.cos(center[1]*Math.PI/180));
    window.maplibregl={MercatorCoordinate:{fromLngLat(c,h=0){const ll=Array.isArray(c)?c:[c.lng,c.lat],p=C.xy(...ll,0);const m=1/(C.WORLD*Math.cos(ll[1]*Math.PI/180));return {x:p[0],y:p[1],z:h*m,meterInMercatorCoordinateUnits:()=>m};}}};
    const events=[];
    class MockWorker{constructor(){window.mockWorker=this;}postMessage(m){events.push(m);}terminate(){}deliver(id,job,error){if(error){this.onmessage({data:{id,error}});return;}const grid=Float32Array.from(real,h=>C.valid(h)?h:0),types=new Uint8Array(grid.length).fill(1),mesh=C.build(grid,32,types,job);mesh.source='10m';this.onmessage({data:{id,mesh}});}}
    window.Worker=MockWorker;
    const Renderer=T.WebGLRenderer,renderInfo=[];
    T.WebGLRenderer=function(...args){const r=new Renderer(...args),draw=r.render.bind(r);r.render=(scene,cam)=>{draw(scene,cam);let crowns=0;scene.traverse(o=>{if(o.isInstancedMesh&&o.userData.veCanopyRole==='crowns')crowns+=o.count;});renderInfo.push({triangles:r.info.render.triangles,crowns});};return r;};
    const map={getCenter:()=>({lng:center[0],lat:center[1]}),getCanvas:()=>canvas,getPitch:()=>65,getBearing:()=>0,getZoom:()=>17,queryTerrainElevation:()=>100,isMoving:()=>false,triggerRepaint:()=>{}};
    const engine=veCreateCanopyLandscape(map,()=>true,()=>{});engine.layer.onAdd(map,gl);
    const J=(offset,lod='near')=>({z,x:tx+offset,y:ty,size:32,metres:C.WORLD/2**z*Math.cos(center[1]*Math.PI/180),lod,near:lod==='near',triangles:12000,distanceM:80,key:[z,tx+offset,ty,lod,32,12000].join('/')});
    const A=J(0),B=J(1),D=J(2),away=J(8),A2=J(0,'mid');
    const requests=()=>events.filter(m=>m.job&&!m.cancel),id=j=>requests().findLast(m=>m.job.key===j.key).id;
    const pause=ms=>new Promise(r=>setTimeout(r,ms));const until=async f=>{for(let i=0;i<200;i++){if(f())return;await pause(15);}throw Error('Timeout: '+JSON.stringify(engine.metrics()));};
    engine.setPlan([A,B]);mockWorker.deliver(id(A),A);await until(()=>engine.metrics().active===1);
    engine.setPlan([A,B,D]);if(requests().length!==3||events.some(m=>m.cancel&&m.id===id(B)))throw Error('Overlapping requests were restarted');
    mockWorker.deliver(id(B),B);mockWorker.deliver(id(D),D);await until(()=>!engine.metrics().working&&engine.metrics().active===3);
    const anchor=maplibregl.MercatorCoordinate.fromLngLat(center,100),cam=new T.PerspectiveCamera(48,430/680,1e-7,.1);
    cam.position.set(anchor.x,anchor.y+125*unit,anchor.z+78*unit);cam.lookAt(anchor.x,anchor.y,anchor.z+5*unit);cam.updateMatrixWorld(true);
    const mat=new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
    gl.clearColor(.4,.55,.7,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);engine.layer.render(gl,mat.elements);
    const rendered=renderInfo.at(-1);if(!rendered?.crowns||rendered.triangles>36000)throw Error('Invalid real rendered triangle budget '+JSON.stringify(rendered));
    engine.setPlan([away]);mockWorker.deliver(id(away),away);await until(()=>!engine.metrics().working&&engine.metrics().active===1);
    const before=requests().length;engine.setPlan([A,B,D]);await until(()=>!engine.metrics().working&&engine.metrics().active===3);
    if(requests().length!==before)throw Error('Returning to a previously loaded area missed the cache');
    engine.setPlan([A2,B,D]);mockWorker.deliver(id(A2),A2,'simulated unavailable tile');await until(()=>!engine.metrics().working);
    if(engine.metrics().active!==3||engine.metrics().errors!==1)throw Error('A failed replacement erased the existing forest');
    const metrics=engine.metrics();engine.clear();if(engine.metrics().active!==0)throw Error('Layer clear failed');engine.layer.onRemove();if(engine.metrics().cacheBytes!==0)throw Error('Cache leaked after removal');
    return {realPositiveSamples:validCount,rendered,requests:before,cacheBytes:metrics.cacheBytes,cacheHits:3,retainedOnFailure:true};
  },fixture);
  assert.ok(data.realPositiveSamples>0&&data.rendered.crowns>0&&data.rendered.triangles>0);assert.ok(data.cacheBytes<16*1024*1024);assert.deepEqual(errors,[]);
  console.log('PASS real CHM fixture and WebGL: '+JSON.stringify(data));
 }finally{if(browser)await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
