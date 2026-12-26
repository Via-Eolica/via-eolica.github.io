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
   // Substitute the proposed assets in the real published application.
   for(const [name,type] of [["thematic-layer-order.js","application/javascript"],["thematic-menu-tabs.js","application/javascript"],["thematic-menu-tabs.css","text/css"]]){
     await page.route(new RegExp("/"+name.replaceAll(".","\\.")+"(?:\\?|$)"),r=>r.fulfill({contentType:type,body:fs.readFileSync(name,"utf8")}));
   }
 }
 await page.goto("https://via-eolica.github.io/?theme-menu-accordion-test=20261226",{waitUntil:"domcontentloaded",timeout:120000});
 await page.waitForFunction(()=>typeof map!=="undefined"&&map&&map.getStyle?.()&&document.querySelectorAll("#veRegionalCadastrePanel .ve-ne-theme").length===3,{},{timeout:120000});
 const panel=page.locator("#panel");if(!await panel.isVisible())await page.locator("#menubtn").click();
 const tab=id=>panel.locator('#veThemeAccordion-'+id);
 await tab("energy").waitFor({timeout:60000});
 const missing=async()=>await page.evaluate(ids=>ids.filter(id=>!document.getElementById(id)),Object.values(expected).flat());
 try{await page.waitForFunction(ids=>ids.every(id=>document.getElementById(id)),Object.values(expected).flat(),{timeout:120000});}
 catch(e){throw Error("Existing layer controls not loaded: "+JSON.stringify(await missing()));}
 const inventory=await panel.evaluate(p=>Array.from(p.children).filter(e=>e.matches(".ve-theme-toggle,[data-ve-tab-group]")).map(e=>e.id));
 const required=["veThemeAccordion-all",...Object.entries(expected).flatMap(([k,ids])=>["veThemeAccordion-"+k,...ids])];
 console.log("Actual accordion ordering:",JSON.stringify(inventory));
 assert.deepEqual(inventory,required);
 assert.equal(await panel.locator("[data-ve-tab-group]:visible").count(),0);
 for(const [key,ids] of Object.entries(expected)){
   await tab(key).click();
   const visible=await panel.locator("[data-ve-tab-group]:visible").evaluateAll(els=>els.map(e=>e.id));
   assert.deepEqual(visible,ids,key);
   assert.equal(await tab(key).getAttribute("aria-expanded"),"true");
   const head=await tab(key).boundingBox(),first=await panel.locator("#"+ids[0]).boundingBox();
   assert.ok(first.y>=head.y+head.height-1,"Controls directly below theme button");
   await tab(key).click();assert.equal(await panel.locator("[data-ve-tab-group]:visible").count(),0);
 }
 await tab("all").click();for(const id of Object.values(expected).flat())assert.equal(await panel.locator("#"+id).isVisible(),true,id);
 await tab("all").click();assert.equal(await panel.locator("[data-ve-tab-group]:visible").count(),0);
 // Keep the new cadastral controls live. Collapsing the theme or opening
 // another one must not change actual MapLibre visibility, filter or scope.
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
 await tab("nature").click();assert.equal(await tab("cadastre").getAttribute("aria-expanded"),"true");
 await tab("cadastre").click();assert.equal(await cad.isVisible(),false);
 const hiddenState=await page.evaluate(()=>({visibility:map.getLayoutProperty("ve-ne-cadastre-overview-ownership","visibility"),filter:map.getFilter("ve-ne-cadastre-overview-ownership")}));
 assert.deepEqual(hiddenState,state);
 await page.waitForFunction(()=>map.queryRenderedFeatures({layers:["ve-ne-cadastre-overview-ownership"]}).some(f=>f.properties.cadnum==="47130.501.3"),{},{timeout:15000});
 await tab("cadastre").click();assert.equal(await cb.isChecked(),true);assert.equal(await owner.locator("select").nth(2).inputValue(),"47130");assert.equal(await owner.evaluate(d=>d.open),true);
 await tab("cadastre").click();await tab("nature").click();
 await page.setViewportSize({width:320,height:844});
 const bounds=await panel.evaluate(p=>({width:p.getBoundingClientRect().width,viewport:innerWidth,clientWidth:p.clientWidth,edge:p.getBoundingClientRect().left+p.clientLeft,buttons:[...p.querySelectorAll(":scope > .ve-theme-toggle")].map(b=>({left:b.getBoundingClientRect().left,width:b.getBoundingClientRect().width}))}));
 assert.ok(bounds.width<=bounds.viewport,JSON.stringify(bounds));
 assert.ok(bounds.buttons.every(b=>Math.abs(b.left-bounds.edge)<2&&Math.abs(b.width-bounds.clientWidth)<2),JSON.stringify(bounds));
 await tab("nature").click();assert.equal(await panel.locator("#veNaturaPanel").isVisible(),true);
 console.log("PASS: actual full-width accordion at 320px, interleaved original sections, expand/collapse, independent expansion, 5 km cadastral layer and selections remain active when its theme is collapsed.");
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1);});
