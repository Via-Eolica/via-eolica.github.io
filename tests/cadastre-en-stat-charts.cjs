const {chromium}=require("playwright-core");
const assert=require("node:assert/strict"),fs=require("node:fs");
const live=process.env.LIVE==="1";
const paths=["regional-cadastre.js","ve-language.js","polygon-statistics.js","statistics-charts.js","statistics-charts.css","physical-blocks-overlay.js","flh-overlays.js","geological-overlay.js","jica-water-layers.js"];
const manifest=JSON.parse(fs.readFileSync("data/cadastre-ne/manifest.json","utf8"));
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
 try{
 const page=await browser.newPage({viewport:{width:1280,height:850}});
 page.on("pageerror",e=>console.log("Browser:",e.message));page.on("console",m=>{if(m.type()==="error")console.log("Console:",m.text().slice(0,200));});
 if(!live)await page.route("https://via-eolica.github.io/**",async route=>{
  const name=new URL(route.request().url()).pathname.slice(1);
  if(paths.includes(name)){await route.fulfill({status:200,contentType:name.endsWith(".css")?"text/css":"application/javascript",body:fs.readFileSync(name,"utf8")});return;}
  if(name===""){const response=await route.fetch({timeout:90000});let body=await response.text();body=body.replace("</head>",'<link rel="stylesheet" href="statistics-charts.css?v=1"><script src="statistics-charts.js?v=1" defer></script></head>');await route.fulfill({response,body});return;}
  await route.continue();
 });
 await page.goto("https://via-eolica.github.io/?cad-en-chart-test="+Date.now(),{waitUntil:"domcontentloaded",timeout:120000});
 await page.waitForFunction(()=>window.veRegionalCadastreStatsSources?.().length===3&&window.VeStatisticsCharts&&window.veI18n&&document.getElementById("vePolygonStatsButton")&&typeof map!=="undefined"&&map.getLayer("ve-ne-cadastre-territory"),{},{timeout:120000});
 const lang=async target=>{await page.evaluate(target=>{if(!document.documentElement.lang.startsWith(target))document.getElementById("langbtn").click();},target);await page.waitForFunction(target=>document.documentElement.lang.startsWith(target),target);await page.waitForTimeout(500);};
 await lang("bg");
 const classLabels=Object.values(manifest.classification).flatMap(rows=>rows.map(x=>x.label));
 const missing=await page.evaluate(labels=>labels.filter(s=>/[А-Яа-я]/.test(veI18n.english(s))),classLabels);assert.deepEqual(missing,[]);
 const panel=page.locator("#veRegionalCadastrePanel"),purpose=panel.locator(".ve-ne-theme").nth(1);
 await page.evaluate(()=>{const p=document.querySelector("#veRegionalCadastrePanel");p.querySelector("details").open=true;p.querySelectorAll(".ve-ne-theme")[1].open=true;});
 const sel=purpose.locator("select");for(const [i,v] of [[0,"Варна"],[1,"Варна"],[2,"10135"]])await sel.nth(i).evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event("change"));},v);
 await page.evaluate(()=>{const p=document.querySelectorAll(".ve-ne-theme")[1];p.querySelector("details").open=true;});
 await lang("en");
 assert.equal(await purpose.locator(":scope > summary").textContent(),"Permanent land use (NTP)");
 assert.equal(await sel.nth(0).inputValue(),"Варна");assert.equal(await sel.nth(0).locator("option:checked").textContent(),"Varna");
 assert.equal(await sel.nth(2).inputValue(),"10135");assert.match(await sel.nth(2).locator("option:checked").textContent(),/Varna \(10135\)/);
 await purpose.locator("input[type=search]").evaluate(el=>{el.value="Vineyard";el.dispatchEvent(new Event("input"));});
 assert.equal(await purpose.locator('input[data-ntp-code="2610"]').evaluate(el=>el.closest("label").style.display),"flex");
 assert.equal(await purpose.locator('input[data-ntp-code="2500"]').evaluate(el=>el.closest("label").style.display),"none");
 await lang("bg");assert.equal(await purpose.locator(":scope > summary").textContent(),"Предназначение (НТП)");assert.equal(await sel.nth(2).inputValue(),"10135");assert.match(await sel.nth(2).locator("option:checked").textContent(),/Варна/);
 console.log("PASS: 224 source class labels translate, English NTP search works, and BG/EN switching preserves original values and selection.");
 // Draw a bounded polygon near a known, verified parcel in the real dataset.
 await page.evaluate(()=>{window.wxRulerSet([[26.2338,42.9808],[26.2382,42.9808],[26.2382,42.9832],[26.2338,42.9832]]);window.wxAreaMode=true;document.getElementById("vePolygonStatsButton").click();});
 await page.locator("#veStatsBoundary").selectOption("drawn");
 await page.locator("#veStatsClearTargets").click();
 for(const kind of ["territory","purpose","ownership"])await page.locator('#veStatsSources input[value="cadastre-'+kind+'"]').check();
 await page.locator("#veStatsGenerate").click();
 await page.waitForFunction(()=>document.querySelectorAll("#veStatsResults .ve-chart-card").length===3||document.getElementById("veStatsStatus").textContent.includes("Анализът не успя"),{},{timeout:180000});
 const status=await page.locator("#veStatsStatus").textContent();console.log("Polygon result:",status);
 assert.equal(await page.locator("#veStatsResults .ve-chart-card").count(),3);
 assert.equal(await page.locator("#veStatsResults .ve-chart-ring").count(),3);
 assert.ok(await page.locator("#veStatsCSV").isEnabled());assert.ok(await page.locator("#veStatsXLSX").isEnabled());
 const checks=await page.evaluate(()=>{
  const sources=veRegionalCadastreStatsSources(),defs=["territory","purpose","ownership"];
  return [...document.querySelectorAll(".ve-chart-card")].map((card,i)=>{
   const expression=map.getPaintProperty("ve-ne-cadastre-"+defs[i],"fill-color");
   const swatches=[...card.querySelectorAll(".ve-chart-value")].map(el=>{
    const value=el.querySelector(".ve-chart-label").textContent,code=value.match(/\((\d+)\)$/)?.[1];
    const expected=expression[expression.indexOf(code)+1],span=el.querySelector(".ve-chart-swatch");
    const tmp=document.createElement("span");tmp.style.background=expected;return {value,expected:tmp.style.background,actual:span.style.background,percentage:el.querySelector(".ve-chart-percent").textContent};
   });
   return {swatches,source:sources[i].id};
  });
 });
 for(const group of checks){assert.ok(group.swatches.length>0,group.source);for(const swatch of group.swatches){assert.ok(swatch.expected,swatch.value);assert.equal(swatch.actual,swatch.expected,swatch.value);}}
 await page.locator(".ve-chart-card").first().getByRole("button",{name:"Стълбовидна",exact:true}).click();
 assert.ok(await page.locator(".ve-chart-card").first().locator(".ve-chart-track").count());
 await lang("en");await page.waitForFunction(()=>document.querySelector(".ve-chart-section h3")?.textContent==="Charts by layer");
 assert.ok(await page.locator(".ve-chart-card").first().getByRole("button",{name:"Bar chart",exact:true}).count());
 await page.setViewportSize({width:390,height:844});await page.waitForTimeout(300);
 assert.ok(await page.locator(".ve-chart-card").first().evaluate(e=>e.getBoundingClientRect().width<=innerWidth),"chart width on mobile");
 console.log("PASS: actual polygon analysis for all three cadastral themes, exact legend colours, doughnut/bar switch, English chart content, mobile width and enabled exports.");
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1);});
