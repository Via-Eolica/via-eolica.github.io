const {chromium}=require("playwright-core");
const assert=require("node:assert/strict"),fs=require("node:fs");
const live=process.env.LIVE==="1";
const paths=["regional-cadastre.js","polygon-statistics.js","statistics-charts.js","ve-language.js","data/cadastre-ne/scope-statistics.json"];
const manifest=JSON.parse(fs.readFileSync("data/cadastre-ne/manifest.json","utf8"));
const data=JSON.parse(fs.readFileSync("data/cadastre-ne/scope-statistics.json","utf8"));
const C=require("../regional-cadastre.js");
const themes=C.THEMES.map(t=>"cadastre-"+t.id);
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
 try{
 const page=await browser.newPage({viewport:{width:1280,height:850},acceptDownloads:true});
 page.on("pageerror",e=>console.log("Browser:",e.message));
 if(!live)await page.route("https://via-eolica.github.io/**",async route=>{
  const name=new URL(route.request().url()).pathname.slice(1);
  if(paths.includes(name)){await route.fulfill({status:200,contentType:name.endsWith(".json")?"application/json":"application/javascript",body:fs.readFileSync(name,"utf8")});return;}
  await route.continue();
 });
 await page.goto("https://via-eolica.github.io/?scope-stat-test="+Date.now(),{waitUntil:"domcontentloaded",timeout:120000});
 await page.waitForFunction(()=>window.veCadastreScopeCatalog?.().length===712&&window.VeStatisticsCharts&&window.veI18n&&document.getElementById("vePolygonStatsButton")&&typeof map!=="undefined"&&map.getLayer("ve-ne-cadastre-territory"),{},{timeout:120000});
 const lang=async target=>{await page.evaluate(target=>{if(!document.documentElement.lang.startsWith(target))document.getElementById("langbtn").click();},target);await page.waitForFunction(target=>document.documentElement.lang.startsWith(target),target);await page.waitForTimeout(400);};
 await lang("bg");await page.evaluate(()=>document.getElementById("vePolygonStatsButton").click());
 const boundary=page.locator("#veStatsBoundary"),province=page.locator("#veStatsCadProvince"),municipality=page.locator("#veStatsCadMunicipality"),land=page.locator("#veStatsCadLand");
 const sample=manifest.settlements.find(x=>x.code==="00084");
 // Scope is independent of map zoom and map/theme layer visibility.
 await page.evaluate(()=>map.jumpTo({center:[25.3,42.6],zoom:5}));
 async function scope(level){
  await boundary.selectOption("cadastre-"+level);
  await province.selectOption(sample.province);
  if(level!=="province")await municipality.selectOption(sample.municipality);
  if(level==="land")await land.selectOption(sample.code);
  await page.locator("#veStatsGenerate").click();
  await page.waitForFunction(()=>document.querySelectorAll("#veStatsResults .ve-chart-card").length===3||document.getElementById("veStatsStatus").textContent.includes("Анализът не успя"),{},{timeout:60000});
  const expected=C.makeScopeReport(manifest,data,{level,province:sample.province,municipality:sample.municipality,land:sample.code},themes);
  const status=await page.locator("#veStatsStatus").textContent();console.log(level,status);
  assert.equal(await page.locator(".ve-chart-card").count(),3);
  assert.ok(status.includes(expected.parcel_count.toLocaleString("bg-BG"))||status.replace(/\s/g,"").includes(String(expected.parcel_count)));
  assert.equal(await page.locator("#veStatsResults tbody tr").count(),expected.summary.length);
  assert.ok(await page.locator("#veStatsCSV").isEnabled());assert.ok(await page.locator("#veStatsXLSX").isEnabled());
  let checked=await page.locator("#veStatsSources input:checked:not(:disabled)").count();assert.equal(checked,3);
  const colors=await page.evaluate(()=>[...document.querySelectorAll(".ve-chart-card")].map((c,i)=>{
    const expr=map.getPaintProperty("ve-ne-cadastre-"+["territory","purpose","ownership"][i],"fill-color");
    return [...c.querySelectorAll(".ve-chart-value")].map(row=>{
       const code=row.querySelector(".ve-chart-label").textContent.match(/\((\d+)\)$/)?.[1];
       const swatch=row.querySelector(".ve-chart-swatch");const expected=document.createElement("span");expected.style.background=expr[expr.indexOf(code)+1];
       return [code,swatch.style.background,expected.style.background];
    });
  }));
  for(const group of colors){assert.ok(group.length>0);for(const [code,a,b] of group){assert.ok(code&&b);assert.equal(a,b);}}
  return expected;
 }
 const full=await scope("province");assert.ok(full.parcel_count>60000);
 const middle=await scope("municipality");assert.ok(middle.parcel_count<full.parcel_count);
 const small=await scope("land");assert.ok(small.parcel_count<middle.parcel_count);
 const first=page.locator(".ve-chart-card").first();
 await first.locator("select").selectOption("count");await first.getByRole("button",{name:"Стълбовидна",exact:true}).click();
 assert.ok(await first.locator(".ve-chart-track").count());
 await lang("en");
 assert.equal(await boundary.locator("option:checked").textContent(),"Cadastre · cadastral area");
 assert.equal(await province.locator("option:checked").textContent(),"Varna");
 assert.equal(await land.inputValue(),sample.code);
 assert.equal(await first.locator("select option:checked").textContent(),"Number of parcels");
 assert.ok(!(await page.locator("#veStatsResults").innerText()).match(/[А-Яа-я]/),"English report contains untranslated Cyrillic");
 const downloadPromise=page.waitForEvent("download");await page.locator("#veStatsCSV").click();const download=await downloadPromise;
 assert.match(download.suggestedFilename(),/Via_Eolica_cadastre_statistics_.*\.csv$/);
 const csv=fs.readFileSync(await download.path(),"utf8");assert.match(csv,/percent_of_recorded_area/);assert.match(csv,/dataset_commit/);
 await page.setViewportSize({width:390,height:844});await page.waitForTimeout(300);
 assert.ok(await first.evaluate(e=>e.getBoundingClientRect().width<=innerWidth),"card overflows mobile viewport");
 await lang("bg");assert.equal(await land.inputValue(),sample.code);
 // Leaving the new mode still exposes the original polygon controls and retains access to non-cadastral layers.
 await boundary.selectOption("drawn");assert.ok(!(await page.locator("#veStatsCadastreControls").isVisible()));assert.ok(await page.locator('#veStatsSources input[value="physical"]').isEnabled());
 console.log("PASS: province, municipality and cadastral area reports on real data; chart colours, count metric, BG/EN, CSV, mobile and polygon mode preserved.");
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1);});
