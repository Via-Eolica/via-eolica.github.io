/* Real Chromium DOM with a deterministic PMTiles reader double; no external tile requests. */
const assert=require("node:assert/strict");
const fs=require("node:fs");
const http=require("node:http");
const path=require("node:path");
const {chromium}=require("playwright");
const root=path.resolve(__dirname,"..");
const fixture=`<!doctype html><html><meta charset="utf-8"><div id="panel"></div><div id="ctrhair">+</div><script>
window.lookupCount=0;window.blockGrid=false;window.veGridFeatureAt=()=>window.blockGrid?{source:"joining"}:null;
class FakeMap {
 constructor(){this.events={};this.layers={};this.sources={};}
 on(k,f){(this.events[k]??=[]).push(f);}
 once(k,f){this.on(k,f);}
 emit(k,e={}){for(const f of this.events[k]||[])f(e);}
 getStyle(){return {layers:Object.values(this.layers)};}
 getLayer(k){return this.layers[k];}
 getSource(k){return this.sources[k];}
 addSource(k,v){this.sources[k]=v;}
 addLayer(v){this.layers[v.id]=v;}
 setLayoutProperty(k,p,v){(this.layers[k].layout??={})[p]=v;}
 setPaintProperty(k,p,v){this.layers[k].paint[p]=v;}
 isSourceLoaded(){return true;}
 queryRenderedFeatures(){return [];}
}
window.map=new FakeMap();
window.pmtiles={Protocol:class {add(){}},PMTiles:class {async getHeader(){return {minZoom:0,maxZoom:12,minLon:20,maxLon:30,minLat:40,maxLat:45};}}};
window.maplibregl={addProtocol(){},MercatorCoordinate:{fromLngLat:v=>v},Popup:class{
 constructor(opts){this.opts=opts;}
 setLngLat(v){this.pos=v;return this;}
 setDOMContent(el){this.el=el;return this;}
 addTo(){this.el.dataset.hint=this.opts.className?"hover":"click";this.el.dataset.lng=String(this.pos.lng);document.body.append(this.el);return this;}
 remove(){this.el?.remove();}
}};
window.pointer=(type,lng=25,lat=42)=>map.emit(type,{point:{x:50,y:50},lngLat:{lng,lat}});
</script><script defer src="/flh-overlays.js"></script></html>`;
const reader=`export async function readFlhCell(archive,z,p){
  window.lookupCount++;
  await new Promise(resolve=>setTimeout(resolve,p.lng===26?180:15));
  return p.lng===28?undefined:2500+Math.round((p.lng-25)*100);
}`;
(async()=>{
 const srv=http.createServer((req,res)=>{
   const u=new URL(req.url,"http://localhost");
   if(u.pathname==="/"){res.setHeader("content-type","text/html; charset=utf-8");return res.end(fixture);}
   if(u.pathname==="/flh-cell-values.mjs"){res.setHeader("content-type","text/javascript");return res.end(reader);}
   if(u.pathname==="/flh-overlays.js"){res.setHeader("content-type","text/javascript");return res.end(fs.readFileSync(path.join(root,"flh-overlays.js")));}
   res.writeHead(404);res.end();
 });
 await new Promise(r=>srv.listen(0,"127.0.0.1",r));let browser;
 try{
   browser=await chromium.launch({headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
   const page=await browser.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));
   await page.goto("http://127.0.0.1:"+srv.address().port);
   await page.locator('#veFlhPanel summary').click();
   await page.locator('#veFlhPanel input[value="flh-pgn"]').check();
   await page.waitForFunction(()=>map.getLayer("flh-pgn-detail"));
   assert.equal(await page.locator("#veFlhCrosshairValue").count(),0);
   await page.evaluate(()=>{map.emit("move");map.emit("moveend");map.emit("resize");});
   await page.waitForTimeout(120);
   assert.equal(await page.evaluate(()=>lookupCount),0,"camera movement must not read FLH");
   await page.evaluate(()=>pointer("mousemove",25));
   await page.waitForSelector('[data-hint="hover"]');
   assert.match((await page.locator('[data-hint="hover"]').textContent()).replace(/\s/g,""),/FLH2500/);
   await page.evaluate(()=>pointer("mousemove",25.5));
   await page.waitForSelector('[data-hint="hover"][data-lng="25.5"]');
   assert.match((await page.locator('[data-hint="hover"]').textContent()).replace(/\s/g,""),/FLH2550/);
   // Slow lookup must not resurrect the hint after leaving the map.
   await page.evaluate(()=>pointer("mousemove",26));
   await page.waitForFunction(()=>lookupCount>=3);
   await page.evaluate(()=>pointer("mouseout"));
   await page.waitForTimeout(220);
   assert.equal(await page.locator('[data-hint="hover"]').count(),0);
   await page.evaluate(()=>pointer("mousemove",28));
   await page.waitForFunction(()=>lookupCount>=4);
   await page.waitForTimeout(100);
   assert.equal(await page.locator('[data-hint="hover"]').count(),0,"no cell, no hint");
   await page.evaluate(()=>pointer("click",25));
   await page.waitForSelector('[data-hint="click"]');
   assert.match((await page.locator('[data-hint="click"]').textContent()).replace(/\s/g,""),/FLH2500/);
   await page.evaluate(()=>{window.blockGrid=true;pointer("mousemove",25);});
   await page.waitForTimeout(150);
   assert.equal(await page.locator('[data-hint="hover"]').count(),0,"grid has priority over FLH");
   await page.evaluate(()=>{window.blockGrid=false;pointer("mousemove",25);});
   await page.waitForSelector('[data-hint="hover"]');
   await page.locator('#veFlhPanel input[value="flh-pgn"]').uncheck();
   assert.equal(await page.locator('[data-hint="hover"]').count(),0);
   assert.deepEqual(errors,[]);
   console.log("PASS: exact cell hover, no crosshair readout, mouseout/stale lookup, click, and grid priority.");
 }finally{if(browser)await browser.close();srv.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
