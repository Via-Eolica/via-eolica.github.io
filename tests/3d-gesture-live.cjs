const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
 try{
 for(const touch of [false,true]){
   const page=await browser.newPage(touch?{viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1}:{viewport:{width:1440,height:1000}});
   page.on("pageerror",e=>console.log("Page error:",e.message));
   await page.goto("https://via-eolica.github.io/?3d-gesture-help-test=20261226",{waitUntil:"domcontentloaded",timeout:120000});
   await page.waitForFunction(()=>typeof map!=="undefined"&&map&&map.getStyle?.()&&window.wxMode==="2d",{},{timeout:120000});
   if(process.env.LIVE!=="1"){
    await page.addStyleTag({path:"3d-gesture-help.css"});
    await page.addScriptTag({path:"3d-gesture-help.js"});
   }
   const help=page.locator("#ve3dHelpButton"),box=page.locator("#ve3dGestureHelp");
   await help.waitFor({state:"attached"});
   assert.equal(await page.locator("#panel [data-i18n=hint]").count(),0);
   assert.equal(await help.isVisible(),false);assert.equal(await box.isVisible(),false);
   await page.locator("#to3d").click();await box.waitFor({timeout:30000});
   assert.equal(await page.evaluate(()=>window.wxMode),"3d");
   assert.equal(await box.getAttribute("data-input"),touch?"touch":"mouse");
   const controls=await page.evaluate(()=>({maxPitch:map.getMaxPitch(),drag:map.dragRotate.isEnabled(),touchPitch:map.touchPitch.isEnabled(),touchRotate:map.touchZoomRotate.isEnabled()}));
   assert.ok(controls.maxPitch>=60&&controls.drag&&controls.touchPitch&&controls.touchRotate,JSON.stringify(controls));
   if(touch){
    assert.equal(await page.locator("#ve3dHelpTouch").isVisible(),true);assert.equal(await page.locator("#ve3dHelpDesktop").isVisible(),false);
    assert.deepEqual(await box.locator(".ve-3d-touch-pair").evaluateAll(els=>els.map(e=>getComputedStyle(e).animationName)),["ve3d-rotate","ve3d-tilt"]);
    const rect=await box.boundingBox();assert.ok(rect.x>=0&&rect.x+rect.width<=390&&rect.y>=0&&rect.y+rect.height<=844,JSON.stringify(rect));
   }else{
    assert.equal(await page.locator("#ve3dHelpDesktop").isVisible(),true);assert.equal(await page.locator("#ve3dHelpTouch").isVisible(),false);
   }
   await page.locator("#ve3dHelpClose").click();assert.equal(await box.isVisible(),false);await help.click();await box.waitFor();
   await page.locator("#to2d").click();await box.waitFor({state:"hidden"});assert.equal(await help.isVisible(),false);
   assert.equal(await page.evaluate(()=>window.wxMode),"2d");
   console.log("PASS: actual Via Eolica "+(touch?"mobile animated two-finger rotate/tilt help":"desktop mouse help")+"; no legacy sidebar hint; actual MapLibre 3D handlers enabled and unchanged; help only in 3D.");
   await page.close();
 }
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1);});
