// Real MapLibre 4.7.1 (the exact deployed vendor file), no real credentials or writes.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs');
const {encode,OWNER,REPO,PUBLIC_REPO}=require('../wind-parcels.js');
// Pure animation math verified using the first (GPS) adapter, separate from the existing editor CommonJS export.
const vm=require('node:vm');const adapter=fs.readFileSync(require.resolve('../wind-parcels.js'),'utf8').split('})(typeof window==="object"?window:globalThis);')[0]+'})(typeof window==="object"?window:globalThis);';
const sandbox={module:{exports:{}},URLSearchParams,atob};vm.runInNewContext(adapter,sandbox);
const {makePlayback,detectStops,groundObservation,nearClipBorder,pulseRadiusMeters,progressAt,playbackState,horizontalDistance,modelGeo,pathArc,trackElapsed,commonClock,commonFactor,trackOffset,inverseProgress,lineKDE,pointKDE,authorFlight,classifyFlight,selectTrajectoryPoints,kdeRGBA}=sandbox.module.exports;
const pos=(lon,speed,sec=0,id='synthetic-track',year=2000)=>({lon,lat:42,h_egm96_m:200,track_id:id,source:'rotics',ground_speed_mps:speed,timestamp_utc:new Date(Date.UTC(year,2,1)+sec*1000).toISOString()});
const ps=[pos(25,2,0),pos(25.001,4,60),pos(25.002,4,180),pos(25.003,null,240),pos(25.004,4,600),pos(25.005,4,900),pos(25.006,5,0,'synthetic-other',2001),pos(25.007,5,1800,'synthetic-other',2001),pos(25.08,5,100000),pos(25.09,5,100300)];
const md=(ps,i,j)=>[i,j,0,0,0,horizontalDistance(ps[i],ps[j]),[1000,1000]];
const models=new Map([[0,1],[1,2],[2,3],[4,5],[6,7],[8,9]].map(([i,j])=>[i,md(ps,i,j)]));
const playback=makePlayback(ps,[[0,1],[1,2],[2,3],[4,5],[6,7],[8,9]],models);assert.equal(playback.count,5);assert.equal(playback.tracks.length,3);
const tr=playback.tracks[0],seg=tr.segments[0];assert.equal(seg.duration,60);assert.equal(tr.duration,900);
assert.equal(progressAt(seg,0),0);assert.equal(progressAt(seg,seg.end),1);assert.ok(Math.abs(progressAt(seg,seg.duration/2)-5/12)<1e-9);
assert.equal(tr.segments[1].start,seg.end);assert.equal(tr.segments[2].start,600);
for(const u of [.001,.2,.5,.9,.999])assert.ok(Math.abs(progressAt(seg,seg.start+seg.duration*inverseProgress(seg,u))-u)<1e-10);
const state=playbackState(tr,seg.duration/2);assert.ok(state.head&&state.trail[0].a1>state.trail[0].a0);
const gap=playbackState(tr,181);assert.ok(gap.head&&gap.head.opacity<1&&gap.head.opacity>0&&gap.trail.length>0);assert.equal(playbackState(tr,184).head,null);assert.equal(playbackState(tr,184).trail.length,0);
assert.ok(playbackState(tr,601).trail.every(t=>t.seg.i===4));
assert.equal(playbackState(tr,1900).head,null);assert.ok(playbackState(tr,900).trail.length>0);assert.equal(playbackState(tr,904).trail.length,0);assert.equal(playbackState(tr,1900).distance,tr.distance);
assert.equal(makePlayback([pos(25,0),pos(25.001,0,60)],[[0,1]],models).count,0);
assert.equal(makePlayback([pos(25,41),pos(25.001,1,60)],[[0,1]],models).count,0);
const axis=playback.axes.relative;assert.equal(axis.total,1800);assert.equal(commonFactor(axis.total,'sync:180'),10);assert.equal(commonClock(axis.total,90,'sync:180'),900);
assert.equal(trackElapsed(tr,900,'relative',axis),900);assert.equal(trackElapsed(playback.tracks[1],900,'relative',axis),900);assert.equal(playbackState(playback.tracks[1],900).head.finished,false);
assert.ok(trackOffset(playback.tracks[1],'utc',playback.axes.utc)>30000000);assert.equal(trackOffset(playback.tracks[1],'season',playback.axes.season),0);
const thermal={a:{...ps[0],h_egm96_m:200},b:{...ps[1],h_egm96_m:300},model:[0,1,1,2,22,300,Array(33).fill(1000)]};
assert.equal(modelGeo(thermal,0)[0],thermal.a.lon);assert.ok(Math.abs(modelGeo(thermal,1)[0]-thermal.b.lon)<1e-12);assert.ok(modelGeo(thermal,.2)[1]!==42);assert.equal(pathArc(thermal).at(-1),1);
const longPs=[pos(25,10,0),pos(25.5,10,3600),pos(26,10,7200)],longModels=new Map([[0,md(longPs,0,1)],[1,md(longPs,1,2)]]),longTr=makePlayback(longPs,[[0,1],[1,2]],longModels).tracks[0];
const trail=playbackState(longTr,longTr.segments[1].end-.001);
const min=Math.min(...trail.trail.map(q=>q.seg.from+q.u0*q.seg.d));assert.ok(Math.abs(trail.distance-min-50000)<.001);assert.ok(trail.trail[0].a1>trail.trail.at(-1).a0);
// KDE conserves travelled length, ignores isolated points and does not invent skipped links.
const kps=[pos(25,2),pos(25.1,2),pos(25.2,2),pos(27,2)];
for(const bandwidth of [.25,.5,1,2,5,10,20]){
 const g=lineKDE(kps,[[0,1],[1,2]],bandwidth),mass=g.values.reduce((a,b)=>a+b,0)*g.cell*g.cell;
 assert.ok(Math.abs(mass-g.total)<g.total*1e-10);assert.ok(Math.abs(g.total-horizontalDistance(kps[0],kps[2])/1000)<.0001);
 assert.equal(g.segments,2);assert.ok(g.max>0);assert.equal(g.cell,Math.min(1,bandwidth/2));assert.ok(g.east-g.west<200);assert.ok(g.values.every(v=>Number.isFinite(v)&&v>=0));
 assert.ok(kdeRGBA(g.max,g.max)[3]===255);assert.equal(kdeRGBA(0,g.max)[3],0);
}
// An actual gap: same transmitter, nearby next departure, no distant intervening fix.
const ground=p=>({...p,dem_m:195,agl_m:5,vertical_qc:'agl_near_surface'});
const stopPs=[pos(25,4,0),ground(pos(25.001,1,60)),ground(pos(25.0011,0,500)),pos(25.0012,4,900),pos(25.002,4,960)];
const stopLinks=[[0,1],[3,4]],stopModels=new Map(stopLinks.map(([i,j])=>[i,md(stopPs,i,j)]));
const stops=detectStops(stopPs,stopLinks,stopModels);
assert.equal(stops.size,1);assert.equal(stops.get(1).next,3);
const stopTr=makePlayback(stopPs,stopLinks,stopModels,stops).tracks[0];
assert.ok(playbackState(stopTr,61).stop);assert.equal(playbackState(stopTr,61).head.seg.j,1);assert.ok(playbackState(stopTr,61).trail.length>0);assert.equal(playbackState(stopTr,65).trail.length,0);
assert.equal(playbackState(stopTr,899).trail.length,0);
assert.equal(playbackState(stopTr,900).stop,false);assert.equal(playbackState(stopTr,901).trail[0].seg.i,3);
assert.ok(playbackState(stopTr,960).head);assert.equal(playbackState(stopTr,964).head,null);assert.equal(playbackState(stopTr,964).trail.length,0);
assert.equal(detectStops(stopPs.map((p,i)=>i===2?{...p,lon:26}:p),stopLinks,stopModels).has(1),false);
assert.equal(detectStops(stopPs.map((p,i)=>i>=3?{...p,track_id:'other'}:p),stopLinks,stopModels).has(1),false);
assert.equal(detectStops(stopPs.map((p,i)=>i>=3?{...p,lon:26}:p),stopLinks,stopModels).has(1),false);
assert.equal(makePlayback(stopPs,[[0,1]],stopModels,stops).tracks[0].segments[0].stopAfter,undefined);
assert.equal(detectStops(stopPs.map(p=>({...p,agl_m:200,ground_speed_mps:5})),stopLinks,stopModels).has(1),false);
assert.ok(groundObservation(stopPs[1]));assert.ok(!groundObservation(stopPs[0]));
assert.ok(pulseRadiusMeters(42,8)>500);assert.ok(Math.abs(pulseRadiusMeters(42,13)-500)<2);assert.ok(pulseRadiusMeters(42,17)<500);
const terminal=[pos(25,4,0),ground(pos(25.001,1,60)),ground(pos(25.0011,0,900))],tm=new Map([[0,md(terminal,0,1)]]);
const tp=makePlayback(terminal,[[0,1]],tm).tracks[0];assert.ok(playbackState(tp,901).stop&&playbackState(tp,901).head);
const ended=playbackState(longTr,longTr.duration),half=playbackState(longTr,longTr.duration+2),gone=playbackState(longTr,longTr.duration+4);
assert.ok(ended.trail.length&&half.trail.length&&half.head.opacity<ended.head.opacity);assert.equal(gone.head,null);assert.equal(gone.trail.length,0);
const meters=s=>s.trail.reduce((n,t)=>n+(t.u1-t.u0)*t.seg.d,0);assert.ok(meters(half)<meters(ended));assert.equal(playbackState(longTr,longTr.duration+400,100).head,null);
// The same long segment must not evict prior pieces prematurely in the capacity estimate.
const capPs=[pos(25,10,0),pos(25.03,10,3600),pos(25.5,10,7200)],capLinks=[[0,1],[1,2]],capModels=new Map(capLinks.map(([i,j])=>[i,[...md(capPs,i,j).slice(0,6),Array(31).fill(1000)]]));
const cap=makePlayback(capPs,capLinks,capModels);assert.ok(cap.maxPieces>=60);
assert.equal(lineKDE(kps,[],5),null);assert.equal(lineKDE(kps,[[0,0]],5),null);
assert.ok(lineKDE(kps,[[0,1]],2).max>lineKDE(kps,[[0,1]],10).max);
const one=lineKDE(kps,[[0,2]],5),split=lineKDE(kps,[[0,1],[1,2]],5);assert.ok(Math.abs(one.total-split.total)<.0001);assert.ok(Math.abs(one.max-split.max)<.01*one.max);
console.log('PASS: line-length Gaussian KDE, physical km/km² grid, mass conservation, bandwidth settings, no extra geometry from gaps or point frequency.');

// Point KDE counts each endpoint exactly once (not each link or simulated node).
for(const bandwidth of [.25,.5,1,2,5,10,20]){
 const g=pointKDE(kps,[0,1,1,2],bandwidth),mass=g.values.reduce((a,b)=>a+b,0)*g.cell*g.cell;
 assert.equal(g.total,3);assert.ok(Math.abs(mass-3)<1e-8);assert.ok(g.east-g.west<200);
 assert.equal(g.cell,Math.min(1,bandwidth/2));assert.ok(g.values.every(v=>Number.isFinite(v)&&v>=0));
}
assert.equal(pointKDE(kps,[],1),null);
const sample=(t,h,hd,code=null,source='niches',speed=10,agl=150)=>({...pos(25+t/1e6,speed,t),h_egm96_m:h,agl_m:agl,heading_deg:hd,source_keys:[source],behaviour_code:code});
const observed=[sample(0,200,0,'3'),sample(300,350,50,'3'),sample(600,500,90,'3'),sample(0,400,40,'3'),sample(300,250,42,'3'),sample(0,200,0,'2'),sample(300,350,90,'2'),sample(0,200,0,'4'),sample(300,350,90,'4'),sample(0,200,0,null,'rotics'),sample(300,350,90,null,'rotics'),sample(0,400,40,null,'kosova'),sample(300,250,42,null,'kosova'),sample(0,200,0,'3'),sample(600,500,90,'3'),sample(0,200,0,'2','rotics'),sample(0,200,0,null,'rotics'),sample(300,205,2,null,'rotics'),sample(0,200,0,null,'rotics',10,10),sample(300,350,90,null,'rotics',10,10)];
const obsLinks=[[0,1],[1,2],[3,4],[5,6],[7,8],[9,10],[11,12],[13,14],[16,17],[18,19]];
const classes=classifyFlight(observed,obsLinks);
assert.equal(classes.get(1).mode,'soaring');assert.equal(classes.get(1).evidence,'author+gps');
assert.equal(classes.get(3).mode,'gliding');assert.equal(classes.get(5).mode,'active');assert.equal(classes.get(7).mode,'nonflight');
assert.equal(classes.get(9).mode,'soaring');assert.equal(classes.get(9).evidence,'gps');assert.equal(classes.get(12).mode,'gliding');
assert.equal(classes.get(13).mode,'passive');assert.equal(classes.get(15),undefined);assert.equal(classes.get(16).mode,'unknown');assert.equal(classes.get(18).mode,'unknown');
assert.equal(authorFlight(observed[15]),null);
const sel=selectTrajectoryPoints(obsLinks,classes,'soaring');assert.equal(sel.indices.length,5);assert.equal(sel.counts.get('active'),2);
assert.equal(selectTrajectoryPoints(obsLinks,classes).indices.length,19);
assert.deepEqual(Array.from(selectTrajectoryPoints([[0,1]],classes,'gliding').indices),[]);
console.log('PASS: point Gaussian KDE mass conservation and unique trajectory endpoints; author codes, GPS-only conservative modes, insufficient interval, low AGL and unresolved behavior.');
assert.equal(sandbox.module.exports.volumeKDE,undefined);
assert.ok(!/kde3d-meta|bird-gps-kde3d|veBirdGpsVolume/.test(adapter));
console.log('PASS: shared actual GPS intervals, single factor, finished tracks fade, grounded same-bird pauses, seasonal and historical chronology, DEM model and 50 km trail.');
const vendor=process.env.MAPLIBRE_PATH;
if(!vendor||!fs.existsSync(vendor+'/maplibre-gl-4.7.1.js'))throw Error('Missing exact deployed MapLibre bundle');
const html=`<!DOCTYPE html><html lang="bg"><head><link rel="stylesheet" href="/maplibre.css"></head><body style="margin:0"><div id="panel" style="width:340px"></div><div id="map" style="position:fixed;left:360px;right:0;top:0;bottom:0"></div><script src="/maplibre.js"></script><script src="/wind-parcels.js"></script><script>
const m=new maplibregl.Map({container:'map',style:{version:8,sources:{},layers:[]},center:[25.004,42],zoom:14.5,attributionControl:false});window.m=m;window.normalClicks=0;
const features=[25,25.008].map((x,i)=>({type:'Feature',geometry:{type:'Polygon',coordinates:[[[x-.001,41.999],[x+.001,41.999],[x+.001,42.001],[x-.001,42.001],[x-.001,41.999]]]},properties:{cadnum:'12345.1.'+(i+1),scope_ekatte:'12345',AREA:1234}}));
m.on('load',()=>{
 m.addSource('ve-ne-cadastre',{type:'geojson',data:{type:'FeatureCollection',features},tolerance:0});m.addLayer({id:'parcel-fill',type:'fill',source:'ve-ne-cadastre',paint:{'fill-color':'#666','fill-opacity':0}});m.addLayer({id:'parcel-outline',type:'line',source:'ve-ne-cadastre',paint:{'line-color':'#444','line-width':2}});
 const ctl=veWindParcelsMount(m,document.querySelector('#panel'));
 const choose=point=>m.queryRenderedFeatures(point,{layers:['parcel-fill']}).map(hit=>features.find(f=>f.properties.cadnum===hit.properties.cadnum)).filter(Boolean).map(exact=>({id:exact.properties.cadnum,exact,admin:{province:'Test',municipality:'Test',land:'Test'},revision:'a'.repeat(40)}));
 let popup;ctl.setBoxSelector({ready:()=>m.isSourceLoaded('ve-ne-cadastre')?null:'boxLoading',select:choose,selectPoint:choose,closePopup:()=>{popup?.remove();popup=null;}});
 // The shipped cadastral popup checks the same controller before opening.
 m.on('click',e=>{if(ctl.handleParcelClick?.(e.point,e.originalEvent))return;normalClicks++;const hit=m.queryRenderedFeatures(e.point,{layers:['parcel-fill']})[0];if(hit){popup?.remove();popup=new maplibregl.Popup({closeOnClick:false}).setLngLat(e.lngLat).setText('Parcel attributes').addTo(m);}});
 window.realReady=true;
});</script></body></html>`;
// Synthetic software-test data only. No actual bird positions, identities or archive data.
const crypto=require('node:crypto'),zlib=require('node:zlib');
const gpsColumns=['id','source','source_keys','track_id','timestamp_utc','lon','lat','h_egm96_m','h_ellipsoid_m','dem_m','agl_m','ground_speed_mps','behaviour_code','vertical_qc'];
const gpsRows=[
 ['synthetic-a','rotics',['rotics','niches'],'TEST:tag-a','2000-01-01T10:00:00Z',25.000,42.000,250,290,100,150,2,'2','agl_checked'],
 ['synthetic-b','rotics',['rotics'],'TEST:tag-a','2000-01-01T10:01:00Z',25.001,42.001,300,340,120,180,4,null,'agl_checked'],
 ['synthetic-c','kosova',['kosova'],'TEST:tag-b','2000-01-01T10:02:00Z',25.002,42.002,7000,7040,1000,6000,10,null,'height_review_high'],
 ['synthetic-d','niches',['niches'],'TEST:tag-c','2000-01-01T10:03:00Z',25.003,42.003,null,null,80,null,null,'TEST','no_confirmed_height'],
 ['synthetic-e','kosova',['kosova'],'TEST:tag-d','2000-01-01T10:04:00Z',25.004,42.004,150,190,100,50,5,null,'agl_checked'],
 ['synthetic-f','rotics',['rotics'],'TEST:tag-e','2000-01-01T10:05:00Z',25.005,42.005,90,130,100,-10,0,null,'height_review_below_dem']
];
const gpsAssets=new Map();
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function gpsPart(name,data){const raw=Buffer.from(JSON.stringify(data)),gzip=zlib.gzipSync(raw);gpsAssets.set(name+'.gz',gzip);return {path:name,bytes:raw.length,sha256:hash(raw),count:data.length,remote_path:name+'.gz',compressed_bytes:gzip.length,compressed_sha256:hash(gzip)};}
const gpsManifest={schema:'via-eolica-private-bird-gps-v1',private_only:true,branch:'bird-gps-model-2026-12-30',columns:gpsColumns,summary:{unique_points:6,altitude_confirmed:5,agl_points:5,default_3d_points:3,links_3d:1,sources:{rotics:['Synthetic A','TEST'],kosova:['Synthetic B','TEST'],niches:['Synthetic C','TEST']}},point_files:[gpsPart('gps-points-00.json',gpsRows)],link_files:[gpsPart('gps-links-00.json',[[0,1]])],model_summary:{models_are_simulated:true,records:1},model_files:[gpsPart('gps-model-00.json',[[0,1,1,2,22,300,Array.from({length:33},(_,i)=>1000+Math.round(i*200/32))]])]};
gpsAssets.set('manifest.json',Buffer.from(JSON.stringify(gpsManifest)));
const gpsHtml=`<!DOCTYPE html><html lang="bg" data-theme="dark"><meta charset="utf-8"><link rel="stylesheet" href="/maplibre.css"><style>body{margin:0}#panel{position:absolute;z-index:5;left:8px;top:8px;background:#fff;padding:6px;max-width:330px}#map{position:absolute;inset:0}</style><div id="map"></div><div id="panel"></div><script src="/maplibre.js"></script><script src="/three.js"></script><script src="/wind-parcels.js"></script><script>
window.wxMode="3d";window.ST={};window.gpsRender={points:0,links:0,frames:0,width:0,heads:0,trail:0,errors:[]};window.mapErrors=[];
const original=THREE.WebGLRenderer;THREE.WebGLRenderer=function(...a){const r=new original(...a),f=r.render.bind(r);r.debug.onShaderError=(gl,program,vertex,fragment)=>gpsRender.errors.push(gl.getProgramInfoLog(program),gl.getShaderInfoLog(vertex),gl.getShaderInfoLog(fragment));r.render=function(scene,cam){gpsRender.points=gpsRender.links=gpsRender.heads=gpsRender.trail=gpsRender.curtain=gpsRender.column=gpsRender.cumulative=gpsRender.cumulativeCurtain=gpsRender.cumulativeCurtainMeshes=gpsRender.pulse=0;for(const x of scene.children){if(x.isPoints&&!x.userData.veBirdGpsHeads){gpsRender.points+=x.visible?x.geometry.attributes.position.count:0;if(x.visible&&gpsRender.points===x.geometry.attributes.position.count)gpsRender.pointColor=new THREE.Color().fromArray(x.geometry.attributes.color.array).getHexString();}if(x.userData.veBirdGpsLineQuads){gpsRender.links=x.visible?x.userData.segmentCount:0;gpsRender.vertices=x.geometry.drawRange.count;gpsRender.lineColor=new THREE.Color().fromArray(x.geometry.attributes.aColor.array).getHexString();gpsRender.width=x.material.uniforms.uWidth.value;}if(x.userData.veBirdGpsCumulative&&x.visible){gpsRender.cumulative=x.userData.segmentCount;gpsRender.cumulativeInstances=x.geometry.instanceCount;}if(x.userData.veBirdGpsCumulativeCurtain){gpsRender.cumulativeCurtainMeshes++;if(x.visible){gpsRender.cumulativeCurtain=x.userData.segmentCount;gpsRender.cumulativeCurtainInstances=x.geometry.instanceCount;const a=x.geometry.attributes;gpsRender.cumulativeCurtainAlpha=a.aAlpha.array[0]*.22;gpsRender.cumulativeCurtainGrounded=a.aTopA.array[2]>=a.aGroundA.array[2]&&a.aTopB.array[2]>=a.aGroundB.array[2];gpsRender.cumulativeCurtainStatic=a.aTopA.usage===THREE.StaticDrawUsage;}}if(x.userData.veBirdGpsStopPulse&&x.visible){gpsRender.pulse=x.userData.segmentCount;if(gpsRender.pulse){const a=x.geometry.attributes.aStart.array;gpsRender.pulseRadius=Math.hypot(a[0]-gpsRender.headPos[0],a[1]-gpsRender.headPos[1])/maplibregl.MercatorCoordinate.fromLngLat([25.001,42.001],0).meterInMercatorCoordinateUnits();}}if(x.userData.veBirdGpsTrail&&x.visible){gpsRender.trail=x.userData.segmentCount;gpsRender.trailColor=new THREE.Color().fromArray(x.geometry.attributes.aColor.array).getHexString();gpsRender.trailAlpha=Array.from(x.geometry.attributes.aAlpha.array.slice(0,2));}if(x.userData.veBirdGpsCurtain&&x.visible){gpsRender.curtain=x.userData.segmentCount;gpsRender.curtainAlpha=x.geometry.attributes.aAlpha.array[0]*.22;}if(x.userData.veBirdGpsColumn&&x.visible){gpsRender.column=x.userData.segmentCount;gpsRender.columnZ=[x.geometry.attributes.aStart.array[2],x.geometry.attributes.aEnd.array[2]];}if(x.userData.veBirdGpsHeads&&x.visible){gpsRender.heads=x.userData.birdCount;gpsRender.headOpacity=x.geometry.attributes.aOpacity.array[0];gpsRender.headSize=x.material.uniforms.uSize.value;gpsRender.headPos=Array.from(x.geometry.attributes.position.array.slice(0,3));gpsRender.headColor=new THREE.Color().fromArray(x.geometry.attributes.aColor.array).getHexString();}}const v=f(scene,cam);if(r.info.render.calls>0)gpsRender.frames++;gpsRender.triangles=r.info.render.triangles;return v;};return r;};
window.m=new maplibregl.Map({container:"map",style:{version:8,sources:{},layers:[{id:"background",type:"background",paint:{"background-color":"#273845"}}]},center:[25.001,42.001],zoom:13,pitch:55,attributionControl:false,renderWorldCopies:false});
m.on("error",e=>mapErrors.push(e.error?.message||String(e.error||e)));
window.fixtureToken="";window.auth=()=>fixtureToken;window.startGps=()=>window.editor=veMountPrivateBirdGPS(m,document.getElementById("panel"),auth,()=>{fixtureToken="";editor?.dispose();});m.on("load",()=>window.gpsReady=true);
</script></html>`;
async function verifyPrivateGps(browser,base){
 const p=await browser.newPage({viewport:{width:1000,height:700}});let api=0,unexpected=0;const pageErrors=[];p.on('pageerror',e=>pageErrors.push(e.message));
 await p.route('**/*',async r=>{const req=r.request(),u=new URL(req.url());if(u.origin===base)return r.continue();
  if(u.origin==='https://api.github.com'&&u.pathname.startsWith('/repos/'+REPO+'/contents/')&&u.searchParams.get('ref')==='bird-gps-model-2026-12-30'){
   const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,OPTIONS','access-control-allow-headers':'authorization,accept'};if(req.method()==='OPTIONS')return r.fulfill({status:204,headers});
   api++;assert.equal(req.headers().authorization,'Bearer github_pat_synthetic_fixture');assert.equal(req.headers().accept,'application/vnd.github.raw+json');
   const name=u.pathname.split('/').at(-1);assert.ok(gpsAssets.has(name));return r.fulfill({status:200,contentType:'application/octet-stream',body:gpsAssets.get(name),headers});
  }unexpected++;return r.abort();
 });
 try{
  await p.goto(base+'/?gps-test=1');await p.waitForFunction(()=>window.gpsReady);assert.equal(await p.evaluate(()=>{fixtureToken='github_pat_synthetic_fixture';return startGps()===null}),true);assert.equal(api,0);
  await p.goto(base+'/?gps-test=1&private=1');await p.waitForFunction(()=>window.gpsReady);assert.equal(await p.evaluate(()=>startGps()===null),true);assert.equal(api,0);
  assert.equal(await p.evaluate(()=>{fixtureToken='github_pat_synthetic_fixture';ST.shared={test:true};return startGps()===null}),true);assert.equal(api,0);
  await p.evaluate(()=>{ST.shared=null;startGps();});assert.equal(api,0);
  await p.getByText('GPS на птици · личен 3D слой',{exact:true}).click();
  await p.getByRole('button',{name:'Зареди от частното хранилище'}).click();
  await p.waitForFunction(()=>gpsRender.points===3&&gpsRender.links===0&&gpsRender.vertices===6&&gpsRender.width>1&&gpsRender.heads===1&&gpsRender.trail>0&&gpsRender.curtain>0&&gpsRender.column===1&&gpsRender.frames>0&&gpsRender.triangles>0&&m.getSource('ve-private-bird-gps-footprints'));
  await p.getByLabel('Режим на възпроизвеждане').selectOption('gps:1');
  await p.getByLabel('Връзки между измерени точки (3D)').check();await p.waitForFunction(()=>gpsRender.links===1);
  assert.equal(api,4);assert.equal(await p.evaluate(()=>m.getLayoutProperty('ve-private-bird-gps-footprints-known','visibility')),'none');
  await p.getByText('GPS точки по тип полет',{exact:true}).click();
  const activePoints=p.getByLabel('GPS точки: Активен (авторска класификация)',{exact:true});
  await activePoints.uncheck();await p.waitForFunction(()=>gpsRender.points===2&&gpsRender.links===1&&gpsRender.heads===1);
  await activePoints.check();await p.waitForFunction(()=>gpsRender.points===3&&gpsRender.links===1);
  await p.getByText('GPS точки по тип полет',{exact:true}).click();
  await p.waitForFunction(()=>gpsRender.pointColor==='00d9ff'&&gpsRender.lineColor==='00d9ff'&&gpsRender.headColor==='00d9ff'&&gpsRender.trailColor==='00d9ff');
  await p.evaluate(()=>document.documentElement.setAttribute('data-theme','light'));
  await p.waitForFunction(()=>gpsRender.pointColor==='640a91'&&gpsRender.lineColor==='640a91'&&gpsRender.headColor==='640a91'&&gpsRender.trailColor==='640a91');
  await p.evaluate(()=>document.documentElement.setAttribute('data-theme','dark'));
  await p.waitForFunction(()=>gpsRender.pointColor==='00d9ff'&&gpsRender.lineColor==='00d9ff'&&gpsRender.headColor==='00d9ff'&&gpsRender.trailColor==='00d9ff');
  assert.equal(api,4);
  const head=await p.evaluate(()=>gpsRender.headPos);await p.waitForFunction(h=>gpsRender.heads===1&&gpsRender.headPos.some((v,i)=>Math.abs(v-h[i])>1e-12),head);
  assert.ok(await p.evaluate(()=>gpsRender.trailAlpha[1]>gpsRender.trailAlpha[0]&&gpsRender.trailAlpha[0]>=0));
  await p.getByLabel('Покажи всички GPS точки').uncheck();
  await p.waitForFunction(()=>gpsRender.points===0&&gpsRender.heads===0&&gpsRender.column===0&&gpsRender.trail>0&&gpsRender.curtain>0&&m.getLayoutProperty('ve-private-bird-gps-footprints-known','visibility')==='none'&&m.getLayoutProperty('ve-private-bird-gps-footprints-unknown','visibility')==='none');
  await p.getByLabel('Покажи всички GPS точки').check();await p.waitForFunction(()=>gpsRender.points===3&&gpsRender.heads===1&&gpsRender.column===1);
  await p.getByLabel('Връзки между измерени точки (3D)').uncheck();await p.waitForFunction(()=>gpsRender.links===0&&gpsRender.heads===1&&gpsRender.trail>0&&gpsRender.curtain>0&&gpsRender.column===1);
  assert.ok(await p.evaluate(()=>gpsRender.curtainAlpha>0&&gpsRender.curtainAlpha<.3&&gpsRender.columnZ[1]>gpsRender.columnZ[0]));
  await p.getByLabel('Полупрозрачна проекция до DEM').uncheck();await p.waitForFunction(()=>gpsRender.curtain===0&&gpsRender.column===0&&gpsRender.heads===1&&gpsRender.trail>0);
  await p.getByLabel('Полупрозрачна проекция до DEM').check();await p.waitForFunction(()=>gpsRender.curtain>0&&gpsRender.column===1);
  // Both layers remain independent and use the same screen-space width at wide and close views.
  await p.getByLabel('Връзки между измерени точки (3D)').check();
  for(const zoom of [9,16.5,13]){
   const f=await p.evaluate(()=>gpsRender.frames);await p.evaluate(z=>m.jumpTo({center:[25.0004,42.0004],zoom:z,pitch:65}),zoom);
   await p.waitForFunction(f=>gpsRender.frames>f&&gpsRender.links===1&&gpsRender.trail>0&&gpsRender.heads===1&&gpsRender.width>1,f);
  }
  assert.ok(await p.evaluate(()=>gpsRender.headSize===4*(m.getCanvas().width/m.getCanvas().clientWidth)));
  await p.getByLabel('Общ момент от прелета').evaluate(e=>{e.value="10000";e.dispatchEvent(new Event("input",{bubbles:true}));});
  await p.waitForFunction(()=>gpsRender.cumulative===0&&gpsRender.heads===1&&gpsRender.headOpacity>0&&gpsRender.headOpacity<.99&&gpsRender.trail>0);
  await p.waitForFunction(()=>gpsRender.cumulative===0&&gpsRender.heads===0&&gpsRender.trail===0&&gpsRender.curtain===0&&gpsRender.column===0);
  // Both accumulated layers work independently with animation on or off.
  const cumProjection=p.getByLabel('Полупрозрачна проекция на натрупаната следа до DEM',{exact:true});
  const cumTrail=p.getByLabel('Натрупана следа до общото време');
  assert.equal(await cumProjection.isDisabled(),false);assert.equal(await cumTrail.isDisabled(),false);assert.equal(await cumTrail.isChecked(),false);assert.equal(await cumProjection.isChecked(),false);
  assert.equal(await p.evaluate(()=>gpsRender.cumulativeCurtainMeshes),0);
  await cumTrail.check();
  await p.waitForFunction(()=>gpsRender.cumulative===16&&gpsRender.cumulativeInstances===16&&gpsRender.heads===0&&gpsRender.trail===0);
  await cumProjection.check();await p.waitForFunction(()=>gpsRender.cumulativeCurtain===32&&gpsRender.cumulativeCurtainInstances===32&&gpsRender.cumulativeCurtainGrounded&&gpsRender.cumulativeCurtainStatic&&gpsRender.cumulativeCurtainAlpha>0&&gpsRender.cumulativeCurtainAlpha<.15);
  await p.getByLabel('Полупрозрачна проекция до DEM',{exact:true}).uncheck();await p.waitForFunction(()=>gpsRender.curtain===0&&gpsRender.cumulativeCurtain===32);
  await p.getByLabel('Покажи всички GPS точки').uncheck();await p.waitForFunction(()=>gpsRender.points===0&&gpsRender.heads===0&&gpsRender.cumulativeCurtain===32);
  await p.getByLabel('Покажи всички GPS точки').check();
  await p.getByLabel('Полупрозрачна проекция до DEM',{exact:true}).check();
  await p.getByLabel('Връзки между измерени точки (3D)').uncheck();await p.waitForFunction(()=>gpsRender.links===0&&gpsRender.cumulative===16&&gpsRender.cumulativeInstances===16);
  await p.getByLabel('Връзки между измерени точки (3D)').check();await p.waitForFunction(()=>gpsRender.links===1);
  await cumTrail.uncheck();await p.waitForFunction(()=>gpsRender.cumulative===0&&gpsRender.cumulativeCurtain===32);
  await cumTrail.check();await cumProjection.uncheck();await p.waitForFunction(()=>gpsRender.cumulative===16&&gpsRender.cumulativeCurtainMeshes===0);
  await cumProjection.check();await p.getByLabel('Анимирай точки и следи (3D, модел)').uncheck();
  await p.waitForFunction(()=>gpsRender.cumulative===16&&gpsRender.cumulativeCurtain===32&&gpsRender.heads===0);
  await p.getByLabel('Режим на възпроизвеждане').selectOption('gps:120');
  await p.getByRole('button',{name:'Отначало',exact:true}).click();
  // The frame drawn before the click already has the final counters, so wait for
  // the replay clock itself to reach the end ("Повтори") before reading them.
  await p.getByRole('button',{name:'Повтори',exact:true}).waitFor();
  await p.waitForFunction(()=>gpsRender.cumulative===16&&gpsRender.cumulativeCurtain===32&&gpsRender.heads===0&&gpsRender.trail===0);
  await p.getByLabel('Режим на възпроизвеждане').selectOption('gps:1');
  await p.getByLabel('Анимирай точки и следи (3D, модел)').check();
  await p.waitForFunction(()=>gpsRender.cumulative===16&&gpsRender.cumulativeCurtain===32);
  // While the re-enabled animation is running, both histories follow the same time.
  await cumTrail.uncheck();await cumProjection.uncheck();
  await p.getByRole('button',{name:'Отначало',exact:true}).click();await p.waitForFunction(()=>gpsRender.cumulative===0&&gpsRender.heads===1&&gpsRender.headOpacity===1&&gpsRender.cumulativeCurtain===0);
  await p.getByLabel('Анимирай точки и следи (3D, модел)').uncheck();
  await cumProjection.uncheck();await cumTrail.uncheck();await p.waitForFunction(()=>gpsRender.cumulativeCurtainMeshes===0&&gpsRender.heads===0&&gpsRender.trail===0&&gpsRender.curtain===0&&gpsRender.column===0&&gpsRender.links===1);
  await p.getByLabel('Връзки между измерени точки (3D)').uncheck();await p.waitForFunction(()=>gpsRender.links===0&&gpsRender.heads===0&&gpsRender.trail===0&&gpsRender.curtain===0&&gpsRender.column===0);
  await p.getByLabel('Връзки между измерени точки (3D)').check();await p.waitForFunction(()=>gpsRender.links===1);
  await p.getByLabel('GPS източник',{exact:true}).selectOption('kosova');await p.getByLabel('Покажи височини за проверка (само 2D)').check();await p.waitForFunction(()=>gpsRender.points===1&&gpsRender.links===0);
  await p.waitForFunction(()=>document.querySelector('#vePrivateBirdGPS [role=status]').textContent.includes('2 GPS точки'));
  await p.getByLabel('GPS източник',{exact:true}).selectOption('');await p.waitForFunction(()=>gpsRender.points===3);
  await p.getByLabel('AGL от (m)').fill('100');await p.getByLabel('AGL от (m)').press('Tab');await p.waitForFunction(()=>gpsRender.points===2&&gpsRender.links===1);
  await p.getByLabel('AGL от (m)').fill('');await p.getByLabel('AGL от (m)').press('Tab');await p.waitForFunction(()=>gpsRender.points===3);
  assert.deepEqual(await p.evaluate(()=>gpsRender.errors),[]);

  // Private density is generated from filtered links in memory. No remote tile or data requests.
  const kdeId='ve-private-bird-gps-kde',kdeSrc=kdeId+'-image';
  assert.equal(await p.evaluate(id=>!!m.getSource(id),kdeSrc),false);
  await p.getByLabel('Kernel density на траекториите').check();
  await p.waitForFunction(([id,src])=>m.getLayer(id)?.type==='raster'&&m.isSourceLoaded(src),[kdeId,kdeSrc]);
  assert.equal(await p.evaluate(id=>m.getPaintProperty(id,'raster-opacity'),kdeId),.75);
  await p.getByLabel('Непрозрачност на KDE',{exact:true}).evaluate(e=>{e.value='40';e.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.equal(await p.evaluate(id=>m.getPaintProperty(id,'raster-opacity'),kdeId),.4);
  await p.getByLabel('Покажи всички GPS точки').uncheck();await p.waitForFunction(()=>gpsRender.points===0);assert.equal(await p.evaluate(id=>!!m.getLayer(id),kdeId),true);
  await p.getByLabel('Покажи всички GPS точки').check();
  for(const [band,cell] of [['0.25',125],['0.5',250],['1',500]]){await p.getByLabel('KDE изглаждане (σ, km)').selectOption(band);await p.waitForFunction(src=>m.isSourceLoaded(src),kdeSrc);await p.getByText(new RegExp('клетка '+cell+' m')).waitFor();}
  await p.getByLabel('KDE изглаждане (σ, km)').selectOption('10');await p.waitForFunction(src=>m.isSourceLoaded(src),kdeSrc);
  await p.getByLabel('GPS източник',{exact:true}).selectOption('kosova');await p.waitForFunction(id=>!m.getLayer(id),kdeId);
  await p.getByText('Няма проверени връзки за избраните филтри.',{exact:true}).waitFor();
  await p.getByLabel('GPS източник',{exact:true}).selectOption('');await p.waitForFunction(src=>m.isSourceLoaded(src),kdeSrc);
  await p.getByLabel('Kernel density на траекториите').uncheck();await p.waitForFunction(src=>!m.getSource(src),kdeSrc);
  await p.getByLabel('Kernel density на траекториите').check();await p.waitForFunction(src=>m.isSourceLoaded(src),kdeSrc);

  const pk='ve-private-bird-gps-point-kde',pkSrc=pk+'-image';
  assert.equal(await p.evaluate(id=>!!m.getSource(id),pkSrc),false);
  await p.getByLabel('Kernel density на GPS точките по траекториите',{exact:true}).check();
  await p.waitForFunction(([id,src])=>m.getLayer(id)?.type==='raster'&&m.isSourceLoaded(src),[pk,pkSrc]);
  await p.getByText('2 уникални GPS точки · клетка 500 m',{exact:true}).waitFor();
  await p.getByLabel('Непрозрачност на KDE на точки',{exact:true}).evaluate(e=>{e.value='33';e.dispatchEvent(new Event('input',{bubbles:true}));});
  assert.equal(await p.evaluate(id=>m.getPaintProperty(id,'raster-opacity'),pk),.33);
  await p.getByLabel('Полетен режим за KDE на точки').selectOption('active');
  await p.getByText('1 уникални GPS точки · клетка 500 m',{exact:true}).waitFor();
  await p.waitForFunction(src=>m.isSourceLoaded(src),pkSrc);
  await p.getByLabel('Полетен режим за KDE на точки').selectOption('gliding');
  await p.getByText('Няма GPS точки по траекториите за избраните филтри и режим.',{exact:true}).waitFor();
  assert.equal(await p.evaluate(id=>!!m.getSource(id),pkSrc),false);
  assert.equal(await p.evaluate(id=>!!m.getLayer(id),kdeId),true);
  await p.getByLabel('Полетен режим за KDE на точки').selectOption('all');
  await p.getByLabel('KDE на точки изглаждане (σ, km)').selectOption('0.25');
  await p.getByText('2 уникални GPS точки · клетка 125 m',{exact:true}).waitFor();
  await p.waitForFunction(src=>m.isSourceLoaded(src),pkSrc);
  await p.getByLabel('Kernel density на траекториите',{exact:true}).uncheck();
  assert.equal(await p.evaluate(id=>!!m.getLayer(id),pk),true);
  await p.getByLabel('Kernel density на траекториите',{exact:true}).check();
  await p.getByLabel('GPS източник',{exact:true}).selectOption('kosova');
  await p.waitForFunction(src=>!m.getSource(src),pkSrc);
  await p.getByLabel('GPS източник',{exact:true}).selectOption('');
  await p.waitForFunction(src=>m.isSourceLoaded(src),pkSrc);
  assert.equal(await p.getByLabel('KDE 3D — обемна плътност по AGL',{exact:true}).count(),0);
  assert.equal(await p.getByLabel('3D хоризонтално σ',{exact:true}).count(),0);
  await p.evaluate(()=>{wxMode='2d';m.setPitch(0);m.triggerRepaint();});await p.waitForFunction(()=>m.getLayoutProperty('ve-private-bird-gps-footprints-known','visibility')==='visible');
  await p.evaluate(()=>{wxMode='3d';m.setPitch(55);m.setStyle({version:8,sources:{},layers:[{id:'new-bg',type:'background',paint:{'background-color':'#273845'}}]},{diff:false});});
  await p.waitForFunction(()=>m.getLayer('ve-private-bird-gps')&&m.getLayer('ve-private-bird-gps-footprints-known')&&m.getLayoutProperty('ve-private-bird-gps-footprints-known','visibility')==='none');
  await p.waitForFunction(([id,src])=>m.getLayer(id)?.type==='raster'&&m.isSourceLoaded(src),[kdeId,kdeSrc]);
  await p.waitForFunction(src=>m.isSourceLoaded(src),pkSrc);
  assert.equal(await p.getByLabel("KDE 3D — обемна плътност по AGL",{exact:true}).count(),0);assert.deepEqual(await p.evaluate(()=>gpsRender.errors),[]);
  assert.deepEqual(await p.evaluate(()=>mapErrors),[]);
  await p.evaluate(()=>{fixtureToken='';editor.dispose();});await p.waitForFunction(()=>!m.getLayer('ve-private-bird-gps')&&!m.getSource('ve-private-bird-gps-footprints')&&!m.getSource('ve-private-bird-gps-kde-image')&&!m.getSource('ve-private-bird-gps-point-kde-image'));assert.equal(await p.locator('#vePrivateBirdGPS').count(),0);
  assert.equal(api,4);assert.equal(unexpected,0);assert.deepEqual(pageErrors,[]);
  // Separate synthetic archive for a real stop, avoiding any change to the original KDE fixtures.
  const landed=[...gpsRows[1]];landed[7]=125;landed[8]=165;landed[9]=120;landed[10]=5;landed[11]=1;
  const rows=[gpsRows[0],landed,
   ['synthetic-stop-c','rotics',['rotics'],'TEST:tag-a','2000-01-01T10:16:00Z',25.0011,42.0011,300,340,120,180,4,null,'agl_checked'],
   ['synthetic-stop-d','rotics',['rotics'],'TEST:tag-a','2000-01-01T10:17:00Z',25.002,42.002,300,340,120,180,4,null,'agl_checked']];
  const m2={...gpsManifest,summary:{...gpsManifest.summary,unique_points:4,altitude_confirmed:4,agl_points:4,default_3d_points:4,links_3d:2},
   point_files:[gpsPart('gps-points-00.json',rows)],link_files:[gpsPart('gps-links-00.json',[[0,1],[2,3]])],
   model_summary:{models_are_simulated:true,records:2},model_files:[gpsPart('gps-model-00.json',[[0,1,0,0,0,150,[1000,1200]],[2,3,0,0,0,150,[1200,1200]]])]};
  gpsAssets.set('manifest.json',Buffer.from(JSON.stringify(m2)));
  await p.goto(base+'/?gps-test=1&private=1');await p.waitForFunction(()=>window.gpsReady);
  await p.evaluate(()=>{fixtureToken='github_pat_synthetic_fixture';startGps();});
  await p.getByText('GPS на птици · личен 3D слой',{exact:true}).click();
  await p.getByRole('button',{name:'Зареди от частното хранилище'}).click();await p.waitForFunction(()=>gpsRender.points===4&&gpsRender.heads===1);
  await p.getByLabel('Режим на възпроизвеждане').selectOption('gps:1');
  await p.getByRole('button',{name:'Пауза',exact:true}).click();
  const setTime=async v=>p.getByLabel('Общ момент от прелета').evaluate((e,v)=>{e.value=String(v);e.dispatchEvent(new Event('input',{bubbles:true}));},v);
  await setTime(5000);await p.waitForFunction(()=>gpsRender.pulse===36&&gpsRender.heads===1&&gpsRender.trail===0&&gpsRender.curtain===0&&gpsRender.column===0);
  await p.waitForFunction(()=>gpsRender.pulseRadius>100&&gpsRender.pulseRadius<=501);
  const radius=await p.evaluate(()=>gpsRender.pulseRadius);await p.waitForFunction(r=>Math.abs(gpsRender.pulseRadius-r)>30&&gpsRender.pulseRadius<=501,radius);
  await p.evaluate(()=>m.jumpTo({zoom:8,pitch:55}));await p.waitForFunction(()=>gpsRender.pulse===36&&gpsRender.pulseRadius>550);
  await p.evaluate(()=>m.jumpTo({zoom:17,pitch:55}));await p.waitForFunction(()=>gpsRender.pulse===36&&gpsRender.pulseRadius<100);

  await setTime(9700);await p.waitForFunction(()=>gpsRender.pulse===0&&gpsRender.heads===1&&gpsRender.trail>0);
  await p.getByLabel('Режим на възпроизвеждане').selectOption('sync:60');
  await setTime(9990);await p.getByRole('button',{name:'Продължи',exact:true}).click();
  await p.waitForFunction(()=>gpsRender.pulse===0&&gpsRender.heads===1&&gpsRender.headOpacity<.99&&gpsRender.headOpacity>0);
  await p.waitForFunction(()=>gpsRender.pulse===0&&gpsRender.heads===0&&gpsRender.trail===0);
  assert.deepEqual(await p.evaluate(()=>gpsRender.errors),[]);assert.deepEqual(pageErrors,[]);
  console.log('PASS: real WebGL zoom-adaptive 500 m nominal expanding stop ring, no retained trail during a stop, new trail on restart, gradual clean end.');
  console.log('PASS: Real MapLibre + Three.js private GPS (synthetic fixture only), anonymous/shared/no-token routes send no GPS requests, authenticated gzip validated, actual WebGL points, static ribbons, small dots, independently switchable optional history, completed tracks faded, 50 km fade, master point visibility, instanced DEM curtains, optional static accumulated DEM curtain and independent toggles, zoom and theme, filters, visibility/style reset, session removal, private line KDE raster, opacity, bandwidth, filters and style reload, sub-km KDE, independent point KDE + author flight filter, style reload, cleanup, and no volume data requests.');
 }finally{await p.close();}
}
const server=http.createServer((req,res)=>{if(req.url.startsWith('/?')){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(new URL(req.url,'http://127.0.0.1').searchParams.has('gps-test')?gpsHtml:html);}const f={'/maplibre.js':vendor+'/maplibre-gl-4.7.1.js','/maplibre.css':vendor+'/maplibre-gl-4.7.1.css','/three.js':vendor+'/three-0.160.1.min.js','/wind-parcels.js':'wind-parcels.js'}[req.url];if(!f){res.writeHead(404);return res.end();}res.writeHead(200,{'Content-Type':req.url.endsWith('.css')?'text/css':'application/javascript'});res.end(fs.readFileSync(f));});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:1200,height:680}});page.on('pageerror',err=>console.error(err));
  await page.route('https://api.github.com/**',async route=>{const req=route.request(),headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET,POST,OPTIONS','access-control-allow-headers':'authorization,content-type,accept'};if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});let body;
   if(req.url().endsWith('/user'))body={login:OWNER};else if(req.method()==='POST'&&req.url().endsWith('/git/blobs'))body={sha:'66b7952b5620e1b78e0b4962e73e13f1151f6918'};else if(req.method()==='GET'&&req.url().includes('/repos/'+PUBLIC_REPO+'/'))body={sha:'1'.repeat(40)};else if(req.method()==='GET'&&req.url().includes('/repos/'+REPO+'/')){const str='{"type":"FeatureCollection","features":[]}';body={type:'file',size:str.length,sha:'1'.repeat(40),encoding:'base64',content:encode(str)};}else throw Error('Unexpected request in read-only browser fixture: '+req.method());
   return route.fulfill({status:200,headers,contentType:'application/json',body:JSON.stringify(body)});});
  await page.goto('http://127.0.0.1:'+server.address().port+'/?private=1');await page.waitForFunction(()=>window.realReady&&m.isSourceLoaded('ve-ne-cadastre'));
  await page.locator('input[type=password]').fill('github_pat_browser_fixture');await page.getByRole('button',{name:'Отключи редактирането',exact:true}).click();await page.getByText('Правото за запис в личния слой е потвърдено.',{exact:true}).waitFor();assert.equal(await page.locator('#vePrivateBirdGPS').count(),1);
  const pvTick=()=>page.evaluate(()=>{document.querySelector('#veWindParcelsCategory-pv').click();return ['ve-wind-parcels-fill','ve-wind-parcels-line'].map(id=>m.getFilter(id)?.[2]?.[1]);});
  for(const keys of await pvTick())assert.deepEqual(keys,['turbine','substation','prepared','review']);
  for(const keys of await pvTick())assert.deepEqual(keys,['turbine','substation','prepared','pv','review']);
  const click=async(index,shift=false)=>{const pt=await page.evaluate(i=>{const p=m.project([i===1?25:25.008,42]),r=m.getCanvas().getBoundingClientRect();return [p.x+r.left,p.y+r.top];},index);if(shift)await page.keyboard.down('Shift');try{await page.mouse.click(...pt);}finally{if(shift)await page.keyboard.up('Shift');}};
  const expectCount=async(n)=>{await page.getByText(n+' · Избрани кадастрални имоти',{exact:true}).waitFor();assert.equal(await page.locator('.maplibregl-popup').count(),0);assert.ok(await page.evaluate(()=>!!m.getSource('ve-wind-parcels-selection')&&!!m.getLayer('ve-wind-parcels-selection-line')));};
  assert.equal(await page.evaluate(()=>m.boxZoom.isEnabled()),false);await click(1);await expectCount(1);await click(2,true);await expectCount(2);await click(1,true);await expectCount(1);await click(2,true);assert.equal(await page.locator('#veWindBoxResult').count(),0);
  await click(1);await expectCount(1);await click(2,true);await expectCount(2);
  await page.evaluate(()=>m.jumpTo({pitch:45,bearing:20}));await page.waitForFunction(()=>!m.isMoving());await expectCount(2);await click(1,true);await expectCount(1);
  await page.locator('#veWindBoxResult button').filter({hasText:'Режим атрибути'}).click();await click(2);await page.locator('.maplibregl-popup').getByText('Parcel attributes').waitFor();assert.equal(await page.locator('#veWindBoxResult').count(),0);
  await click(2,true);await expectCount(1);await page.keyboard.press('Escape');assert.equal(await page.locator('#veWindBoxResult').count(),0);
  await page.getByRole('button',{name:'Заключи редактирането'}).click();assert.equal(await page.evaluate(()=>m.boxZoom.isEnabled()),true);assert.equal(await page.locator('#veWindClickSelect').count(),0);assert.equal(await page.locator('#vePrivateBirdGPS').count(),0);
  console.log('PASS: real MapLibre 4.7.1 canvas, transparent cadastral fills, plain and Shift clicks, yellow overlay, pitched 3D view, attributes popup and owner-only gesture restoration.');
  await verifyPrivateGps(browser,'http://127.0.0.1:'+server.address().port);
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);server.close();process.exitCode=1;});
