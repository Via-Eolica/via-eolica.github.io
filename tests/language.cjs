const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{chromium}=require("playwright-core");
const root=path.resolve(process.argv[2]||".");
const html='<!doctype html><html lang="bg"><head><meta charset="utf-8"></head><body><button id="langbtn">EN</button><div id="panel"><div id="veChmStatus">Зареждане на 3D растителност… 2/5</div><input id="veChmToggle" type="checkbox" checked><div id="vePhysicalPanel"><details><summary>МЗХ · Физически блокове (2025)</summary><label><input id="blocks" type="checkbox" checked data-usagebul="Обработваеми земи">Покажи физическите блокове</label><details><summary>Земеделски земи</summary><label><input type="checkbox" data-usagebul="Обработваеми земи" checked>Обработваеми земи</label></details></details></div><select id="layer"><option>Почвена карта</option></select></div><div id="info" title="Текущо местоположение">Грешка при зареждане: Невалиден GeoJSON:</div><div id="value">USAGEBUL: Обработваеми земи</div><div id="amount">595902 м² · 59,59 ха</div></body></html>';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"/usr/bin/chromium",headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 try{
  const page=await browser.newPage();
  page.on("pageerror",error=>console.error(error.message));
  await page.route("http://language.test/**",route=>{
   const name=new URL(route.request().url()).pathname;
   if(name==="/about.html")return route.fulfill({contentType:"text/html; charset=utf-8",body:fs.readFileSync(path.join(root,"about.html"),"utf8")});
   if(name==="/ve-language.js")return route.fulfill({contentType:"application/javascript; charset=utf-8",body:fs.readFileSync(path.join(root,"ve-language.js"),"utf8")});
   return route.fulfill({contentType:"text/html; charset=utf-8",body:html});
  });
  await page.goto("http://language.test/");
  await page.evaluate(()=>document.getElementById("langbtn").onclick=()=>{const l=document.documentElement.lang==="bg"?"en":"bg";document.documentElement.lang=l;localStorage.setItem("lang",l);});
  await page.addScriptTag({path:path.join(root,"ve-language.js")});
  await page.addScriptTag({path:path.join(root,"gis-layer-loading.js")});
  await page.addScriptTag({path:path.join(root,"canopy-loading.js")});
  await page.evaluate(()=>{const progress=window.veCreateCanopyLoading({on(){},getSource(){return null;},isSourceLoaded(){return false;}},{rasterActive:()=>false,volumeActive:()=>true});progress.sync();progress.status({busy:true,total:5,completed:2,errors:0});});
  await page.click("#langbtn");
  await page.waitForFunction(()=>document.querySelector("#info").textContent==="Error loading: Invalid GeoJSON:"&&document.querySelector("#value").textContent==="USAGEBUL: Arable land"&&document.querySelector("#veGISLoad-vegetation-3d .ve-gis-load-title")?.textContent==="3D vegetation"&&document.querySelector("#veGISLoad-vegetation-3d .ve-gis-load-percent")?.textContent==="40%",undefined,{timeout:5000}).catch(async e=>{console.error(await page.evaluate(()=>({lang:document.documentElement.lang,translator:!!window.veI18n,info:document.querySelector("#info")?.textContent,value:document.querySelector("#value")?.textContent,status:document.querySelector("#veChmStatus")?.textContent,toast:document.querySelector("#veGISLoad-vegetation-3d")?.textContent})));throw e;});
  assert.equal(await page.locator("#info").getAttribute("title"),"Current location");
  assert.equal(await page.locator("#layer").inputValue(),"Почвена карта");
  assert.equal(await page.locator("#layer option").textContent(),"Soil map");
  assert.equal(await page.locator("#blocks").getAttribute("data-usagebul"),"Обработваеми земи");
  assert.equal(await page.locator("#amount").textContent(),"595902 m² · 59,59 ha");
  await page.addScriptTag({path:path.join(root,"thematic-flat-controls.js")});
  await page.waitForFunction(()=>document.querySelector("#vePhysicalPanel .ve-flat-title")?.textContent==="MAF · Physical blocks (2025)");
  await page.evaluate(()=>document.getElementById("info").textContent="Готово: 5 пресичания. Отчетът е за състоянието при генерирането.");
  await page.waitForFunction(()=>document.querySelector("#info").textContent==="Done: 5 intersections. The report reflects the state at generation time.");
  await page.click("#langbtn");
  await page.waitForFunction(()=>document.querySelector("#vePhysicalPanel .ve-flat-title")?.textContent==="МЗХ · Физически блокове (2025)"&&document.querySelector("#info").textContent.startsWith("Готово:"));
  assert.equal(await page.locator("#layer option").textContent(),"Почвена карта");
  assert.equal(await page.locator("#blocks").isChecked(),true);
  assert.equal(await page.locator("#value").textContent(),"USAGEBUL: Обработваеми земи");
  assert.equal(await page.locator("#veGISLoad-vegetation-3d .ve-gis-load-title").textContent(),"3D растителност");
  assert.equal(await page.locator("#veGISLoad-vegetation-3d .ve-gis-load-percent").textContent(),"40%");
  await page.click("#langbtn");
  await page.goto("http://language.test/about.html");
  await page.waitForFunction(()=>document.documentElement.lang==="en"&&document.querySelector("h2").textContent==="About the platform"&&document.title.includes("Information and sources"));
  assert.ok(!(await page.locator("main").textContent()).match(/[\u0400-\u04ff]/u),"all information-page copy translated");
  console.log("PASS dynamic EN/BG, late controls, raw data, selection, units and sources page");
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1);});
