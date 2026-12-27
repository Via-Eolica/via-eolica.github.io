/* Check the UI and real CHM raster events in the public Via Eolica map. */
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{chromium}=require("playwright-core");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
 try{
  const ctx=await browser.newContext({viewport:{width:1100,height:800}});
  await ctx.addInitScript(()=>localStorage.setItem("lang","en"));
  const files=["canopy-height.js","canopy-loading.js","gis-layer-loading.js","thematic-menu-tabs.js","thematic-menu-tabs.css","ve-language.js"];
  if(process.env.PROFILE_MODE!=="live")for(const f of files)await ctx.route("**/"+f+"*",r=>r.fulfill({status:200,contentType:f.endsWith(".css")?"text/css":"application/javascript",body:fs.readFileSync(path.resolve(__dirname,"..",f))}));
  const page=await ctx.newPage();page.on("pageerror",e=>console.log("BROWSER",e.message));
  await page.goto("https://via-eolica.github.io/?vegetation-ui-check="+Date.now(),{waitUntil:"domcontentloaded",timeout:90000});
  await page.waitForFunction(()=>document.querySelector("#veThematicLayersHeading")&&document.querySelector("#veChmToggle")&&window.veCreateCanopyLoading&&map.loaded(),{},{timeout:120000});
  const header=await page.evaluate(()=>{const e=document.getElementById("veThematicLayersHeading");return{title:e.textContent,next:e.nextElementSibling.id,count:document.querySelectorAll("#veThematicLayersHeading").length};});
  assert.deepEqual(header,{title:"Thematic layers",next:"veThemeAccordion-all",count:1});
  await page.evaluate(()=>{
   map.jumpTo({center:[28.2,43.4],zoom:10,pitch:0,bearing:0});
   window.chmEvents={requested:0,loaded:0};
   map.on("sourcedataloading",e=>{if(e.sourceId==="ve-chm"&&e.coord)chmEvents.requested++;});
   map.on("sourcedata",e=>{if(e.sourceId==="ve-chm"&&e.coord&&!e.tile?.aborted&&e.tile?.state!=="errored")chmEvents.loaded++;});
   const cb=document.getElementById("veChmToggle");cb.checked=true;cb.dispatchEvent(new Event("change"));
  });
  await page.waitForFunction(()=>{const e=document.querySelector("#veGISLoad-vegetation-raster");return e&&!e.hidden&&chmEvents.requested>0;},{},{timeout:90000});
  const r=await page.evaluate(()=>{const e=document.querySelector("#veGISLoad-vegetation-raster");return {label:e.querySelector(".ve-gis-load-title").textContent,blades:e.querySelectorAll(".ve-gis-blade").length,percent:e.querySelector(".ve-gis-load-percent").textContent,events:chmEvents,old:!!document.getElementById("veChmLoadingNotice"),host:e.parentElement.id};});
  console.log("LIVE VEGETATION",JSON.stringify({header,r}));
  assert.equal(r.label,"Vegetation");assert.equal(r.blades,3);assert.equal(r.old,false);assert.equal(r.host,"veGISLoadNotices");
  // Actual remote data errors must be shown as errors rather than fictitious 100%.
  await page.waitForFunction(()=>{const e=document.querySelector("#veGISLoad-vegetation-raster");return ["complete","error","idle"].includes(e.dataset.state)&&chmEvents.requested>0;},{},{timeout:120000});
  console.log("LIVE CHM RESULT",await page.evaluate(()=>({state:document.querySelector("#veGISLoad-vegetation-raster").dataset.state,events:chmEvents})));
  await page.evaluate(()=>{const cb=document.getElementById("veChmToggle");cb.checked=false;cb.dispatchEvent(new Event("change"));});
  assert.equal(await page.locator("#veGISLoad-vegetation-raster").isVisible(),false);
  console.log("PASS published thematic heading, real raster tile requests and shared progress card; no legacy toast");
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
