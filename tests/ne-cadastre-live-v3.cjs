const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 page.on("pageerror",e=>console.log("Page error:",e.message));page.on("console",m=>{if(m.type()==="error")console.log("Console error:",m.text().slice(0,350));});
 await page.goto("https://via-eolica.github.io/?ne-cadastre-live-v3=20261226", {waitUntil:"domcontentloaded",timeout:120000});
 await page.waitForFunction(()=>typeof map!=="undefined"&&map&&map.getStyle?.()&&document.querySelectorAll("#veRegionalCadastrePanel .ve-ne-theme").length===3,{}, {timeout:120000});
 await page.evaluate(()=>map.jumpTo({center:[26.236037037,42.982041516],zoom:9.1,pitch:0,bearing:0}));
 await page.waitForFunction(()=>map.getLayer("ve-ne-cadastre-overview-ownership"),{},{timeout:60000});
 const panel=page.locator("#veRegionalCadastrePanel");
 if(!await panel.isVisible())await page.locator("#menubtn").click();
 if(!await panel.locator(":scope > details").evaluate(d=>d.open))await panel.locator(":scope > details > summary").click();
 const owner=page.locator(".ve-ne-theme").nth(2);
 await owner.locator(":scope > summary").click();
 const manifest=await page.evaluate(async()=>await (await fetch("data/cadastre-ne/manifest.json")).json());
 const land=manifest.settlements.find(r=>r.code==="47130");
 await owner.locator("select").nth(0).selectOption(land.province);await owner.locator("select").nth(1).selectOption(land.municipality);await owner.locator("select").nth(2).selectOption(land.code);
 await owner.locator(":scope > label input[type=checkbox]").first().check();
 await page.waitForFunction(()=>map.queryRenderedFeatures({layers:["ve-ne-cadastre-overview-ownership"]}).some(f=>f.properties.cadnum==="47130.501.3"),{},{timeout:90000});
 const low=await page.evaluate(()=>({scale:map.getZoom(),parcels:map.queryRenderedFeatures({layers:["ve-ne-cadastre-overview-ownership"]}).filter(f=>f.properties.cadnum==="47130.501.3").map(f=>f.properties),labels:map.queryRenderedFeatures({layers:["ve-ne-cadastre-overview-labels"]}).map(f=>f.properties.cadnum)}));
 assert.equal(low.parcels[0].label_angle,42);assert.equal(low.parcels[0].label_minzoom,16.5);assert.ok(!low.labels.includes("47130.501.3"));
 const scale=await page.locator("#wxscale .lbl").textContent();assert.equal(scale.trim(),"5 km");
 console.log("PASS: Published Via Eolica scale: "+scale.trim());
 console.log("PASS: small actual parcel remains visible at 5 km, but its label is hidden until its calculated fit zoom.");
 // Large real territorial-water parcel: the ID fits at 5 km. Test the grouped NTP legend and its physical-block color crosswalk.
 await owner.locator(":scope > label input[type=checkbox]").first().uncheck();
 const purpose=page.locator(".ve-ne-theme").nth(1);await purpose.locator(":scope > summary").click();
 await purpose.locator("select").nth(0).selectOption("Варна");await purpose.locator("select").nth(1).selectOption("Варна");await purpose.locator("select").nth(2).selectOption("10135");
 await purpose.locator(":scope > details > summary").click();
 assert.equal(await purpose.locator(".ve-ntp-family").count(),5);assert.equal(await purpose.locator(".ve-ntp-code-group").count(),22);
 await purpose.getByRole("button",{name:"Нито един",exact:true}).first().click();
 await purpose.locator("input[type=search]").fill("3300");
 await purpose.locator('input[data-ntp-code="3300"]').check();
 assert.equal(await purpose.locator('input[data-ntp-code="3300"]').isChecked(),true);
 assert.equal(await purpose.locator('input[data-ntp-code="3100"]').isChecked(),false);
 await purpose.locator(":scope > label input[type=checkbox]").first().check();
 await page.evaluate(()=>map.jumpTo({center:[28.106736392975172,43.1926596933476],zoom:9.1,pitch:0,bearing:0}));
 await page.waitForFunction(()=>map.queryRenderedFeatures({layers:["ve-ne-cadastre-overview-purpose"]}).some(f=>f.properties.cadnum==="10135.1511.1"),{},{timeout:90000});
 await page.waitForFunction(()=>map.queryRenderedFeatures({layers:["ve-ne-cadastre-overview-labels"]}).some(f=>f.properties.cadnum==="10135.1511.1"),{},{timeout:60000});
 const state=await page.evaluate(()=>({zoom:map.getZoom(),field:map.getLayoutProperty("ve-ne-cadastre-overview-labels","text-field"),rotate:map.getLayoutProperty("ve-ne-cadastre-overview-labels","text-rotate"),size:map.getLayoutProperty("ve-ne-cadastre-overview-labels","text-size"),halo:map.getPaintProperty("ve-ne-cadastre-overview-labels","text-halo-width"),colors:map.getPaintProperty("ve-ne-cadastre-overview-purpose","fill-color"),labels:map.queryRenderedFeatures({layers:["ve-ne-cadastre-overview-labels"]}).map(f=>f.properties)}));
 assert.ok(Math.abs(state.zoom-9.1)<0.001);assert.ok(JSON.stringify(state.field).includes("cadnum"));assert.ok(JSON.stringify(state.rotate).includes("label_angle"));assert.equal(state.halo,0);assert.ok(JSON.stringify(state.size).includes("7.5"));assert.ok(state.labels.some(f=>f.cadnum==="10135.1511.1"&&f.label_minzoom===9));const i=state.colors.indexOf("3300");assert.equal(state.colors[i+1],"#429DCB");
 console.log("PASS: large actual parcel identifier fits at 5 km, no halo, smaller font, physical-block color and NTP code group.");
 // Close the overview theme and inspect the same small, diagonally oriented parcel after zooming in.
 await purpose.locator(":scope > label input[type=checkbox]").first().uncheck();await owner.locator(":scope > label input[type=checkbox]").first().check();
 await page.evaluate(()=>map.jumpTo({center:[26.236037037,42.982041516],zoom:17.5,pitch:0,bearing:0}));
 await page.waitForFunction(()=>map.queryRenderedFeatures({layers:["ve-ne-cadastre-labels"]}).some(f=>f.properties.cadnum==="47130.501.3"&&f.properties.label_angle===42),{},{timeout:90000});
 let detail=await page.evaluate(()=>({halo:map.getPaintProperty("ve-ne-cadastre-labels","text-halo-width"),alignment:map.getLayoutProperty("ve-ne-cadastre-labels","text-rotation-alignment"),labels:map.queryRenderedFeatures({layers:["ve-ne-cadastre-labels"]}).map(f=>f.properties)}));
 assert.equal(detail.halo,0);assert.equal(detail.alignment,"map");assert.ok(detail.labels.some(f=>f.cadnum==="47130.501.3"&&f.label_angle===42));console.log("PASS: original detailed parcel label appears at closer scale and is oriented 42 degrees along its real longitudinal axis.");
 await page.locator("#veRegionalCadastrePanel > details > label input[type=checkbox]").first().uncheck();assert.equal(await page.evaluate(()=>map.getLayoutProperty("ve-ne-cadastre-labels","visibility")),"none");
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
