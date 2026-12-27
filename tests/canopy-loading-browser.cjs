/* Exercise the actual CHM control with controlled raster and worker events.
 * No generated percentages or network dependencies in the fixture. */
const assert=require("node:assert/strict"),{chromium}=require("playwright-core");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:"no-preference"});
 const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.setContent('<html lang="bg"><body><div id="panel"><div class="phead"></div></div><canvas id="canvas" width="390" height="844"></canvas></body></html>');
 await page.evaluate(()=>{
  const events={},layers={},sources={};let zoom=10,loaded=false;
  window.maplibregl={addProtocol(){}};
  window.wxMode="2d";window.statusCallback=null;window.plans=[];window.retries=0;
  window.map={
   getStyle:()=>({layers:Object.values(layers)}),getSource:id=>sources[id],addSource:(id,o)=>{sources[id]={...o,setTiles(){window.retries++;loaded=false;}}},
   getLayer:id=>layers[id],addLayer:l=>{layers[l.id]=l;},removeLayer:id=>delete layers[id],removeSource:id=>delete sources[id],setLayoutProperty:(id,k,v)=>{layers[id].layout={...layers[id].layout,[k]:v};},setPaintProperty(){},
   getZoom:()=>zoom,getPitch:()=>45,getCenter:()=>({lng:28,lat:43.5}),getCanvas:()=>document.getElementById("canvas"),
   getBounds:()=>({getWest:()=>27.8,getEast:()=>28.2,getSouth:()=>43.3,getNorth:()=>43.7}),unproject:()=>({lng:28,lat:43.5}),isMoving:()=>false,getTerrain:()=>null,
   on:(ev,cb)=>(events[ev]||=[]).push(cb),isSourceLoaded:()=>loaded,
   fire:(ev,id,key)=>{for(const cb of events[ev]||[])cb({sourceId:id,...(key==null?{}:{coord:{key}})});},
   setZoom:z=>{zoom=z;},setLoaded:v=>{loaded=v;}
  };
  window.VECanopyCore={plan:()=>[{key:"a"},{key:"b"},{key:"c"},{key:"d"}]};
  window.veCreateCanopyLandscape=(m,visible,notify)=>{window.statusCallback=notify;return {layer:{id:"ve-chm-3d",type:"custom"},cameraPose:()=>null,setOpacity(){},clear(){},invalidateTerrain(){},setPlan(jobs,force){plans.push({jobs,force});notify({busy:true,total:4,completed:0,errors:0});}}};
 });
 await page.addStyleTag({path:"gis-layer-loading.css"});
 // Actual deferred-script ordering: height control before bridge and generic manager.
 await page.addScriptTag({path:"canopy-height.js"});
 await page.addScriptTag({path:"canopy-loading.js"});
 await page.addScriptTag({path:"gis-layer-loading.js"});
 await page.addScriptTag({path:"thematic-menu-tabs.js"});await page.addStyleTag({path:"thematic-menu-tabs.css"});
 await page.locator("#veThemeAccordion-nature").click();await page.locator("#veChmToggle").check();
 const row=id=>page.locator("#veGISLoad-"+id),pct=id=>row(id).locator(".ve-gis-load-percent").textContent();
 await page.evaluate(()=>{for(let k=1;k<=4;k++)map.fire("sourcedataloading","ve-chm",k);map.fire("sourcedata","ve-chm",1);map.fire("sourcedata","ve-chm",2);});
 assert.equal(await pct("vegetation-raster"),"50%");
 assert.equal(await row("vegetation-raster").locator(".ve-gis-blade").count(),3);
 assert.equal(await row("vegetation-raster").locator(".ve-gis-rotor").evaluate(e=>getComputedStyle(e).animationName),"ve-gis-spin");
 assert.equal(await page.locator("#veChmLoadingNotice").count(),0);
 await page.evaluate(()=>{map.setLoaded(true);map.fire("idle");});assert.equal(await pct("vegetation-raster"),"100%");
 // Enter 3D: actual CHM height-control status callback supplies worker job counts.
 await page.evaluate(()=>{wxMode="3d";map.setZoom(15);map.fire("moveend");});await page.waitForFunction(()=>plans.length>0);
 assert.equal(await row("vegetation-raster").isVisible(),false);assert.equal(await pct("vegetation-3d"),"0%");
 await page.evaluate(()=>statusCallback({busy:true,total:4,completed:3,errors:1}));assert.equal(await pct("vegetation-3d"),"50%");
 await page.evaluate(()=>statusCallback({busy:false,total:4,completed:4,errors:1,positive:40,crowns:10,classified:5,source:"10m"}));
 assert.equal(await row("vegetation-3d").getAttribute("data-state"),"error");
 await page.evaluate(()=>document.documentElement.lang="en");
 assert.equal(await row("vegetation-3d").locator(".ve-gis-load-title").textContent(),"3D vegetation");
 assert.equal(await row("vegetation-3d").locator(".ve-gis-load-note").textContent(),"3D tiles unavailable: 1.");
 await row("vegetation-3d").locator("button").click();assert.equal(await page.evaluate(()=>plans.at(-1).force),true);
 await page.evaluate(()=>statusCallback({busy:true,total:4,completed:2,errors:0}));assert.equal(await pct("vegetation-3d"),"50%");
 await page.evaluate(()=>statusCallback({busy:false,total:4,completed:4,errors:0,positive:40,crowns:10,classified:5,source:"10m"}));assert.equal(await pct("vegetation-3d"),"100%");
 // Optional raster is independently loaded alongside the 3D model.
 await page.locator("#veChmRaster3d").check();await page.evaluate(()=>{map.setLoaded(false);map.fire("sourcedataloading","ve-chm",9);map.fire("sourcedataloading","ve-chm",10);map.fire("sourcedata","ve-chm",9);});
 assert.equal(await pct("vegetation-raster"),"50%");
 await page.evaluate(()=>map.fire("error","ve-chm"));assert.equal(await row("vegetation-raster").getAttribute("data-state"),"error");
 await row("vegetation-raster").locator("button").click();assert.equal(await page.evaluate(()=>retries),1);
 await page.locator("#veChmToggle").uncheck();assert.equal(await row("vegetation-raster").isVisible(),false);assert.equal(await row("vegetation-3d").isVisible(),false);
 assert.deepEqual(errors,[]);
 console.log("PASS CHM control: real event-based raster and actual worker progress callback, 0–100%, independent 2D/3D cards, errors/retries, cancellation, rotor and bilingual labels.");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
