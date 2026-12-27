/* Run the real UI and both original data providers with a real viewshed. */
const assert=require("node:assert/strict"),fs=require("fs"),{chromium}=require("playwright-core");
const mode=process.env.PROFILE_MODE||"candidate";
const newScripts=["viewshed-zonal-core.js","viewshed-zonal-statistics.js"];
const scripts=[...newScripts,"viewshed.js","polygon-statistics.js","physical-blocks-statistics.js","regional-cadastre.js","ve-language.js"];
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
 try{
  const page=await browser.newPage({viewport:{width:1100,height:800},acceptDownloads:true});
  page.on("pageerror",e=>console.log("Browser:",e.message));
  if(mode==="candidate")await page.route("https://via-eolica.github.io/**",async route=>{
   const name=new URL(route.request().url()).pathname.slice(1);
   if(scripts.includes(name)){await route.fulfill({status:200,contentType:"application/javascript",body:fs.readFileSync(name,"utf8")});return;}
   if(name===""){const response=await route.fetch(),html=await response.text();const marker=html.match(/<script src="polygon-statistics\.js\?v=[^"]+" defer><\/script>/)?.[0];assert.ok(marker);
    const body=html.replace(marker,newScripts.map(s=>'<script src="'+s+'?v=1" defer></script>').join("\n")+"\n"+marker);
    await route.fulfill({response,body});return;}
   await route.continue();
  });
  await page.goto("https://via-eolica.github.io/?zonaltest="+Date.now(),{waitUntil:"domcontentloaded",timeout:120000});
  await page.waitForFunction(()=>window.map&&map.loaded()&&window.veOpenViewshedStatistics&&window.vePhysicalZonalSource&&window.veCadastreZonalSource&&window.VeViewshedZonalCore,{},{timeout:120000});
  await page.evaluate(()=>document.getElementById("veViewshedMenuButton").click());
  await page.locator('#veViewshedPark option[value="project:lozenec"]').waitFor({state:"attached",timeout:60000});
  await page.locator("#veViewshedPark").selectOption("project:lozenec");
  await page.evaluate(()=>{const panel=document.getElementById("veViewshedPanel");const select=[...panel.querySelectorAll("select")].find(x=>[...x.options].map(o=>o.value).join(",")==="5,10,15,20,30,40");select.value="5";select.dispatchEvent(new Event("change"));document.getElementById("veViewshedCanopy").checked=false;document.getElementById("veViewshedRun").click();});
  await page.waitForFunction(()=>window.veViewshedZonalResult?.(),{},{timeout:240000}).catch(async e=>{console.log("Viewshed status:",await page.locator("#veViewshedStatus").textContent());throw e;});
  const metadata=await page.evaluate(()=>{const d=window.veViewshedZonalResult();return {park:d.metadata.park,radius:d.metadata.radius,n:d.metadata.n,cell:d.extent.cell,covered:Array.from(d.covered).filter(Boolean).length};});assert.equal(metadata.radius,5);assert.ok(metadata.covered>0);console.log("REAL VIEWSHED",JSON.stringify(metadata));
  await page.locator("#veViewshedZonalStats").click();
  assert.equal(await page.locator("#veStatsBoundary").inputValue(),"viewshed-zonal");
  function parseCSV(raw){const lines=raw.replace(/^\uFEFF/,"").trim().split(/\r?\n/);const split=line=>{const parts=[];let s="",q=false;for(let i=0;i<line.length;i++){const c=line[i];if(c==='"'){if(q&&line[i+1]==='"'){s+='"';i++;}else q=!q;}else if(c===";"&&!q){parts.push(s);s="";}else s+=c;}parts.push(s);return parts;};const keys=split(lines.shift());return lines.map(l=>Object.fromEntries(split(l).map((v,i)=>[keys[i],v])));}
  async function report(source,level){
   await page.locator("#veStatsViewshedSource").selectOption(source);await page.locator("#veStatsViewshedLevel").selectOption(level);
   await page.locator("#veStatsGenerate").click();
   await page.waitForFunction(()=>!document.getElementById("veStatsGenerate").disabled,{},{timeout:540000});
   const status=await page.locator("#veStatsStatus").textContent();console.log("REPORT",source,level,status);
   assert.equal(await page.locator("#veStatsCSV").isEnabled(),true,status);
   const downloadPromise=page.waitForEvent("download");await page.locator("#veStatsCSV").click();const download=await downloadPromise;
   const rows=parseCSV(fs.readFileSync(await download.path(),"utf8"));
   assert.ok(rows.length>0,"No actual report rows for "+source);
   for(const r of rows){
    assert.equal(r.source,source);assert.equal(r.scope_level,level);assert.equal(Number(r.radius_km),5);
    assert.ok(+r.total_scope_layer_area_m2>0&&+r.visible_geometry_m2>=0&&+r.radius_geometry_m2>=+r.visible_geometry_m2);
    assert.ok(+r.visible_percent_of_scope_layer>=0&&+r.visible_percent_of_scope_layer<=100.001);
    assert.ok(+r.visible_features<=+r.features_in_radius&&+r.features_in_radius<=+r.total_features);
    assert.ok(Math.abs(+r.radius_geometry_m2-(+r.visible_geometry_m2+ +r.screened_geometry_m2+ +r.uncertain_geometry_m2))<.1);
   }
   const visible=rows.reduce((a,r)=>a+ +r.visible_geometry_m2,0),radius=rows.reduce((a,r)=>a+ +r.radius_geometry_m2,0),count=rows.reduce((a,r)=>a+ +r.visible_features,0);
   assert.ok(visible>0&&count>0);console.log("MEASURE",source,level,JSON.stringify({rows:rows.length,visible_m2:visible,radius_m2:radius,visible_features:count}));return {rows,visible,radius,count};
  }
  const eq=(a,b)=>{assert.ok(Math.abs(a.visible-b.visible)<.1);assert.ok(Math.abs(a.radius-b.radius)<.1);assert.equal(a.count,b.count);};
  const fb=await report("physical","land");eq(fb,await report("physical","municipality"));eq(fb,await report("physical","province"));
  const cad=await report("cadastre","land");eq(cad,await report("cadastre","municipality"));eq(cad,await report("cadastre","province"));
  assert.equal(await page.locator("#veStatsResults .ve-chart-ring").count()>0,true);
  await page.evaluate(()=>{if(!document.documentElement.lang.startsWith("en"))document.getElementById("langbtn").click();});
  await page.waitForFunction(()=>document.querySelector("#veStatsViewshedSource option:checked")?.textContent.includes("Cadastre"));
  await page.setViewportSize({width:390,height:844});assert.equal(await page.locator("#veStatsResults table").count(),1);
  console.log("PASS real computed radius, original FB and cadastre geometries, reconciliation across all three administrative levels, CSV, charts, bilingual controls and mobile layout.");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
