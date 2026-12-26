const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const {chromium}=require("playwright-core");
const html='<!doctype html><html lang="bg"><meta name="viewport" content="width=device-width, initial-scale=1"><style>:root{--accent:#2563eb;--glass-strong:#fff;--glass-bg:#f5f6f7;--border:#aaa;--fg:#222;--hover:#e7eefb;--muted:#555}body{margin:0}#leftui{position:absolute;left:10px;top:10px}#rightui{position:absolute;right:10px;top:10px}.seg{display:inline-flex;height:38px;border:1px solid #aaa;border-radius:20px;overflow:hidden}.seg a{display:flex;padding:10px;cursor:pointer}.seg a.on{background:#2563eb;color:#fff}</style><link rel="stylesheet" href="/3d-gesture-help.css"><div id="leftui"><div id="panel"><div class="psec"><div data-i18n="hint" class="pln-hint">десен бутон = въртене/наклон</div></div></div></div><div id="rightui"><span class="seg"><a id="to2d" class="on">2D</a><a id="to3d">3D</a></span></div><script>window.wxMode="2d";window.map={on(){}};window.wxSetMode=m=>{window.wxMode=m;document.getElementById("to3d").classList.toggle("on",m==="3d");document.getElementById("to2d").classList.toggle("on",m==="2d")};document.getElementById("to2d").onclick=()=>wxSetMode("2d");document.getElementById("to3d").onclick=()=>wxSetMode("3d");</script><script src="/3d-gesture-help.js"></script></html>';
const files={"3d-gesture-help.js":"application/javascript","3d-gesture-help.css":"text/css"};
const server=http.createServer((req,res)=>{
 if(req.url==="/"){res.writeHead(200,{"content-type":"text/html; charset=utf-8"});res.end(html);return;}
 const name=req.url.slice(1);
 if(!files[name]){res.writeHead(404);res.end();return;}
 res.writeHead(200,{"content-type":files[name]});res.end(fs.readFileSync(path.join(process.cwd(),name)));
});
(async()=>{
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 try {
 const url="http://127.0.0.1:"+server.address().port;
 const desk=await browser.newPage({viewport:{width:1440,height:900}});
 await desk.goto(url);const dbox=desk.locator("#ve3dGestureHelp"),dhelp=desk.locator("#ve3dHelpButton");
 assert.equal(await desk.locator("#panel [data-i18n=hint]").count(),0);
 assert.equal(await dbox.isVisible(),false);assert.equal(await dhelp.isVisible(),false);
 await desk.locator("#to3d").click();await dbox.waitFor();
 assert.equal(await dbox.getAttribute("data-input"),"mouse");assert.ok(await desk.locator("#ve3dHelpDesktop").isVisible());assert.equal(await desk.locator("#ve3dHelpTouch").isVisible(),false);
 await dbox.waitFor({state:"hidden",timeout:17000});assert.ok(await dhelp.isVisible());
 await dhelp.click();await dbox.waitFor();await desk.keyboard.press("Escape");assert.equal(await dbox.isVisible(),false);
 await dhelp.click();await desk.locator("#ve3dHelpClose").click();assert.equal(await dbox.isVisible(),false);
 await desk.locator("#to2d").click();assert.equal(await dhelp.isVisible(),false);
 await desk.locator("#to3d").click();await dbox.waitFor();await desk.evaluate(()=>document.documentElement.lang="en");await desk.waitForFunction(()=>document.getElementById("ve3dHelpTitle").textContent==="3D navigation");
 await desk.locator("#to2d").click();assert.equal(await dbox.isVisible(),false);
 const mobile=await browser.newPage({viewport:{width:320,height:680},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 await mobile.goto(url);await mobile.locator("#to3d").tap();
 const box=mobile.locator("#ve3dGestureHelp");await box.waitFor();
 assert.equal(await box.getAttribute("data-input"),"touch");
 assert.equal(await mobile.locator("#ve3dHelpDesktop").isVisible(),false);
 assert.equal(await mobile.locator("#ve3dHelpTouch").isVisible(),true);
 assert.equal(await box.locator(".ve-3d-finger").count(),4);
 const anim=await box.locator(".ve-3d-touch-pair").evaluateAll(els=>els.map(e=>getComputedStyle(e).animationName));
 assert.deepEqual(anim,["ve3d-rotate","ve3d-tilt"]);
 const rect=await box.boundingBox();assert.ok(rect.x>=0&&rect.x+rect.width<=320&&rect.y>=0&&rect.y+rect.height<=680,JSON.stringify(rect));
 await mobile.emulateMedia({reducedMotion:"reduce"});
 assert.deepEqual(await box.locator(".ve-3d-touch-pair").evaluateAll(es=>es.map(e=>getComputedStyle(e).animationName)),["none","none"]);
 await mobile.locator("#ve3dHelpClose").tap();assert.equal(await box.isVisible(),false);
 await mobile.locator("#ve3dHelpButton").tap();await box.waitFor();
 await mobile.evaluate(()=>document.getElementById("leftui").classList.add("panelopen"));assert.equal(await box.isVisible(),false);
 await mobile.evaluate(()=>document.getElementById("leftui").classList.remove("panelopen"));await box.waitFor();
 await mobile.locator("#to2d").tap();assert.equal(await box.isVisible(),false);assert.equal(await mobile.locator("#ve3dHelpButton").isVisible(),false);
 console.log("PASS: legacy note removed, 3D-only automatic desktop help and timed dismissal, reopen/close, language, two animated mobile gestures, reduced motion, 320px fit, and no overlap with open sidebar.");
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);server.close();process.exitCode=1;});
