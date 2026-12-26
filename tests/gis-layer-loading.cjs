const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--no-sandbox"]});
try{
 const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:"no-preference"});
 await page.setContent('<html lang="bg"><body></body></html>');
 await page.addStyleTag({path:"gis-layer-loading.css"});await page.addScriptTag({path:"gis-layer-loading.js"});
 await page.evaluate(()=>{
  const subscriptions={},loaded={p:false,c:false,d:false};
  const m={on:(ev,cb)=>(subscriptions[ev]||=[]).push(cb),getSource:()=>({}),isSourceLoaded:id=>loaded[id],fire:(ev,id,key)=>{for(const cb of subscriptions[ev]||[])cb({sourceId:id,...(key==null?{}:{coord:{key}})})}};
  window.m=m;window.loaded=loaded;window.retries=0;
  window.p=veLayerLoading.create({id:"physical",map:m,active:()=>true,tileSource:()=>"p",labels:["Физически блокове","Physical blocks"],retry:()=>window.retries++});
  window.c=veLayerLoading.create({id:"cadastre",map:m,active:()=>true,tileSource:()=>"c",labels:["Кадастър","Cadastre"],retry:()=>window.retries++});
  p.beginTiles();c.beginTiles();
  for(let i=1;i<=5;i++)m.fire("sourcedataloading","p",i);
  for(let i=1;i<=4;i++)m.fire("sourcedataloading","c",i);
  m.fire("sourcedata","p",1);m.fire("sourcedata","p",2);m.fire("sourcedata","c",1);
 });
 const pct=id=>page.locator("#veGISLoad-"+id+" .ve-gis-load-percent").textContent();
 assert.equal(await pct("physical"),"40%");assert.equal(await pct("cadastre"),"25%");
 assert.equal(await page.locator("#veGISLoadNotices .ve-gis-rotor:visible").count(),2);
 assert.equal(await page.locator("#veGISLoad-cadastre .ve-gis-rotor").evaluate(e=>getComputedStyle(e).animationName),"ve-gis-spin");
 assert.equal(await page.locator("#veGISLoad-cadastre .ve-gis-blade").count(),3);
 await page.evaluate(()=>{m.fire("sourcedataabort","p",5);m.fire("sourcedata","p",3);m.fire("sourcedata","p",4);});
 assert.equal(await pct("physical"),"99%");
 await page.evaluate(()=>{loaded.p=true;m.fire("idle");});
 assert.equal(await pct("physical"),"100%");assert.equal(await pct("cadastre"),"25%");
 await page.evaluate(()=>m.fire("error","c"));
 assert.equal(await page.locator("#veGISLoad-cadastre").getAttribute("data-state"),"error");
 assert.notEqual(await pct("cadastre"),"100%");await page.locator("#veGISLoad-cadastre button").click();
 assert.equal(await page.evaluate(()=>retries),1);
 await page.evaluate(()=>{c.beginParts(1000,7);c.advanceParts(7,250);});
 assert.equal(await pct("cadastre"),"25%");
 await page.evaluate(()=>{c.advanceParts(6,250);c.advanceParts(7,750);c.finishParts(7,"d");});
 assert.equal(await pct("cadastre"),"99%");await page.waitForTimeout(200);assert.equal(await pct("cadastre"),"99%");
 await page.evaluate(()=>{loaded.d=true;m.fire("idle");});
 assert.equal(await pct("cadastre"),"100%");
 await page.waitForTimeout(1600);assert.equal(await page.locator("#veGISLoadNotices .ve-gis-load-row:visible").count(),0);
 await page.evaluate(()=>{loaded.p=false;m.fire("sourcedataloading","p",77);});await page.emulateMedia({reducedMotion:"reduce"});
 assert.equal(await page.locator("#veGISLoad-physical .ve-gis-rotor").evaluate(e=>getComputedStyle(e).animationName),"none");
 console.log("PASS: independent real event-based percentages, cancellation, authoritative completion, weighted verified-file progress, retry, rotor and reduced-motion behavior.");
}finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
