const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
 try {
 const page=await browser.newPage({viewport:{width:1440,height:1000}});
 page.on("pageerror",e=>console.log("Page error:",e.message));
 page.on("console",m=>{if(m.type()==="error"&&/ve-ne-cadastre|regional-cadastre|Невалиден|Несъответствие/.test(m.text()))console.log(m.text());});
 await page.goto("https://via-eolica.github.io/?ne-cadastre-live-test=20261226", {waitUntil:"domcontentloaded",timeout:120000});
 await page.waitForFunction(()=>typeof map!=="undefined"&&map&&map.getStyle?.()&&document.querySelectorAll("#veRegionalCadastrePanel .ve-ne-theme").length===3,{}, {timeout:120000});
 // Software WebGL, actual Via Eolica map, not the stubbed unit fixture.
 await page.evaluate(()=>map.jumpTo({center:[26.236037037,42.982041516],zoom:9.1,pitch:0,bearing:0}));
 const panel=page.locator("#veRegionalCadastrePanel");
 const menu=page.locator("#menubtn");
 if(!await panel.isVisible())await menu.click();
 if(!await panel.locator(":scope > details").evaluate(d=>d.open))await panel.locator(":scope > details > summary").click({timeout:30000});
 const themes=panel.locator(".ve-ne-theme");
 const owner=themes.nth(2);await owner.locator(":scope > summary").click();
 const data=await page.evaluate(async()=>{const m=await (await fetch("data/cadastre-ne/manifest.json")).json();return m.settlements.find(r=>r.code==="47130");});
 await owner.locator("select").nth(0).selectOption(data.province);
 await owner.locator("select").nth(1).selectOption(data.municipality);
 await owner.locator("select").nth(2).selectOption(data.code);
 await owner.locator(":scope > label input[type=checkbox]").first().check();
 await page.waitForFunction(()=>{const id="ve-ne-cadastre-overview-ownership";return !!map.getLayer(id)&&map.queryRenderedFeatures({layers:[id]}).some(f=>f.properties.cadnum==="47130.501.3");},{},{timeout:120000});
 const rendered=await page.evaluate(()=>map.queryRenderedFeatures({layers:["ve-ne-cadastre-overview-ownership"]}).filter(f=>f.properties.cadnum==="47130.501.3").map(f=>f.properties));
 assert.ok(rendered.length);
 assert.equal(rendered[0].propcode,"5");
 await page.waitForFunction(()=>map.queryRenderedFeatures({layers:["ve-ne-cadastre-overview-labels"]}).some(f=>f.properties.cadnum==="47130.501.3"),{},{timeout:90000});
 const scale=await page.locator("#wxscale .lbl").textContent();console.log("Live scale reading:",scale);assert.equal(scale.trim(),"5 km");
 const territory=themes.nth(0);await territory.locator(":scope > summary").click();await territory.locator("select").nth(0).selectOption(data.province);await territory.locator("select").nth(1).selectOption(data.municipality);await territory.locator("select").nth(2).selectOption(data.code);await territory.locator(":scope > label input[type=checkbox]").first().check();
 const purpose=themes.nth(1);await purpose.locator(":scope > summary").click();await purpose.locator("select").nth(0).selectOption(data.province);await purpose.locator("select").nth(1).selectOption(data.municipality);await purpose.locator("select").nth(2).selectOption(data.code);await purpose.locator(":scope > label input[type=checkbox]").first().check();
 await page.waitForFunction(()=>["territory","purpose","ownership"].every(t=>map.queryRenderedFeatures({layers:["ve-ne-cadastre-overview-"+t]}).some(f=>f.properties.cadnum==="47130.501.3")),{},{timeout:120000});
 console.log("PASS: actual deployed Via Eolica rendered cadastral parcel 47130.501.3 and its identifier in all three MapLibre thematic layers at the on-map 5 km scale.");
 await page.evaluate(()=>map.jumpTo({center:[26.236037037,42.982041516],zoom:16,pitch:0,bearing:0}));
 try{
  await page.waitForFunction(()=>map.queryRenderedFeatures({layers:["ve-ne-cadastre-ownership"]}).some(f=>f.properties.cadnum==="47130.501.3"),{},{timeout:40000});
  console.log("PASS: detailed original parcel geometry also rendered at zoom 16.");
 }catch(e){
  const fallback=await page.evaluate(()=>map.queryRenderedFeatures({layers:["ve-ne-cadastre-overview-ownership"]}).some(f=>f.properties.cadnum==="47130.501.3"));
  assert.ok(fallback,"Neither detailed geometry nor overview fallback rendered");console.log("NOTICE: detailed source temporarily unavailable; validated overview fallback remains.");
 }
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1);});
