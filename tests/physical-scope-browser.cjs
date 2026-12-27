const {chromium}=require("playwright-core");
const assert=require("node:assert/strict"),fs=require("node:fs"),P=require("../physical-scope-statistics.js"),live=process.env.LIVE==="1";
const paths=["physical-scope-statistics.js","polygon-statistics.js","statistics-charts.js","ve-language.js","data/physical-scope-statistics.json","data/ekatte-2025.json"];
const data=JSON.parse(fs.readFileSync(paths[4],"utf8")),registry=JSON.parse(fs.readFileSync(paths[5],"utf8"));
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
 try{
 const page=await browser.newPage({viewport:{width:1280,height:850},acceptDownloads:true});
 page.on("pageerror",e=>console.log("Browser:",e.message));
 if(!live)await page.route("https://via-eolica.github.io/**",async route=>{
  const name=new URL(route.request().url()).pathname.slice(1);
  if(paths.includes(name)){await route.fulfill({status:200,contentType:name.endsWith(".json")?"application/json":"application/javascript",body:fs.readFileSync(name,"utf8")});return;}
  if(name===""){const response=await route.fetch();const html=(await response.text()).replace("</head>",'<script src="physical-scope-statistics.js?v=1" defer></script></head>');await route.fulfill({response,body:html});return;}
  await route.continue();
 });
 await page.goto("https://via-eolica.github.io/?physical-stat-test="+Date.now(),{waitUntil:"domcontentloaded",timeout:120000});
 await page.waitForFunction(()=>window.vePhysicalLegendColor&&window.VePhysicalScopeStatistics&&window.VeStatisticsCharts&&window.veI18n&&document.getElementById("vePolygonStatsButton")&&typeof map!=="undefined",{},{timeout:120000});
 const lang=async target=>{await page.evaluate(target=>{if(!document.documentElement.lang.startsWith(target))document.getElementById("langbtn").click();},target);await page.waitForFunction(target=>document.documentElement.lang.startsWith(target),target);await page.waitForTimeout(500);};
 await lang("bg");await page.evaluate(()=>document.getElementById("vePolygonStatsButton").click());
 const boundary=page.locator("#veStatsBoundary"),province=page.locator("#veStatsPhysicalProvince"),municipality=page.locator("#veStatsPhysicalMunicipality"),land=page.locator("#veStatsPhysicalLand"),generate=page.locator("#veStatsGenerate");
 await page.evaluate(()=>map.jumpTo({center:[25.3,42.6],zoom:5}));
 async function scope(level){
  await boundary.selectOption("physical-"+level);
  if(level!=="country"){await province.selectOption("VAR",{timeout:60000});}
  if(["municipality","land"].includes(level))await municipality.selectOption("VAR06");
  if(level==="land")await land.selectOption("10135");
  await generate.click({timeout:60000});
  await page.waitForFunction(()=>document.querySelectorAll("#veStatsResults .ve-chart-card").length===1||document.getElementById("veStatsStatus").textContent.includes("Анализът не успя"),{},{timeout:60000});
  const expected=P.report(data,registry,{level,province:"VAR",municipality:"VAR06",land:"10135"});
  const status=await page.locator("#veStatsStatus").textContent();console.log(level,status);
  assert.ok(status.replace(/\s/g,"").includes(String(expected.block_count)));assert.equal(await page.locator("#veStatsResults tbody tr").count(),expected.summary.length);
  assert.ok(await page.locator("#veStatsCSV").isEnabled());assert.ok(await page.locator("#veStatsXLSX").isEnabled());assert.ok(!(await page.locator("#veStatsSources").isVisible()));
  const colors=await page.evaluate(()=>[...document.querySelectorAll(".ve-chart-value")].map(row=>{
    const label=row.querySelector(".ve-chart-label").textContent,expected=document.createElement("span");expected.style.background=window.vePhysicalLegendColor({USAGEBUL:label});return [label,row.querySelector(".ve-chart-swatch").style.background,expected.style.background];
  }));
  assert.ok(colors.length>0);for(const [label,a,b] of colors){assert.ok(b,label);assert.equal(a,b,label);}
  return expected;
 }
 const country=await scope("country");assert.equal(country.block_count,1511442);
 const provinceResult=await scope("province"),municipal=await scope("municipality"),small=await scope("land");assert.ok(small.block_count<=municipal.block_count&&municipal.block_count<=provinceResult.block_count);
 const card=page.locator(".ve-chart-card").first();
 await card.locator("select").selectOption("count");await card.getByRole("button",{name:"Стълбовидна",exact:true}).click();
 assert.ok(await card.locator(".ve-chart-track").count());
 await lang("en");
 assert.equal(await boundary.locator("option:checked").textContent(),"Physical blocks · cadastral area");
 assert.equal(await province.locator("option:checked").textContent(),"Varna");
 assert.equal(await land.locator("option:checked").textContent(),"Varna (10135)");
 assert.equal(await card.locator("select option:checked").textContent(),"Number of physical blocks");
 const english=await page.locator("#veStatsResults").innerText();assert.ok(!/[А-Яа-я]/.test(english),"Untranslated report: "+english);
 const dp=page.waitForEvent("download");await page.locator("#veStatsCSV").click();const download=await dp;
 assert.match(download.suggestedFilename(),/Via_Eolica_physical_statistics_.*\.csv$/);
 const csv=fs.readFileSync(await download.path(),"utf8");assert.match(csv,/percent_of_blocks/);assert.match(csv,/10135/);assert.match(csv,/national_raw_ekatte_mismatch_count/);
 const xp=page.waitForEvent("download",{timeout:60000});await page.locator("#veStatsXLSX").click();const x=await xp;assert.match(x.suggestedFilename(),/Via_Eolica_physical_statistics_.*\.xlsx$/);assert.equal(fs.readFileSync(await x.path()).subarray(0,2).toString(),"PK");
 await page.setViewportSize({width:390,height:844});await page.waitForTimeout(400);assert.ok(await card.evaluate(e=>e.getBoundingClientRect().width<=innerWidth),"chart overflows mobile");
 await lang("bg");assert.equal(await land.inputValue(),"10135");await boundary.selectOption("cadastre-province");assert.ok(await page.locator("#veStatsCadastreControls").isVisible());assert.ok(await page.locator("#veStatsSources").isVisible());
 await boundary.selectOption("drawn");assert.ok(!(await page.locator("#veStatsPhysicalControls").isVisible()));assert.ok(await page.locator('#veStatsSources input[value="physical"]').isEnabled());
 console.log("PASS: real map country/province/municipality/land, legend colors, bar and donut, bilingual, CSV and XLSX, mobile, existing modes.");
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1);});
