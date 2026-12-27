/* Integration regression on the generated Via Eolica index and its own
   existing/project turbine catalogs and actual 3D assets. The CHM and local
   terrain fixtures are unmodified real geographic sample values (see README).
   Unrelated external basemap/data calls are stubbed only inside this test. */
const assert=require("node:assert/strict");
const fs=require("node:fs");
const http=require("node:http");
const path=require("node:path");
const { chromium }=require("playwright-core");
const root=path.resolve(process.argv[2]||"_site");
const fixtureRoot=path.join(__dirname,"fixtures");
const chm=fs.readFileSync(path.join(fixtureRoot,"chm-kavarna-clip.tif"));
const dem=fs.readFileSync(path.join(fixtureRoot,"terrain-13-4743-2997.png"));
const mime={".html":"text/html; charset=utf-8",".js":"application/javascript",".mjs":"application/javascript",".css":"text/css",".json":"application/json",".geojson":"application/json",".png":"image/png",".webp":"image/webp",".tif":"image/tiff",".svg":"image/svg+xml",".pmtiles":"application/octet-stream"};
function sendFile(req,res,file){
 const size=fs.statSync(file).size;
 const m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||"");
 res.setHeader("Content-Type",mime[path.extname(file)]||"application/octet-stream");
 res.setHeader("Accept-Ranges","bytes");
 if(m){
   const start=+m[1],end=Math.min(size-1,m[2]?+m[2]:size-1);
   if(start>=size||end<start){res.writeHead(416,{"Content-Range":"bytes */"+size});return res.end();}
   res.writeHead(206,{"Content-Range":`bytes ${start}-${end}/${size}`,"Content-Length":end-start+1});
   fs.createReadStream(file,{start,end}).pipe(res);
 }else{
   res.setHeader("Content-Length",size);fs.createReadStream(file).pipe(res);
 }
}
const server=http.createServer((req,res)=>{
 let pathname=new URL(req.url,"http://127.0.0.1").pathname;
 if(pathname==="/")pathname="/index.html";
 if(pathname==="/__empty.pbf"){res.writeHead(200,{"content-type":"application/x-protobuf"});return res.end();}
 const file=path.resolve(root,"."+pathname);
 if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
 sendFile(req,res,file);
});
function responseRange(route,buf,type){
 const range=route.request().headers().range;
 const m=/^bytes=(\d+)-(\d*)$/.exec(range||"");
 const headers={"content-type":type,"access-control-allow-origin":"*","access-control-expose-headers":"*","accept-ranges":"bytes"};
 if(m){
   const start=+m[1],end=Math.min(buf.length-1,m[2]?+m[2]:buf.length-1);
   if(start>=buf.length)return route.fulfill({status:416,headers:{...headers,"content-range":"bytes */"+buf.length}});
   return route.fulfill({status:206,headers:{...headers,"content-range":`bytes ${start}-${end}/${buf.length}`,"content-length":String(end-start+1)},body:buf.subarray(start,end+1)});
 }
 return route.fulfill({status:200,headers,body:buf});
}
(async()=>{
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  const base="http://127.0.0.1:"+server.address().port;
  const page=await browser.newPage({viewport:{width:430,height:800},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  const errors=[];page.on("pageerror",e=>{errors.push(e.message);console.error("VIA PAGE ERROR:",e.message);});
  let actualChmReads=0,actualDemReads=0,actualCadQueries=0;
  // Neutral, tiny local service substitutions prevent failures of unrelated
  // public endpoints from obscuring camera behavior. All Via Eolica files
  // are served from the actual generated site.
  const neutral=await page.evaluate(()=>{
    let c=document.createElement("canvas");c.width=c.height=256;
    let x=c.getContext("2d");x.fillStyle="#ecebd8";x.fillRect(0,0,256,256);
    return c.toDataURL("image/png").split(",")[1];
  });
  const flat=await page.evaluate(()=>{
    let c=document.createElement("canvas");c.width=c.height=256;
    let x=c.getContext("2d");x.fillStyle="rgb(128,0,0)";x.fillRect(0,0,256,256);
    return c.toDataURL("image/png").split(",")[1];
  });
  const routeHandler=route=>{
    const url=route.request().url();
    if(url.startsWith(base))return route.continue();
    if(url.startsWith("https://inspire.cadastre.bg/arcgis/services/Cadastral_Parcel/MapServer/WmsServer")){
      const q=new URL(url).searchParams;
      if(q.get("REQUEST")==="GetFeatureInfo"){
        actualCadQueries++;
        assert.equal(q.get("QUERY_LAYERS"),"0");
        assert.equal(q.get("INFO_FORMAT"),"application/geo+json");
        return route.fulfill({status:200,contentType:"application/geo+json",headers:{"access-control-allow-origin":"*"},body:JSON.stringify({type:"FeatureCollection",features:[{type:"Feature",geometry:null,properties:{nationalCadastralReference:"07257.51.227",areaValue:"595902",areaValue_uom:"m2",validFrom:"2/19/2008",beginLifespanVersion:"2/10/2017 3:05:01 PM",validTo:"Null"}}]})});
      }
      return responseRange(route,Buffer.from(neutral,"base64"),"image/png");
    }
    if(url.startsWith("https://data.source.coop/tge-labs/meta-chm-v2/chm/1203230220.tif")){
      actualChmReads++;return responseRange(route,chm,"image/tiff");
    }
    if(url.includes("elevation-tiles-prod/terrarium/13/4743/2997.png")){
      actualDemReads++;return responseRange(route,dem,"image/png");
    }
    if(url.includes("elevation-tiles-prod/terrarium/"))return responseRange(route,Buffer.from(flat,"base64"),"image/png");
    if(url.startsWith("https://tiles.openfreemap.org/planet")&&!url.endsWith(".pbf"))
      return route.fulfill({json:{tilejson:"2.2.0",tiles:[base+"/__empty.pbf"],minzoom:0,maxzoom:14,vector_layers:[]}});
    if(/tile\.openstreetmap\.org|arcgisonline\.com\/ArcGIS\/rest\/services/.test(url)&&!url.includes("ImageServer"))
      return responseRange(route,Buffer.from(neutral,"base64"),"image/png");
    if(url.endsWith(".pbf"))return route.fulfill({body:Buffer.alloc(0),contentType:"application/x-protobuf"});
    return route.abort();
  };
  await page.context().route("**/*",routeHandler);
  await page.goto(base+"/#43.4/28.45/17",{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>window.map&&map.loaded()&&window.THREE&&window.GeoTIFF&&document.getElementById("veWindExistingToggle")&&document.getElementById("veChmToggle"),undefined,{timeout:45000});
  await page.waitForFunction(()=>document.getElementById("cadToggle")&&window.veCadastreHandleClick,undefined,{timeout:15000});
  await page.evaluate(()=>{
    map.jumpTo({center:[28.45,43.4],zoom:18,pitch:0});
    const cb=document.getElementById("cadToggle");cb.checked=true;cb.dispatchEvent(new Event("change",{bubbles:true}));
  });
  await page.waitForFunction(()=>map.getLayer("via-cadastre"));
  await page.evaluate(()=>{
    const lngLat=new maplibregl.LngLat(28.45013,43.40017);
    map.fire("click",{lngLat,point:map.project(lngLat),originalEvent:new MouseEvent("click")});
  });
  await page.waitForFunction(()=>document.querySelector(".ve-cadastre-popup")?.textContent.includes("07257.51.227"),undefined,{timeout:15000});
  const cadText=await page.locator(".ve-cadastre-popup").innerText();
  assert.ok(cadText.replace(/\s/g,"").includes("595902м²")&&!cadText.includes("Null")&&actualCadQueries>0);
  await page.evaluate(()=>document.getElementById("langbtn").click());
  await page.waitForFunction(()=>document.documentElement.lang==="en"&&document.querySelector(".ve-cadastre-popup")?.textContent.includes("Land parcel")&&document.getElementById("veWindExistingPanel")?.textContent.includes("Existing wind turbines")&&document.getElementById("veChmPanel")?.textContent.includes("VEGETATION HEIGHT"),undefined,{timeout:15000});
  assert.ok((await page.locator(".ve-cadastre-popup").innerText()).replace(/\s/g,"").includes("595902m²"));
  assert.equal(await page.locator("#cadToggle").isChecked(),true);
  await page.evaluate(()=>document.getElementById("langbtn").click());
  await page.waitForFunction(()=>document.documentElement.lang==="bg"&&document.querySelector(".ve-cadastre-popup")?.textContent.includes("Поземлен имот")&&document.getElementById("veWindExistingPanel")?.textContent.includes("Съществуващи ветрогенератори"),undefined,{timeout:15000});
  console.log("PASS Bulgarian and English controls and parcel popup; layer selection and parcel area preserved");
  await page.evaluate(()=>{
    const ids=["wxnat-line","wxnat-t-line","wxnat-t-part","wxnat-t-ban"];
    window.integrationBoundaryAdded=[];
    map.addSource("ve-test-protected",{type:"geojson",data:{type:"Feature",properties:{},geometry:{type:"Polygon",coordinates:[[[28.449,43.399],[28.451,43.399],[28.451,43.401],[28.449,43.401],[28.449,43.399]]]}}});
    for(const id of ids)if(!map.getLayer(id)){map.addLayer({id,type:"line",source:"ve-test-protected",paint:{"line-color":"#ff0000","line-width":2}});integrationBoundaryAdded.push(id);}
    map.addLayer({id:"ve-test-late-fill",type:"fill",source:"ve-test-protected",paint:{"fill-color":"#00ff00"}});
  });
  await page.waitForFunction(()=>map.getStyle().layers.slice(-4).map(x=>x.id).join(",")==="wxnat-line,wxnat-t-line,wxnat-t-part,wxnat-t-ban",undefined,{timeout:15000});
  await page.evaluate(()=>{
    const cb=document.getElementById("cadToggle");cb.checked=false;cb.dispatchEvent(new Event("change",{bubbles:true}));
    map.removeLayer("ve-test-late-fill");
    for(const id of integrationBoundaryAdded)map.removeLayer(id);
    map.removeSource("ve-test-protected");
  });
  assert.equal(await page.locator(".ve-cadastre-popup").count(),0);
  console.log("PASS real Via Eolica cadastral metadata popup and topmost protected outlines");
  const projectCatalog=JSON.parse(fs.readFileSync(path.join(root,"data/wind-projects.geojson"),"utf8"));
  await page.waitForFunction(()=>map.getLayer("ve-wind-projects-turbines")&&document.getElementById("veWindProjectsToggle")&&!document.getElementById("veWindProjectsToggle").disabled,undefined,{timeout:15000});
  const projectToggleBefore=await page.evaluate(()=>{
    const cb=document.getElementById("veWindProjectsToggle"),was=cb.checked;
    cb.checked=true;cb.dispatchEvent(new Event("change",{bubbles:true}));return was;
  });
  for(const project of projectCatalog.projects){
    const coordinates=projectCatalog.features.find(f=>f.properties.project_id===project.id).geometry.coordinates;
    await page.evaluate(c=>map.jumpTo({center:c,zoom:12,pitch:0}),coordinates);
    await page.waitForFunction(({coordinates,id})=>map.queryRenderedFeatures(map.project(coordinates),{layers:["ve-wind-projects-turbines"]}).some(f=>f.properties.project_id===id),{coordinates,id:project.id},{timeout:20000});
    await page.evaluate(c=>{
      const lngLat=new maplibregl.LngLat(...c);
      map.fire("click",{lngLat,point:map.project(lngLat),originalEvent:new MouseEvent("click")});
    },coordinates);
    const popup=page.locator(".ve-wind-turbine-popup");
    await popup.waitFor();
    assert.ok((await popup.innerText()).includes(project.name));
    const links=await popup.locator("a").evaluateAll(as=>as.map(a=>({href:a.href,target:a.target,text:a.textContent})));
    const documentUrl=project.decision||project.announcement;
    assert.ok(documentUrl&&links.some(a=>a.href===documentUrl&&a.target==="_blank"),"verified official alternative for "+project.id);
    assert.ok(links.some(a=>a.href===project.registry&&a.target==="_blank"),"original registry link retained");
    if(project.announcement)assert.ok(links.some(a=>a.href===project.announcement&&a.text.includes("съобщение")));
    if(project.notice)assert.ok(links.some(a=>a.href===project.notice));
    await popup.locator("..").locator(".maplibregl-popup-close-button").evaluateAll(buttons=>buttons.forEach(b=>b.click()));
  }
  await page.evaluate(was=>{
    const cb=document.getElementById("veWindProjectsToggle");cb.checked=was;cb.dispatchEvent(new Event("change",{bubbles:true}));
  },projectToggleBefore);
  console.log("PASS all four actual turbine popups retain registry links and verified alternative official documents");
  await page.evaluate(()=>{
    window.integrationDraws={plants:0,crowns:0,lods:{near:0,mid:0,far:0},surfaces:0,turbines:0,shadows:0,lights:0,stars:0,yaw:null,wideTower:0};
    // Controlled visual regression; actual solar computations are separately
    // tested for seasons and negative elevation. No fake production data.
    const realState=window.veSolarScene.state;
    window.veSolarScene.state=(m)=>realState(m,new Date("2026-06-21T10:00:00Z"));
    window.veWeather120=()=>({direction:90,speed:8});
    const originalPlan=window.VECanopyCore.plan;window.integrationPlans=[];
    window.VECanopyCore.plan=function(...args){
      const jobs=originalPlan(...args);window.integrationPlans.push({zoom:map.getZoom(),pitch:map.getPitch(),pose:args[6],tiers:jobs.map(j=>j.lod)});
      return jobs;
    };
    const R=THREE.WebGLRenderer;
    THREE.WebGLRenderer=function(...args){
      const r=new R(...args),draw=r.render.bind(r);
      r.render=function(scene,camera){
        scene.traverse(m=>{
          if(m.userData?.veCanopyRole==="surface"&&m.visible){integrationDraws.surfaces=Math.max(integrationDraws.surfaces,m.geometry.index.count/3);integrationDraws.plants=Math.max(integrationDraws.plants,m.userData.positive);}
          if(m.isPoints&&m.visible&&m.geometry.attributes.brightness)integrationDraws.stars=Math.max(integrationDraws.stars,m.geometry.attributes.position.count);
          if(m.isPoints&&m.visible&&m.material?.uniforms?.pulse)integrationDraws.lights=Math.max(integrationDraws.lights,m.geometry.drawRange.count);
          if(m.userData?.veTurbineShadowTerrain&&m.visible)integrationDraws.shadows=Math.max(integrationDraws.shadows,m.geometry.index.count/3);
          if(!m.isInstancedMesh||!m.count||!m.visible)return;
          if(m.material?.isMeshPhongMaterial){
            if(integrationDraws.yaw===null&&(m.geometry.attributes.position.count===2267||m.geometry.attributes.position.count===2387)){const a=new THREE.Matrix4();m.getMatrixAt(0,a);integrationDraws.yaw=Math.atan2(a.elements[1],a.elements[0]);}
            integrationDraws.turbines=Math.max(integrationDraws.turbines,m.count);
            const p=m.geometry.attributes.position;
            if(p.count===2387&&p.getX(2153)>3.4&&p.getX(2153)<3.6)
              integrationDraws.wideTower=Math.max(integrationDraws.wideTower,m.count);
          }
          if(m.userData?.veCanopyRole==="crowns"){integrationDraws.crowns=Math.max(integrationDraws.crowns,m.count);integrationDraws.plants=Math.max(integrationDraws.plants,m.count);const lod=m.userData.veCanopyLOD;integrationDraws.lods[lod]=Math.max(integrationDraws.lods[lod]||0,m.count);}
        });
        return draw(scene,camera);
      };return r;
    };THREE.WebGLRenderer.prototype=R.prototype;
    window.wxSetMode("3d");
    map.jumpTo({center:[28.45,43.4],zoom:17,pitch:40,bearing:0});
    if(document.querySelector('script[src*="camera-look.js"]'))throw Error("Experimental camera still loaded");
    if(map.getMaxPitch()!==80)throw Error("Original pitch limit was not restored");
    window.loadingSeen=false;
    new MutationObserver(()=>{const row=document.getElementById("veGISLoad-vegetation-3d");if(row&&!row.hidden&&row.dataset.state==="work")loadingSeen=true;}).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:["hidden","data-state"]});
    const cb=document.getElementById("veChmToggle");cb.checked=true;cb.dispatchEvent(new Event("change",{bubbles:true}));
  });
  await page.waitForFunction(()=>map.getTerrain()&&map.getLayer("ve-wind-turbines-3d")&&map.getLayer("ve-chm-3d")&&integrationDraws.plants>0&&integrationDraws.surfaces>0&&integrationDraws.crowns>0&&integrationDraws.turbines>0,undefined,{timeout:60000});
  await page.waitForFunction(()=>integrationDraws.wideTower>0,undefined,{timeout:15000});
  const scale=await page.evaluate(()=>{
    const c=map.getCenter(),base=maplibregl.MercatorCoordinate.fromLngLat(c,0);
    const top=maplibregl.MercatorCoordinate.fromLngLat(c,100);
    const east=new maplibregl.MercatorCoordinate(base.x+top.z-base.z,base.y,base.z).toLngLat();
    return {terrain:map.getTerrain().exaggeration,horizontal:c.distanceTo(east)};
  });
  assert.equal(scale.terrain,1);
  assert.ok(Math.abs(scale.horizontal-100)<.1,"horizontal and vertical map metre units agree");
  assert.ok(await page.evaluate(()=>loadingSeen),"restored layer loading notice was displayed");
  assert.ok(actualChmReads>0&&actualDemReads>0,"real CHM and local DEM fixtures must be used");
  const counts=await page.evaluate(()=>integrationDraws);
  console.log("PASS full Via Eolica actual catalog/geometry and CHM/DEM fixtures rendered",JSON.stringify(counts));
  assert.ok(counts.shadows>0,"terrain-conforming cast-shadow receivers rendered");
  assert.ok(Math.abs(counts.yaw-Math.PI/2)<.01,"nacelle faces wind FROM east");
  const themeBefore=await page.evaluate(()=>document.documentElement.dataset.theme);
  const basePaintBefore=await page.evaluate(()=>["raster-brightness-max","raster-saturation"].map(p=>map.getPaintProperty("sat",p)));
  await page.evaluate(()=>document.querySelector('#veSceneOverride button[data-scene="night"]').click());
  await page.waitForFunction(()=>integrationDraws.lights>0&&integrationDraws.stars===2600&&document.getElementById("veSunnySky")?.dataset.night==="true"&&map.getPaintProperty("sat","raster-brightness-max")===.28,undefined,{timeout:15000});
  await page.evaluate(()=>document.querySelector('#veSceneOverride button[data-scene="day"]').click());
  await page.waitForFunction(()=>document.getElementById("veSunnySky")?.dataset.night==="false");
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),themeBefore);
  assert.deepEqual(await page.evaluate(()=>["raster-brightness-max","raster-saturation"].map(p=>map.getPaintProperty("sat",p))),basePaintBefore);
  await page.evaluate(()=>document.querySelector('#veSceneOverride button[data-scene="day"]').click());
  assert.equal(await page.evaluate(()=>veSolarScene.state(map).mode),"auto");
  console.log("PASS real WebGL shadow meshes, wind yaw, red night lights and star dome");
  await page.evaluate(()=>{
    window.lifecycle={start:0,move:0,end:0};
    map.on("movestart",()=>lifecycle.start++);
    map.on("move",()=>lifecycle.move++);
    map.on("moveend",()=>lifecycle.end++);
  });
  const cdp=await page.context().newCDPSession(page);
  async function pose(){return page.evaluate(()=>({p:map.getPitch(),z:map.getZoom(),b:map.getBearing(),c:map.getCenter().toArray()}));}
  async function idle(){await page.waitForFunction(()=>!map.isMoving(),undefined,{timeout:20000});}
  async function touch(from,to){
    const pts=positions=>positions.map(([x,y],id)=>({x,y,id,radiusX:2,radiusY:2,force:1}));
    await cdp.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:pts(from)});
    for(let i=1;i<=12;i++){
      await cdp.send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:pts(from.map(([x,y],j)=>[x+(to[j][0]-x)*i/12,y+(to[j][1]-y)*i/12]))});
      await new Promise(r=>setTimeout(r,25));
    }
    await cdp.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
    await idle();
  }
  let p=await pose();
  await touch([[165,455],[265,455]],[[115,455],[315,455]]);
  let q=await pose();
  assert.ok(q.z>p.z+.2&&Math.abs(q.p-p.p)<1,"normal pinch on the real app");
  p=q;await touch([[115,455],[315,455]],[[165,455],[265,455]]);
  q=await pose();assert.ok(q.z<p.z-.2);
  p=q;await touch([[195,470]],[[265,480]]);
  q=await pose();assert.ok(Math.hypot(q.c[0]-p.c[0],q.c[1]-p.c[1])>1e-6);
  // The approved release used native MapLibre 4.7.1 gestures and a safe
  // maximum tilt of 80 degrees; do not reintroduce a free-eye controller.
  await page.evaluate(()=>{map.jumpTo({pitch:40});window.lifecycle={start:0,move:0,end:0};});
  await touch([[165,640],[265,640]],[[165,510],[265,510]]);
  q=await pose();assert.ok(q.p>50&&q.p<=80,"native upward tilt: "+JSON.stringify(q));
  const events=await page.evaluate(()=>lifecycle);
  assert.ok(events.move>=1&&events.end<=2,"native tilt lifecycle: "+JSON.stringify(events));
  console.log("PASS restored native upward tilt",JSON.stringify({pitch:q.p,events}));
  const highPitch=q.p;
  await touch([[165,410],[265,410]],[[165,530],[265,530]]);
  q=await pose();assert.ok(q.p<highPitch-5,"same two fingers lower the camera");
  assert.ok(await page.evaluate(()=>map.dragPan.isEnabled()&&map.dragRotate.isEnabled()&&map.scrollZoom.isEnabled()&&map.touchPitch.isEnabled()&&map.touchZoomRotate.isEnabled()));
  assert.deepEqual(errors,[]);
  console.log("PASS restored generated page mobile pan, pinch both directions and tilt; real vegetation models drawn");
  // Deliberately move the camera to middle and distant viewing distances.
  // Wait for actual instanced crowns (not just the contour skin) at each.
  await page.evaluate(()=>map.jumpTo({center:[28.45,43.4],zoom:15.5,pitch:30,bearing:0}));
  await page.waitForFunction(()=>integrationDraws.lods.mid>0,undefined,{timeout:60000});
  await page.evaluate(()=>map.jumpTo({center:[28.45,43.4],zoom:14,pitch:20,bearing:0}));
  await page.waitForFunction(()=>integrationDraws.lods.far>0,undefined,{timeout:60000});
  const distances=await page.evaluate(()=>({lods:integrationDraws.lods,pose:integrationPlans.at(-1)?.pose,tiers:integrationPlans.at(-1)?.tiers}));
  assert.ok(distances.pose&&Number.isFinite(distances.pose.z)&&distances.pose.focal>100);
  assert.ok(distances.lods.near&&distances.lods.mid&&distances.lods.far);
  console.log("PASS real CHM crowns in all three distance tiers",JSON.stringify(distances));
  await page.close();

  const desktop=await browser.newPage({viewport:{width:1100,height:740}});
  desktop.on("pageerror",e=>{errors.push(e.message);console.error("DESKTOP PAGE ERROR:",e.message);});
  await desktop.context().route("**/*",routeHandler);
  await desktop.goto(base+"/#43.4/28.45/17",{waitUntil:"domcontentloaded"});
  await desktop.waitForFunction(()=>window.map&&map.loaded()&&window.THREE,undefined,{timeout:45000});
  await desktop.evaluate(()=>{window.wxSetMode("3d");map.jumpTo({center:[28.45,43.4],zoom:16.5,pitch:40,bearing:0});});
  await desktop.waitForFunction(()=>map.getTerrain()&&!map.isMoving(),undefined,{timeout:20000});
  const get=()=>desktop.evaluate(()=>({p:map.getPitch(),z:map.getZoom(),b:map.getBearing()}));
  let a=await get();
  await desktop.mouse.move(550,400);await desktop.mouse.wheel(0,-180);
  await desktop.waitForFunction(z=>map.getZoom()>z+.1,a.z,{timeout:20000});
  await desktop.waitForFunction(()=>!map.isMoving(),undefined,{timeout:20000});
  a=await get();
  await desktop.mouse.wheel(0,180);
  await desktop.waitForFunction(z=>map.getZoom()<z-.1,a.z,{timeout:20000});
  await desktop.waitForFunction(()=>!map.isMoving(),undefined,{timeout:20000});
  a=await get();
  await desktop.mouse.move(560,440);await desktop.mouse.down({button:"right"});
  await desktop.mouse.move(590,345,{steps:10});await desktop.mouse.up({button:"right"});
  await desktop.waitForFunction(()=>!map.isMoving(),undefined,{timeout:20000});
  const end=await get();
  assert.ok(end.p>a.p&&end.p<=80,"native mouse tilt: "+JSON.stringify({a,end}));
  assert.deepEqual(errors,[]);
  console.log("PASS restored desktop native mouse wheel both directions and right drag");
  // Actual generated app -> share button -> independent mobile browser
  // context, with deliberately conflicting local settings and a reload.
  await desktop.waitForFunction(()=>window.veShareSnapshot&&window.veShareCurrent&&window.VeShareCodec&&document.getElementById("veWindExistingToggle")&&document.querySelector("#veWindProjectsPanel input[data-project]")&&document.getElementById("cadToggle"),undefined,{timeout:45000});
  const sent=await desktop.evaluate(()=>{
    window.wxSetMode("3d");window.wxApplyBasemap("sat");window.veSolarScene.setMode("night");
    const set=(el,value)=>{el.checked=value;el.dispatchEvent(new Event("change",{bubbles:true}));};
    set(document.getElementById("veWindExistingToggle"),false);set(document.getElementById("cadToggle"),true);
    const projects=[...document.querySelectorAll("#veWindProjectsPanel input[data-project]")];for(const [i,p] of projects.entries())set(p,i===0);
    map.jumpTo({center:[28.45,43.4],zoom:16.125,pitch:57.375,bearing:-31.625});
    return {project:projects[0].dataset.project};
  });
  await desktop.waitForFunction(()=>map.getTerrain()&&!map.isMoving(),undefined,{timeout:20000});
  // At this build stage the workflow has not yet moved the native tools
  // into the upper-right menu. Exercise its real share button either way.
  await desktop.evaluate(()=>document.getElementById("sharebtn").click());
  const link=await desktop.locator("#veShareUrl").inputValue();
  const record=await desktop.evaluate(url=>VeShareCodec.read(new URL(url)).record,link);
  assert(record&&record.st.mode==="3d"&&record.st.basemap==="sat"&&record.ve.scene==="night");
  assert(record.ve.controls.some(([key,val])=>key.endsWith("project:"+sent.project)&&val===1));
  assert.equal(await desktop.url(),link);
  const recipient=await browser.newPage({viewport:{width:430,height:800},deviceScaleFactor:1,isMobile:true,hasTouch:true});
  recipient.on("pageerror",e=>{errors.push(e.message);console.error("RECIPIENT PAGE ERROR:",e.message);});
  await recipient.context().route("**/*",routeHandler);
  await recipient.addInitScript(()=>{localStorage.setItem("settings",JSON.stringify({mode:"2d",basemap:"osm",pitch:0,bearing:0}));localStorage.setItem("veSceneOverride","day");});
  const checkRecipient=async()=>{
    await recipient.waitForFunction(({project,record})=>{
      const q=window.map&&map.getCenter(),c=record.ve.camera;
      const selected=[...document.querySelectorAll("#veWindProjectsPanel input[data-project]")].filter(x=>x.checked).map(x=>x.dataset.project);
      return window.ST?.shared&&window.wxMode==="3d"&&ST.get("basemap")==="sat"&&window.veSolarScene?.getMode()==="night"&&document.getElementById("veWindExistingToggle")?.checked===false&&document.getElementById("cadToggle")?.checked===true&&selected.length===1&&selected[0]===project&&q&&Math.abs(q.lng-c[0])<0.00005&&Math.abs(q.lat-c[1])<0.00005&&Math.abs(map.getZoom()-c[2])<0.05&&Math.abs(map.getPitch()-c[3])<0.1&&Math.abs(map.getBearing()-c[4])<0.1;
    },{project:sent.project,record},{timeout:65000});
    assert.equal(await recipient.url(),link);
    assert.equal(await recipient.evaluate(()=>localStorage.getItem("veSceneOverride")),"day");
  };
  await recipient.goto(link,{waitUntil:"domcontentloaded"});await checkRecipient();
  await recipient.evaluate(()=>map.jumpTo({zoom:map.getZoom()+0.5}));
  assert.equal(await recipient.url(),link,"moving the map must not strip the portable URL");
  await recipient.reload({waitUntil:"domcontentloaded"});await checkRecipient();
  await recipient.close();assert.deepEqual(errors,[]);
  console.log("PASS actual shared-view URL copied from tools, opened on independent mobile context with conflicting preferences, retained on movement and restored again after reload.");
  await desktop.close();
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
})().catch(err=>{console.error(err);process.exit(1);});
