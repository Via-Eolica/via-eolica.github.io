const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const fs=require("node:fs");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:850}});
  page.on("pageerror",e=>console.log("Browser:",e.message));
  await page.addInitScript(()=>{
   HTMLMediaElement.prototype.play=function(){this.dataset.testPlaying="true";return Promise.resolve();};
   HTMLMediaElement.prototype.pause=function(){this.dataset.testPlaying="false";};
   HTMLMediaElement.prototype.load=function(){};
  });
  const html=fs.readFileSync("/tmp/via-legend-index.html","utf8");
  await page.route(/^https:\/\/via-eolica\.github\.io\/(?:\?.*)?$/,r=>r.fulfill({contentType:"text/html; charset=utf-8",body:html}));
  for(const path of ["regional-cadastre.js","map-legend.js","map-legend.css","scene-nature-audio.js","ve-language.js"]){
   await page.route(new RegExp("/"+path.replaceAll(".","\\.")+"(?:\\?|$)"),r=>r.fulfill({contentType:path.endsWith(".css")?"text/css":"application/javascript",body:fs.readFileSync(path,"utf8")}));
  }
  await page.goto("https://via-eolica.github.io/?legend-test=1",{waitUntil:"domcontentloaded",timeout:120000});
  await page.waitForFunction(()=>typeof map!=="undefined"&&map.loaded&&document.getElementById("veCadastreToggle")&&document.getElementById("veMapLegend")&&document.getElementById("veNatureAudio")&&document.getElementById("veWindProjectsToggle")&&!document.getElementById("veWindProjectsToggle").disabled&&typeof window.veShareCadastreGet==="function",{},{timeout:120000});
  await page.evaluate(()=>{
   window.closePanel?.();
   const panel=document.getElementById("panel");
   const disable=cb=>{if(cb?.checked||cb?.indeterminate){if(!cb)return;cb.checked=false;cb.dispatchEvent(new Event("change",{bubbles:true}));}};
   for(const id of ["veWindProjectsToggle","vePhysicalEnabled","veNatBirdsToggle","veNatHabitatsToggle","veChmToggle"])disable(document.getElementById(id));
   for(const selector of ["#soilPanel input[type=checkbox]:not(.ve-flat-main-check)","#mosvPanel input[type=checkbox]:not(.ve-flat-main-check)","#veFlhPanel input[type=checkbox]","#veJicaPanel input[data-jica]","#veGeologicalPanel input[type=checkbox]","#veEsoPanel input[data-eso-source]"])for(const cb of panel.querySelectorAll(selector))disable(cb);
   const gwa=document.getElementById("gwaChoice");if(gwa?.value){gwa.value="";gwa.dispatchEvent(new Event("change",{bubbles:true}));}
  });
  await page.waitForTimeout(1000);
  assert.equal(await page.locator("#veCadastreDisplayMode").inputValue(),"outline");
  const scope=await page.evaluate(()=>{
   const change=(id,value)=>{const el=document.getElementById(id);el.value=value;el.dispatchEvent(new Event("change",{bubbles:true}));};
   change("veCadastreProvince","Варна");
   const municipality=document.getElementById("veCadastreMunicipality").options[1].value;change("veCadastreMunicipality",municipality);
   const land=document.getElementById("veCadastreLand").options[1].value;change("veCadastreLand",land);
   document.getElementById("veCadastreToggle").click();
   return {p:"Варна",m:municipality,l:land};
  });
  const state=()=>page.evaluate(()=>window.veShareCadastreGet());
  let record=await state();
  assert.equal(record.mode,"outline");assert.equal(record.enabled,true);
  assert.deepEqual(record.themes.filter(t=>t.on).map(t=>t.id),["outline"]);
  assert.ok(record.themes.every(t=>t.p===scope.p&&t.m===scope.m&&t.l===scope.l));
  await page.evaluate(()=>{const mode=document.getElementById("veCadastreDisplayMode");mode.value="territory";mode.dispatchEvent(new Event("change",{bubbles:true}));});
  record=await state();assert.equal(record.mode,"territory");assert.deepEqual(record.themes.filter(t=>t.on).map(t=>t.id),["territory"]);
  assert.ok(record.themes.every(t=>t.p===scope.p&&t.m===scope.m&&t.l===scope.l));
  await page.evaluate(record=>window.veShareCadastreSet(record),record);
  assert.deepEqual(await state(),record);
  // A single color-coded layer exposes a manually controlled map legend.
  await page.evaluate(()=>map.jumpTo({zoom:8,center:[27.5,43.2],pitch:0}));
  const button=page.locator("#veMapLegendButton"),popup=page.locator("#veMapLegend");
  await button.waitFor({state:"visible",timeout:15000});
  assert.equal(await button.getAttribute("aria-expanded"),"false");
  await popup.waitFor({state:"hidden"});
  const rect=await button.boundingBox(),vh=await page.evaluate(()=>innerHeight);
  assert.ok(rect.x>=0&&rect.x<=20&&vh-rect.y-rect.height<25);
  await button.click();
  await popup.waitFor({state:"visible"});
  assert.equal(await button.getAttribute("aria-expanded"),"true");
  const legendRect=await popup.boundingBox();
  assert.ok(legendRect.x>=0&&legendRect.x<=20&&legendRect.y+legendRect.height<=rect.y);
  assert.ok(await popup.locator(".ve-map-legend-row").count()>0);
  await page.waitForTimeout(4600);
  assert.ok(await popup.isVisible(),"Legend must remain open after the former timeout");
  await page.evaluate(()=>map.jumpTo({bearing:map.getBearing()+10}));
  await page.waitForTimeout(400);
  assert.ok(await popup.isVisible(),"Map movement must not close the opened legend");
  await button.click();
  await popup.waitFor({state:"hidden"});
  await page.evaluate(()=>map.jumpTo({bearing:map.getBearing()+10}));
  await page.waitForTimeout(400);
  assert.ok(!(await popup.isVisible()),"Map movement must not reopen the closed legend");
  await page.evaluate(()=>document.getElementById("veNatBirdsToggle").click());
  await button.waitFor({state:"hidden",timeout:10000});
  await popup.waitFor({state:"hidden"});
  await page.evaluate(()=>document.getElementById("veCadastreToggle").click());
  await button.waitFor({state:"visible",timeout:10000});
  await popup.waitFor({state:"hidden"});
  await button.click();
  await popup.waitFor({state:"visible"});
  for(const lang of ["en","bg"]){
   if(await page.evaluate(()=>document.documentElement.lang)!==lang)await page.evaluate(()=>document.getElementById("langbtn").click());
   await page.waitForFunction(lang=>document.documentElement.lang===lang&&document.getElementById("veMapLegendButton").textContent===(lang==="en"?"Legend":"Легенда"),lang);
   assert.ok(await popup.isVisible());
  }
  await page.setViewportSize({width:390,height:844});
  const mobile=await button.boundingBox(),mobilePopup=await popup.boundingBox();
  assert.ok(mobile&&mobile.x<=20&&844-mobile.y-mobile.height<25);
  assert.ok(mobilePopup&&mobilePopup.x>=0&&mobilePopup.x+mobilePopup.width<=390&&mobilePopup.y+mobilePopup.height<=mobile.y);
  await page.setViewportSize({width:1280,height:850});
  await page.evaluate(()=>document.getElementById("veNatHabitatsToggle").click());
  await button.waitFor({state:"hidden",timeout:10000});
  await popup.waitFor({state:"hidden"});
  await page.evaluate(()=>{for(const id of ["veNatBirdsToggle","veNatHabitatsToggle"]){const cb=document.getElementById(id);if(cb.checked)cb.click();}});
  await button.waitFor({state:"hidden",timeout:10000});
  console.log("PASS cadastre outline default, thematic mode, common province/municipality/land, sharing, manual bottom-left legend, mobile, language and multiple-layer suppression");
  for(const lang of ["en","bg"]){
   if(await page.evaluate(()=>document.documentElement.lang)!==lang)await page.evaluate(()=>document.getElementById("langbtn").click());
   await page.waitForFunction(lang=>document.documentElement.lang===lang&&document.getElementById("veCadastreDisplayMode").value==="territory",lang);
  }
  assert.ok((await state()).themes.every(t=>t.p===scope.p&&t.m===scope.m&&t.l===scope.l));
  await page.evaluate(()=>{map.jumpTo({zoom:8,pitch:0});document.getElementById("to3d").click();});
  await page.waitForFunction(()=>document.getElementById("veNatureAudio")?.dataset.playing==="false");
  await page.evaluate(()=>map.jumpTo({zoom:15,pitch:0}));
  await page.waitForFunction(()=>document.getElementById("veNatureAudio")?.dataset.playing==="true",{},{timeout:15000});
  await page.evaluate(()=>map.jumpTo({zoom:8,pitch:0}));
  await page.waitForFunction(()=>document.getElementById("veNatureAudio")?.dataset.playing==="false",{},{timeout:15000});
  await page.evaluate(()=>map.jumpTo({zoom:15,pitch:0}));
  await page.waitForFunction(()=>document.getElementById("veNatureAudio")?.dataset.playing==="true",{},{timeout:15000});
  await page.evaluate(()=>document.getElementById("veNatureAudioButton").click());
  await page.waitForFunction(()=>document.getElementById("veNatureAudio")?.dataset.playing==="false");
  await page.evaluate(()=>{map.jumpTo({zoom:8,pitch:0});map.jumpTo({zoom:15,pitch:0});});
  await page.waitForTimeout(600);
  assert.equal(await page.locator("#veNatureAudio").getAttribute("data-playing"),"false");
  console.log("PASS BG → EN → BG preserving scope; natural sound close-scale gate, automatic pause/resume and manual mute");
  await page.close();
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1);});
