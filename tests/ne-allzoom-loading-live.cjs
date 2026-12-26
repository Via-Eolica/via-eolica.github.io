const {chromium}=require("playwright-core");
const assert=require("node:assert/strict"),fs=require("node:fs");
(async()=>{
 const launch=()=>chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
 let browser=await launch();
 try {
 async function openPage(){
 const page=await browser.newPage({viewport:{width:1250,height:850}});
 page.on("pageerror",e=>console.log("Page error:",e.message));page.on("console",m=>{if(m.type()==="error"&&/ve-ne-cadastre|physical-blocks|regional-cadastre|PMTiles/.test(m.text()))console.log(m.text().slice(0,350));});
 page.on("response",r=>{if(/(overview-far|physical_blocks_2025)\.pmtiles/.test(r.url()))console.log("PMTiles",r.status(),r.headers()["content-range"],r.url());});
 const live=process.env.LIVE==="1";
 if(!live){
   await page.addInitScript({path:"gis-layer-loading.js"});
   for(const name of ["regional-cadastre.js","physical-blocks-overlay.js","canopy-loading.js"]){
     await page.route(new RegExp("/"+name.replace(".","\\.")+"(?:\\?|$)"),r=>r.fulfill({path:name,contentType:"application/javascript"}));
   }
   const far=fs.readFileSync(process.argv[2]);
   await page.route(/\/overview-far\.pmtiles(?:\?|$)/,async r=>{
     await new Promise(resolve=>setTimeout(resolve,300));
     const value=r.request().headers().range;let start=0,end=far.length-1;
     if(value){const m=/^bytes=(\d+)-(\d*)$/.exec(value);start=Number(m[1]);end=m[2]?Math.min(Number(m[2]),far.length-1):end;}
     await r.fulfill({status:value?206:200,body:far.subarray(start,end+1),headers:{"content-type":"application/octet-stream","accept-ranges":"bytes","content-length":String(end-start+1),...(value?{"content-range":"bytes "+start+"-"+end+"/"+far.length}:{})}});
   });
 }else await page.route(/\/overview-far\.pmtiles(?:\?|$)/,async r=>{await new Promise(resolve=>setTimeout(resolve,300));await r.continue();});
 await page.route(/\/physical_blocks_2025\.pmtiles(?:\?|$)/,async r=>{await new Promise(resolve=>setTimeout(resolve,500));await r.continue();});
 await page.goto("https://via-eolica.github.io/?ne-allzoom-loading-test="+Date.now(),{waitUntil:"domcontentloaded",timeout:120000});
 if(!live)await page.addStyleTag({path:"gis-layer-loading.css"});
 await page.waitForFunction(()=>typeof map!=="undefined"&&map.getLayer("ve-ne-cadastre-far-ownership")&&document.querySelector("#vePhysicalPanel")&&window.veLayerLoading,{}, {timeout:120000});
 return page;
 }
 async function chooseScope(page){
 await page.evaluate(()=>{map.jumpTo({center:[26.236037037,42.982041516],zoom:5.25,pitch:0,bearing:0});window.veLoadTestEvents=[]; map.on("sourcedataloading",e=>{if(["ve-ne-cadastre-far","ve-physical-2025"].includes(e.sourceId))veLoadTestEvents.push(e.sourceId);});});
 await page.waitForTimeout(500);
 const panel=page.locator("#veRegionalCadastrePanel");
 if(!await page.locator("#panel").isVisible())await page.locator("#menubtn").click();
 const accordion=page.locator("#veThemeAccordion-cadastre");await accordion.waitFor({timeout:30000});
 if(await accordion.count()&&!await panel.isVisible())await accordion.click();
 if(!await panel.locator(":scope > details").evaluate(d=>d.open))await panel.locator(":scope > details > summary").click();
 const owner=panel.locator(".ve-ne-theme").nth(2);
 if(!await owner.evaluate(d=>d.open))await owner.locator(":scope > summary").click();
 const data=await page.evaluate(async()=>{const m=await (await fetch("data/cadastre-ne/manifest.json")).json();return m.settlements.find(r=>r.code==="47130");});
 await owner.locator("select").nth(0).selectOption(data.province);await owner.locator("select").nth(1).selectOption(data.municipality);await owner.locator("select").nth(2).selectOption(data.code);
 }
 let page=await openPage();await chooseScope(page);
 // Two simultaneous independent actual layer toggles (including the original checkbox behind the flattened UI).
 await page.evaluate(()=>{
 const p=document.querySelector("#vePhysicalEnabled")||document.querySelector("#vePhysicalPanel input[type=checkbox]:not(.ve-flat-main-check)");
 const c=document.querySelectorAll("#veRegionalCadastrePanel .ve-ne-theme")[2].querySelector(":scope > label input[type=checkbox]");
 if(!p||!c)throw Error("Missing physical or cadastre control");
 if(!p.checked)p.click();if(!c.checked)c.click();
 });
 await page.waitForFunction(()=>["cadastre","physical"].every(id=>{const r=document.getElementById("veGISLoad-"+id);return r&&!r.hidden&&["tiles","complete"].includes(r.dataset.state)&&/^\d+%$/.test(r.querySelector(".ve-gis-load-percent").textContent);}),{},{timeout:20000});
 const animation=await page.evaluate(()=>["cadastre","physical"].map(x=>{const r=document.getElementById("veGISLoad-"+x);return {id:x,pct:r.querySelector(".ve-gis-load-percent").textContent,state:r.dataset.state,animation:getComputedStyle(r.querySelector(".ve-gis-rotor")).animationName,blades:r.querySelectorAll(".ve-gis-blade").length};}));
 assert.ok(animation.every(x=>x.blades===3));assert.ok(animation.some(x=>x.animation==="ve-gis-spin"));console.log("PASS: independent real loading labels and rotating rotors displayed concurrently",animation);
 const diagnose=()=>page.evaluate(()=>{
 const ids=["ve-ne-cadastre-far-ownership","ve-ne-cadastre-far-ownership-point","ve-physical-2025-fill"];
 const p=map.project([26.236037037,42.982041516]);const layers=ids.map(id=>{const features=map.getLayer(id)?map.queryRenderedFeatures([[p.x-3,p.y-3],[p.x+3,p.y+3]],{layers:[id]}):[];return {id,exists:!!map.getLayer(id),visibility:map.getLayer(id)?map.getLayoutProperty(id,"visibility"):null,rendered:features.length,props:features.slice(0,3).map(f=>f.properties)};});
 return {zoom:map.getZoom(),minZoom:map.getMinZoom(),center:map.getCenter(),bounds:map.getBounds().toArray(),events:[...new Set(veLoadTestEvents)],layers,sources:["ve-ne-cadastre-far","ve-physical-2025"].map(id=>({id,present:!!map.getSource(id),loaded:map.getSource(id)?map.isSourceLoaded(id):false})),notices:[...document.querySelectorAll(".ve-gis-load-row")].map(e=>({id:e.id,state:e.dataset.state,text:e.textContent})),physicalChecked:document.querySelector("#vePhysicalEnabled")?.checked};
 });
 await page.waitForTimeout(5000);console.log("DIAGNOSTIC",JSON.stringify(await diagnose()));
 await page.waitForFunction(()=>map.queryRenderedFeatures({layers:["ve-ne-cadastre-far-ownership","ve-ne-cadastre-far-ownership-point"]}).some(f=>f.properties.scope_ekatte==="47130"&&f.properties.generalized===1)&&map.getLayer("ve-physical-2025-fill")&&(()=>{const p=map.project([26.236037037,42.982041516]);return map.queryRenderedFeatures([[p.x-3,p.y-3],[p.x+3,p.y+3]],{layers:["ve-physical-2025-fill"]});})().length>0&&map.isSourceLoaded("ve-ne-cadastre-far")&&map.isSourceLoaded("ve-physical-2025"),{},{timeout:90000}).catch(async e=>{console.log("FAILED DIAGNOSTIC",JSON.stringify(await diagnose()));throw e;});
 const info=await page.evaluate(()=>({zoom:map.getZoom(),minZoom:map.getMinZoom(),events:[...new Set(veLoadTestEvents)],cadastre:map.queryRenderedFeatures({layers:["ve-ne-cadastre-far-ownership","ve-ne-cadastre-far-ownership-point"]}).length,physical:(()=>{const p=map.project([26.236037037,42.982041516]);return map.queryRenderedFeatures([[p.x-3,p.y-3],[p.x+3,p.y+3]],{layers:["ve-physical-2025-fill"]});})().length}));
 assert.ok(info.zoom<9);assert.ok(info.events.includes("ve-ne-cadastre-far")&&info.events.includes("ve-physical-2025"));console.log("PASS: actual map displays both source layers at low zoom",info);
 // Release the low-zoom physical tile cache (over 500k visible features on this runner) before the separate cadastral zoom transition verification.
 await browser.close();browser=await launch();page=await openPage();await chooseScope(page);
 await page.evaluate(()=>{const c=document.querySelectorAll("#veRegionalCadastrePanel .ve-ne-theme")[2].querySelector(":scope > label input[type=checkbox]");if(!c.checked)c.click();});
 await page.waitForFunction(()=>map.queryRenderedFeatures({layers:["ve-ne-cadastre-far-ownership","ve-ne-cadastre-far-ownership-point"]}).some(f=>f.properties.scope_ekatte==="47130"&&f.properties.generalized===1),{},{timeout:90000});
 await page.evaluate(()=>map.jumpTo({center:[26.236037037,42.982041516],zoom:9.1,pitch:0,bearing:0}));
 await page.waitForFunction(()=>map.queryRenderedFeatures({layers:["ve-ne-cadastre-overview-ownership"]}).some(f=>f.properties.cadnum==="47130.501.3"),{},{timeout:90000});console.log("PASS: transition from generalized visualization to actual parcel.");
 await page.setViewportSize({width:390,height:844});await page.waitForTimeout(400);
 const dimension=await page.locator("#veGISLoadNotices").evaluate(e=>{const b=e.getBoundingClientRect();return {x:b.x,width:b.width};});assert.ok(dimension.x>=0&&dimension.x+dimension.width<=391); console.log("PASS: loading notifications fit smartphone viewport.");
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1);});
