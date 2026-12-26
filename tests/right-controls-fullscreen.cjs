const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const live=process.env.LIVE==="1";
const launch=()=>chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
async function open(browser,mobile=false){
 const page=await browser.newPage(mobile?{viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1}:{viewport:{width:1280,height:850}});
 page.on("pageerror",e=>console.log("Browser:",e.message));
 if(mobile)await page.addInitScript(()=>{
   // Model a phone browser without the native Fullscreen API (e.g. Safari).
   for(const name of ["requestFullscreen","webkitRequestFullscreen"])try{Object.defineProperty(Element.prototype,name,{value:undefined,configurable:true});}catch(_){}
 });
 await page.goto("https://via-eolica.github.io/?right-controls-test="+Date.now(),{waitUntil:"domcontentloaded",timeout:120000});
 await page.waitForFunction(()=>typeof map!=="undefined"&&map.loaded&&document.getElementById("vePolygonStatsButton")&&document.querySelector("#map .maplibregl-ctrl-bottom-right .maplibregl-ctrl-group"),{},{timeout:90000});
 if(!live){await page.addStyleTag({path:"right-controls-fullscreen.css"});await page.addScriptTag({path:"right-controls-fullscreen.js"});}
 await page.waitForFunction(()=>document.querySelector("#fsbtn")?.dataset.veFullscreenReady==="1",{},{timeout:20000});
 if(await page.locator("#panelclose").isVisible()&&!await page.locator("#rightui").isVisible())await page.locator("#panelclose").click();
 await page.locator("#fsbtn").waitFor({state:"visible",timeout:15000});
 return page;
}
const hidden=page=>page.waitForFunction(()=>document.documentElement.dataset.veRightControls==="hidden"&&getComputedStyle(document.getElementById("rightui")).visibility==="hidden",{},{timeout:11000});
const shown=page=>page.waitForFunction(()=>document.documentElement.dataset.veRightControls==="visible"&&getComputedStyle(document.getElementById("rightui")).visibility==="visible",{},{timeout:10000});
async function edges(page,mobile){
 const data=await page.evaluate(()=>{
   const sels=["#langbtn","#veThemePanel","#thmseg","#veSceneOverride","#rightui > .seg","#veToolsButton","#bmbtn","#fsbtn","#rulerbtn","#vePolygonStatsButton","#map .maplibregl-ctrl-bottom-right > .maplibregl-ctrl-group","#map .maplibregl-ctrl-bottom-right > .maplibregl-ctrl-attrib","#map .maplibregl-ctrl-top-right > .maplibregl-ctrl"];
   const right=document.querySelector("#rightui").getBoundingClientRect().right;
   const controls=sels.flatMap(s=>[...document.querySelectorAll(s)].map(e=>{const b=e.getBoundingClientRect(),c=getComputedStyle(e);return {id:e.id||e.className,right:b.right,width:b.width,visible:b.width>0&&b.height>0&&c.visibility==="visible"};})).filter(x=>x.visible);
   return {right,viewport:innerWidth,controls};
 });
 console.log("Alignment",mobile?"mobile":"desktop",JSON.stringify(data));
 assert.ok(data.controls.length>=8);
 for(const x of data.controls) assert.ok(Math.abs(x.right-data.right)<=2.1, x.id+" right="+x.right+" expected="+data.right);
 assert.ok(data.viewport-data.right>=9 && data.viewport-data.right<=20);
}
async function menuEdge(page,button,menu){
 await page.locator(button).click();
 await page.locator(menu).waitFor({state:"visible",timeout:10000});
 let b=await page.locator(menu).boundingBox(),r=await page.locator("#rightui").boundingBox();
 assert.ok(Math.abs((b.x+b.width)-(r.x+r.width))<=2.1,"menu edge: "+menu);
 assert.ok(b.y>=-1&&b.y+b.height<=await page.evaluate(()=>innerHeight)+2,"menu outside viewport: "+menu);
 await page.locator(button).click();
 await page.locator(menu).waitFor({state:"hidden",timeout:10000});
}
(async()=>{
 let browser=await launch();
 try{
 const page=await open(browser);
 await edges(page,false);
 await menuEdge(page,"#veToolsButton","#veToolsMenu");
 await menuEdge(page,"#bmbtn","#bmpanel");
 await menuEdge(page,"#rulerbtn","#veMeasureMenu");
 await page.evaluate(()=>{window.veTestTouches=0;document.getElementById("map").addEventListener("click",()=>window.veTestTouches++,true);});
 await page.locator("#fsbtn").click();await hidden(page);
 assert.equal(await page.evaluate(()=>document.documentElement.dataset.veFullscreen),"native");
 assert.ok(await page.evaluate(()=>!!document.fullscreenElement));
 assert.ok(await page.locator("#map .maplibregl-ctrl-bottom-right .maplibregl-ctrl-group").evaluateAll(els=>els.length>0&&els.every(e=>getComputedStyle(e).visibility==="hidden")));
 assert.ok(await page.locator("#map .maplibregl-ctrl-attrib-inner").evaluateAll(els=>els.some(e=>getComputedStyle(e).display!=="none")));
 await page.mouse.move(350,350);await shown(page);await edges(page,false);
 await hidden(page);await page.mouse.click(350,350);await shown(page);
 assert.ok(await page.evaluate(()=>veTestTouches>0),"map click must still reach map");
 await page.locator("#veToolsButton").click();await page.locator("#veToolsMenu").waitFor({state:"visible"});await page.waitForTimeout(4400);
 assert.equal(await page.evaluate(()=>document.documentElement.dataset.veRightControls),"visible","open controls must not disappear");
 await page.locator("#veToolsButton").click();await page.mouse.move(340,350);await hidden(page);
 await page.mouse.move(300,300);await shown(page);
 await page.locator("#fsbtn").click();
 await page.waitForFunction(()=>!document.documentElement.dataset.veFullscreen&&!document.fullscreenElement,{},{timeout:15000});
 await page.waitForTimeout(4400);assert.ok(await page.locator("#rightui").isVisible());
 console.log("PASS: native fullscreen entry/exit, shared right edge for top/bottom controls, menus, mouse movement, click-through, idle hide, and no hiding in normal mode.");
 await page.close();
 const phone=await open(browser,true);await edges(phone,true);
 await phone.locator("#fsbtn").tap();await hidden(phone);
 assert.equal(await phone.evaluate(()=>document.documentElement.dataset.veFullscreen),"immersive");
 await phone.touchscreen.tap(155,400);await shown(phone);await edges(phone,true);
 await hidden(phone);await phone.touchscreen.tap(155,400);await shown(phone);
 await phone.locator("#fsbtn").tap();
 await phone.waitForFunction(()=>!document.documentElement.dataset.veFullscreen,{},{timeout:15000});
 assert.ok(await phone.locator("#rightui").isVisible());
 console.log("PASS: smartphone touch anywhere, repeated automatic hiding and immersive fallback on browsers lacking native fullscreen.");
 await phone.close();
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1);});
