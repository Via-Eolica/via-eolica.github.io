const {chromium}=require("playwright-core");
const assert=require("node:assert/strict"),fs=require("node:fs");
const expected={
 energy:["veWindExistingPanel","veWindInactivePanel","veWindProjectsPanel","gwaPanel","veFlhPanel","mosvPanel"],
 network:["veGridPanel","veEsoPanel"],cadastre:["cadPanel","veRegionalCadastrePanel"],
 land:["vePhysicalPanel"],nature:["veNaturaPanel","veProtectedPanel","veChmPanel"],
 water:["veJicaPanel"],geology:["soilPanel","veGeologicalPanel"]
};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 page.on("pageerror",e=>console.log("Page error:",e.message));
 if(process.env.LIVE!=="1"){
   // Run the changed menu and ordering module against the currently published
   // application and its actual DOM before changing any production files.
   await page.route(/\/thematic-layer-order\.js(?:\?|$)/,r=>r.fulfill({contentType:"application/javascript",body:fs.readFileSync("thematic-layer-order.js","utf8")}));
 }
 await page.goto("https://via-eolica.github.io/?theme-menu-tabs-test=20261226",{waitUntil:"domcontentloaded",timeout:120000});
 await page.waitForFunction(()=>typeof map!=="undefined"&&map&&map.getStyle?.()&&document.querySelectorAll("#veRegionalCadastrePanel .ve-ne-theme").length===3,{},{timeout:120000});
 if(process.env.LIVE!=="1"){
  await page.addStyleTag({path:"thematic-menu-tabs.css"});
  await page.addScriptTag({path:"thematic-menu-tabs.js"});
 }
 const panel=page.locator("#panel");if(!await panel.isVisible())await page.locator("#menubtn").click();
 const tab=id=>panel.locator('[data-ve-theme-tab="'+id+'"]');
 await tab("energy").waitFor({timeout:60000});
 const missing=async()=>await page.evaluate(ids=>ids.filter(id=>!document.getElementById(id)),Object.values(expected).flat());
 try{await page.waitForFunction(ids=>ids.every(id=>document.getElementById(id)),Object.values(expected).flat(),{timeout:120000});}
 catch(e){throw Error("Existing layer controls not loaded: "+JSON.stringify(await missing()));}
 const inventory=await panel.evaluate(p=>Array.from(p.children).map(e=>({id:e.id,group:e.dataset.veTabGroup||null,caption:(e.querySelector("summary,.psh,.ve-flat-title")?.textContent||"").trim(),className:e.className})));
 console.log("Actual left-menu inventory:",JSON.stringify(inventory));
 for(const [key,ids] of Object.entries(expected)){
   await tab(key).click();
   await page.waitForFunction(key=>document.getElementById("panel").dataset.veThemeTab===key,key);
   const visible=await panel.locator("[data-ve-tab-group]:visible").evaluateAll(els=>els.map(e=>e.id));
   for(const id of ids)assert.ok(visible.includes(id),"Expected visible in "+key+": "+id+" visible="+visible.join(","));
   assert.ok(visible.every(id=>ids.includes(id)),"Unexpected layer in "+key+": "+visible.join(","));
   assert.equal(await panel.locator(":scope > .phead + #veThemeTabs").count(),1);
 }
 await tab("all").click();
 for(const id of Object.values(expected).flat())assert.equal(await panel.locator("#"+id).isVisible(),true,id);
 // Keep the new cadastral controls live and prove that changing menu tabs
 // does not change the actual map's enabled layer, selection, or checkbox.
 await tab("cadastre").click();
 const cad=panel.locator("#veRegionalCadastrePanel");
 if(!await cad.locator(":scope > details").evaluate(d=>d.open))await cad.locator(":scope > details > summary").click();
 const owner=cad.locator(".ve-ne-theme").nth(2);
 if(!await owner.evaluate(d=>d.open))await owner.locator(":scope > summary").click();
 const land=await page.evaluate(async()=>{let m=await (await fetch("data/cadastre-ne/manifest.json")).json();return m.settlements.find(r=>r.code==="47130");});
 await owner.locator("select").nth(0).selectOption(land.province);await owner.locator("select").nth(1).selectOption(land.municipality);await owner.locator("select").nth(2).selectOption(land.code);
 await page.evaluate(()=>map.jumpTo({center:[26.236037037,42.982041516],zoom:9.1,pitch:0,bearing:0}));
 const cb=owner.locator(":scope > label input[type=checkbox]").first();await cb.check();
 await page.waitForFunction(()=>map.queryRenderedFeatures({layers:["ve-ne-cadastre-overview-ownership"]}).some(f=>f.properties.cadnum==="47130.501.3"),{},{timeout:90000});
 const scale=await page.locator("#wxscale .lbl").textContent();assert.equal(scale.trim(),"5 km");
 const state=await page.evaluate(()=>({visibility:map.getLayoutProperty("ve-ne-cadastre-overview-ownership","visibility"),filter:map.getFilter("ve-ne-cadastre-overview-ownership")}));
 await page.evaluate(()=>window.tabTestControl=document.querySelector("#veRegionalCadastrePanel .ve-ne-theme:nth-of-type(3) input[type=checkbox]"));
 await tab("nature").click();await tab("energy").click();
 const hiddenState=await page.evaluate(()=>({visibility:map.getLayoutProperty("ve-ne-cadastre-overview-ownership","visibility"),filter:map.getFilter("ve-ne-cadastre-overview-ownership")}));
 assert.deepEqual(hiddenState,state);
 await page.waitForFunction(()=>map.queryRenderedFeatures({layers:["ve-ne-cadastre-overview-ownership"]}).some(f=>f.properties.cadnum==="47130.501.3"),{},{timeout:15000});
 await tab("cadastre").click();assert.equal(await cb.isChecked(),true);assert.equal(await owner.locator("select").nth(2).inputValue(),"47130");assert.equal(await owner.evaluate(d=>d.open),true);
 assert.equal(await panel.locator(":scope > #veRegionalCadastrePanel").count(),1);
 await page.setViewportSize({width:390,height:844});await tab("nature").click();
 const bounds=await panel.locator("#veThemeTabs").evaluate(n=>({nav:n.getBoundingClientRect().toJSON(),buttons:[...n.querySelectorAll("button:not([hidden])")].map(b=>b.getBoundingClientRect().toJSON()),viewport:innerWidth}));
 assert.ok(bounds.nav.left>=0&&bounds.nav.right<=bounds.viewport+1,JSON.stringify(bounds));
 assert.ok(bounds.buttons.every(b=>b.left>=bounds.nav.left-1&&b.right<=bounds.nav.right+1),JSON.stringify(bounds));
 assert.equal(await panel.locator("#veNaturaPanel").isVisible(),true);
 console.log("PASS: actual Via Eolica layer groups, All, existing 5 km cadastral geometry stays rendered while switching themes, selections persist, and mobile tab widths fit.");
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1);});
