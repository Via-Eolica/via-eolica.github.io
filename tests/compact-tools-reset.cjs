const { chromium }=require("playwright-core");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const live=process.env.LIVE==="1";
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
 try{
  for(const mobile of [false,true]){
   const page=await browser.newPage(mobile?{viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1}:{viewport:{width:1280,height:850}});
   page.on("pageerror",e=>console.log("Browser:",e.message));
   if(!live){
    await page.route(/\/top-right-tools\.js(?:\?|$)/,r=>r.fulfill({contentType:"application/javascript",body:fs.readFileSync("top-right-tools.js","utf8")}));
    await page.route(/\/right-controls-fullscreen\.css(?:\?|$)/,r=>r.fulfill({contentType:"text/css",body:fs.readFileSync("right-controls-fullscreen.css","utf8")}));
   }
   await page.goto("https://via-eolica.github.io/?compact-tools-test="+Date.now(),{waitUntil:"domcontentloaded",timeout:120000});
   await page.waitForFunction(()=>document.querySelector("#veMeasureStatsStack")&&document.querySelector("#vePolygonStatsButton")&&document.querySelector("#rightui #rst"),{},{timeout:90000});
   if(await page.locator("#panelclose").isVisible()&&!await page.locator("#rightui").isVisible())await page.locator("#panelclose").click();
   await page.locator("#rst").waitFor({state:"visible"});
   if(await page.evaluate(()=>document.documentElement.lang)!=="bg")await page.locator("#langbtn").click();
   for(const [lang,label] of [["bg","Нулиране"],["en","Reset"],["bg","Нулиране"]]){
    if(await page.evaluate(()=>document.documentElement.lang)!==lang)await page.locator("#langbtn").click();
    await page.waitForFunction(({lang,label})=>document.documentElement.lang===lang&&document.getElementById("rst")?.getAttribute("aria-label")===label,{lang,label});
    assert.equal(await page.locator("#rst").getAttribute("title"),label);
    const r=await page.locator("#rst").boundingBox(),m=await page.locator("#rulerbtn").boundingBox();
    assert.ok(r&&m);
    assert.ok(Math.abs(r.width-r.height)<1,"reset circular dimensions: "+JSON.stringify(r));
    assert.ok(Math.abs(r.x+r.width-m.x-m.width)<2.1,"right edges");
    assert.ok(r.y>=m.y+m.height&&r.y-(m.y+m.height)<=12,"reset below ruler");
    assert.equal(await page.locator("#veToolsMenu #rst").count(),0);
    await page.locator("#veToolsButton").click();
    await page.locator("#veToolsMenu").waitFor({state:"visible"});
    const menu=await page.locator("#veToolsMenu").boundingBox();
    assert.ok(menu.width<=221&&menu.width>=180,"compact menu width");
    assert.ok(await page.locator("#sharebtn").isVisible());
    assert.ok(await page.locator("#vePolygonStatsButton").isVisible());
    assert.ok(await page.locator("#veToolsMenu").evaluate(el=>el.scrollWidth<=el.clientWidth+1),"no horizontal overflow");
    await page.locator("#veToolsButton").click();
    await page.locator("#veToolsMenu").waitFor({state:"hidden"});
   }
   await page.evaluate(()=>history.replaceState(null,"","/?compact-tools-test=reset"));
   await Promise.all([page.waitForURL(u=>u.pathname==="/"&&!u.search&&!u.hash,{waitUntil:"commit",timeout:25000}),page.locator("#rst").click()]);
   console.log("PASS",mobile?"mobile":"desktop","round aligned reset, compact menu, BG → EN → BG, share/statistics retained, reset navigation");
   await page.close();
  }
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1);});
