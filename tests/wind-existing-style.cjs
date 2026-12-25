/* Verify independent existing/project wind layers and their shared style in real MapLibre. */
const assert=require("node:assert/strict");
const fs=require("node:fs");
const http=require("node:http");
const path=require("node:path");
const root=path.resolve(__dirname,".."),site=process.argv[2];
const {chromium}=require(site?"playwright-core":"playwright");
const dist=site?path.resolve(site,"vendor"):path.dirname(require.resolve("maplibre-gl"));
const fixture=`<!doctype html><html><meta charset="utf-8"><link rel="stylesheet" href="/maplibre-gl.css"><style>
html,body{height:100%;margin:0}body{display:flex}#panel{width:240px}#map{flex:1}
</style><div id="panel"><div class="phead">Layers</div><section id="veGridPanel">Grid</section></div><div id="map"></div>
<script src="/maplibre-gl.js"></script><script>
window.map=new maplibregl.Map({container:"map",center:[25,42.5],zoom:13,style:{version:8,sources:{},layers:[{id:"background",type:"background",paint:{"background-color":"#eee"}}]}});
window.mapErrors=[];
map.on("error",e=>mapErrors.push(e.error?.message||String(e.error||e)));
const nativeIds=["obs-sym","obs-sym2","obs-3d"];
window.toggleNative=on=>{
 if(!on){
   for(const id of nativeIds.slice().reverse())if(map.getLayer(id))map.removeLayer(id);
   for(const id of ["wxobs","wxobs3d"])if(map.getSource(id))map.removeSource(id);
   return;
 }
 const points=[["mast",[25.01,42.5]]].map(([k,coordinates],id)=>({type:"Feature",id,geometry:{type:"Point",coordinates},properties:{k,h:150,mercator_units_per_metre:maplibregl.MercatorCoordinate.fromLngLat(coordinates).meterInMercatorCoordinateUnits()}}));
 map.addSource("wxobs",{type:"geojson",data:{type:"FeatureCollection",features:points}});
 map.addSource("wxobs3d",{type:"geojson",data:{type:"FeatureCollection",features:[]}});
 map.addLayer({id:"obs-sym",type:"circle",source:"wxobs",minzoom:11,filter:["in",["get","k"],["literal",["turbine","mast"]]],paint:{"circle-radius":4}});
 map.addLayer({id:"obs-sym2",type:"circle",source:"wxobs",minzoom:14,filter:["==",["get","k"],"tower"]});
 map.addLayer({id:"obs-3d",type:"fill-extrusion",source:"wxobs3d",paint:{"fill-extrusion-height":100}});

};
map.on("load",()=>toggleNative(true));
</script><script defer src="/viewshed-core.js"></script><script defer src="/wind-projects.js"></script><script defer src="/thematic-layer-order.js"></script></html>`;
const existingCatalog={type:"FeatureCollection",metadata:{source_date:"2026-12-12",status_verified:false},features:[{type:"Feature",id:"existing-a",geometry:{type:"Point",coordinates:[25,42.5]},properties:{k:"turbine",name:"Тестова съществуваща турбина",height_m:125,height_typical:true}}]};
const inactiveCatalog={type:"FeatureCollection",features:[{type:"Feature",id:"ghost-a",geometry:{type:"Point",coordinates:[25.006,42.5]},properties:{k:"turbine",name:"Тестов фундамент",height_m:125,audit_status:"pad_components"}},{type:"Feature",id:"missing-a",geometry:{type:"Point",coordinates:[24.994,42.5]},properties:{k:"turbine",audit_status:"demolished"}}]};
const catalog={type:"FeatureCollection",projects:[{id:"demo",name:"Тестов проект",color:"#e31a1c",procedure:"test",registry:"https://example.com"}],features:[{type:"Feature",geometry:{type:"Point",coordinates:[25.02,42.5]},properties:{project_id:"demo"}}]};
(async()=>{
 const srv=http.createServer((req,res)=>{
   const u=new URL(req.url,"http://localhost"),name=u.pathname.slice(1);
   if(u.pathname==="/"){res.setHeader("content-type","text/html; charset=utf-8");return res.end(fixture);}
   if(name==="data/wind-existing.geojson"){res.setHeader("content-type","application/json");return res.end(JSON.stringify(existingCatalog));}
   if(name==="data/wind-removed-or-unbuilt.geojson"){res.setHeader("content-type","application/json");return res.end(JSON.stringify(inactiveCatalog));}
   if(name==="data/wind-projects.geojson"){res.setHeader("content-type","application/json");return res.end(JSON.stringify(catalog));}
   const file=/^maplibre-gl\.(js|css)$/.test(name)?path.join(dist,site?name.replace("maplibre-gl","maplibre-gl-4.7.1"):name):
     /^(viewshed-core|wind-projects|thematic-layer-order)\.js$/.test(name)?path.join(root,name):null;
   if(!file||!fs.existsSync(file)){res.writeHead(404);res.end();return;}
   res.setHeader("content-type",name.endsWith(".js")?"text/javascript":"text/css");res.end(fs.readFileSync(file));
 });
 await new Promise(r=>srv.listen(0,"127.0.0.1",r));let browser;
 try{
   browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader"]});
   const page=await browser.newPage({viewport:{width:1200,height:800}}),errors=[];
   page.on("pageerror",e=>errors.push(e.message));
   await page.goto("http://127.0.0.1:"+srv.address().port);
   const detail="ve-wind-existing-turbines-styled",overview="ve-wind-existing-turbines",project="ve-wind-projects-turbines-styled";
   await page.waitForFunction(()=>map.getLayer("ve-wind-existing-turbines-styled")&&map.getLayer("ve-wind-projects-turbines-styled"));
   await page.waitForFunction(()=>map.queryRenderedFeatures({layers:["ve-wind-existing-turbines-styled"]}).length>0);
   const result=await page.evaluate(([detail,overview,project])=>({
     existing:map.getStyle().layers.find(l=>l.id===detail),
     projected:map.getStyle().layers.find(l=>l.id===project),
     dot:map.getStyle().layers.find(l=>l.id===overview),
     projectDot:map.getStyle().layers.find(l=>l.id==="ve-wind-projects-turbines"),
     original:map.queryRenderedFeatures({layers:["obs-sym"]}).map(f=>f.properties.k)
   }),[detail,overview,project]);
   const {"icon-size":existingSize,...existingLayout}=result.existing.layout;
   const {"icon-size":projectSize,...projectLayout}=result.projected.layout;
   assert.deepEqual(existingLayout,projectLayout,"same raster marker and alignment");
   assert.deepEqual(existingSize.slice(0,4),projectSize.slice(0,4),"same zoom interpolation");
   assert.equal(existingSize[5],projectSize[5]);
   for(const i of [4,6]){
     assert.equal(existingSize[i][0],"*");
     assert.equal(projectSize[i][0],"*");
     assert.equal(existingSize[i][1],projectSize[i][1],"common icon scale factor");
     assert.deepEqual(existingSize[i][2],["match",["coalesce",["get","model_profile"],["get","farm_code"],""],"stnikola",90,"kaliakra",61.4,"suvorovo",90,"kardam",88,"nordtank130",21.5,90],"existing RD varies by known park profile, with 90 m fallback");
     assert.equal(projectSize[i][2],172,"project Vestas V172 model RD");
     assert.deepEqual(existingSize[i][3],projectSize[i][3],"common per-metre scaling");
   }
   assert.equal(result.existing.source,"ve-wind-existing");
   assert.equal(result.dot.source,"ve-wind-existing");
   await page.waitForSelector("#panel > #veWindExistingPanel + #veWindInactivePanel + #veWindProjectsPanel");
   assert.match(await page.locator("#veWindExistingPanel summary").textContent(),/в експлоатация/);
   assert.match(await page.locator("#veWindProjectsPanel summary").textContent(),/Проектни/);
   assert.equal(result.existing.minzoom,result.projected.minzoom);
   assert.equal(result.dot.maxzoom,result.projectDot.maxzoom);
   for(const key of ["circle-radius","circle-stroke-width","circle-stroke-color"])assert.deepEqual(result.dot.paint[key],result.projectDot.paint[key]);
   assert.equal(result.dot.paint["circle-opacity"],.95);
   assert.equal(result.existing.paint?.["icon-opacity"]??1,1);
   const ghost="ve-wind-ghost-turbines",ghostDetail="ve-wind-ghost-turbines-styled";
   await page.waitForFunction(()=>map.getLayer("ve-wind-ghost-turbines-styled"));
   assert.deepEqual(await page.evaluate(id=>map.getPaintProperty(id,"circle-opacity"),ghost),["case",["==",["get","audit_status"],"pad_components"],.32,.95]);
   assert.deepEqual(await page.evaluate(id=>map.getPaintProperty(id,"icon-opacity"),ghostDetail),["case",["==",["get","audit_status"],"pad_components"],.38,1]);
   assert.deepEqual(await page.evaluate(id=>map.getFilter(id),ghostDetail),["==",["get","audit_status"],"pad_components"]);
   const missing="ve-wind-demolished-turbines";
   await page.waitForFunction(()=>map.getLayer("ve-wind-demolished-turbines"));
   assert.equal(await page.locator("#veWindInactiveToggle").isChecked(),false);
   assert.equal(await page.evaluate(id=>map.getLayoutProperty(id,"visibility"),missing),"none");
   await page.locator("#veWindInactiveToggle").check();
   assert.equal(await page.evaluate(id=>map.getLayoutProperty(id,"visibility"),missing),"visible");
   await page.waitForFunction(id=>map.queryRenderedFeatures({layers:[id]}).some(f=>f.properties.audit_status==="demolished"),missing);
   await page.waitForFunction(id=>map.queryRenderedFeatures({layers:[id]}).some(f=>f.properties.audit_status==="pad_components"),ghostDetail);
   assert.ok(await page.evaluate(([a,b])=>map.getLayer(a).source===map.getLayer(b).source,[missing,ghost]));
   assert.ok(result.original.includes("mast"));
   assert.ok(!result.original.includes("turbine"),"no duplicate original obstacle symbol");
   // Existing click details must not depend on the grid source.
   await page.evaluate(()=>toggleNative(false));
   assert.equal(await page.evaluate(()=>!!map.getSource("wxobs")),false);
   assert.equal(await page.evaluate(()=>!!map.getLayer("ve-wind-existing-turbines-styled")),true);
   const coords=await page.evaluate(()=>{
     const pt=map.project([25,42.5]),rect=map.getCanvas().getBoundingClientRect();
     return {x:pt.x+rect.left,y:pt.y+rect.top};
   });
   await page.mouse.click(coords.x,coords.y);
   await page.waitForSelector(".ve-wind-turbine-popup");
   assert.match(await page.locator(".ve-wind-turbine-popup").textContent(),/Тестова съществуваща турбина/);
   assert.match(await page.locator(".ve-wind-turbine-popup").textContent(),/125/);
   await page.locator("#veWindExistingToggle").uncheck();
   assert.equal(await page.evaluate(id=>map.getLayoutProperty(id,"visibility"),ghostDetail),"visible");
   assert.equal(await page.evaluate(id=>map.getLayoutProperty(id,"visibility"),missing),"visible");
   assert.equal(await page.evaluate(()=>map.getLayoutProperty("ve-wind-existing-turbines-styled","visibility")),"none");
   assert.equal(await page.evaluate(()=>map.getLayoutProperty("ve-wind-projects-turbines-styled","visibility")),"visible");
   await page.locator("#veWindExistingToggle").check();
   await page.locator("#veWindProjectsToggle").uncheck();
   assert.equal(await page.locator('[data-project="demo"]').isChecked(),false);
   assert.deepEqual(await page.evaluate(()=>map.getFilter("ve-wind-projects-turbines-styled")),["in",["get","project_id"],["literal",[]]]);
   assert.equal(await page.evaluate(()=>map.getLayoutProperty("ve-wind-existing-turbines-styled","visibility")),"visible");
   await page.locator("#veWindProjectsToggle").check();
   assert.equal(await page.locator('[data-project="demo"]').isChecked(),true);
   await page.evaluate(()=>map.jumpTo({zoom:6.5}));
   await page.waitForFunction(()=>map.queryRenderedFeatures({layers:["ve-wind-existing-turbines"]}).length>0);
   assert.equal(await page.evaluate(()=>map.queryRenderedFeatures({layers:["ve-wind-existing-turbines-styled"]}).length),0);
   await page.evaluate(()=>map.addLayer({id:"ve-eso-test",type:"background",paint:{"background-opacity":0}}));
   await page.waitForFunction(()=>{
     const ids=map.getStyle().layers.map(l=>l.id);
     return ids.indexOf("ve-eso-test")<ids.indexOf("ve-wind-existing-turbines")&&ids.indexOf("ve-wind-existing-turbines-styled")<ids.indexOf("ve-wind-projects-turbines");
   });
   await page.evaluate(()=>toggleNative(true));
   assert.equal(await page.evaluate(()=>!!map.getLayer("ve-wind-existing-turbines")),true);
   await page.evaluate(()=>toggleNative(false));
   assert.equal(await page.evaluate(()=>!!map.getLayer("ve-wind-existing-turbines")),true);
   assert.equal(await page.evaluate(()=>!!map.getLayer("ve-wind-projects-turbines")),true);
   await page.evaluate(()=>map.setStyle({version:8,sources:{},layers:[{id:"background2",type:"background"}]},{diff:false}));
   await page.waitForFunction(()=>!!map.getLayer("ve-wind-projects-turbines-styled"));
   await page.waitForFunction(()=>!!map.getLayer("ve-wind-existing-turbines-styled"));
   await page.waitForFunction(()=>!!map.getLayer("ve-wind-demolished-turbines"));
   assert.equal(await page.evaluate(id=>map.getLayoutProperty(id,"visibility"),missing),"visible");
   await page.waitForFunction(()=>!!map.getLayer("ve-wind-ghost-turbines-styled"));
   assert.equal(await page.evaluate(id=>map.getLayoutProperty(id,"visibility"),ghostDetail),"visible");
   assert.deepEqual(await page.evaluate(()=>mapErrors),[]);
   assert.deepEqual(errors,[]);
   console.log("PASS: three independent wind layers, ghost opacity, existing park-specific RD and project Vestas RD 172 m, nationwide overview, grid-independent toggles and clicks, project master toggle and style restoration.");
 }finally{if(browser)await browser.close();srv.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
