/* Run from repo root: node tests/eso-grid-layers.cjs
 * Requires Playwright + Chromium. Uses a MapLibre API test double to verify
 * real browser DOM, gzip fetch, rendering instructions, filters & popups.
 */
const assert=require("node:assert/strict");
const fs=require("node:fs");
const http=require("node:http");
const path=require("node:path");
const {chromium}=require("playwright");
const root=path.resolve(__dirname,"..");
const fixture=`<!doctype html><html lang="bg"><meta charset="utf-8"><link rel="stylesheet" href="/eso-grid-layers.css"><style>
body{margin:0;font:13px system-ui;color:#17212b;background:#eef3f8}#panel{width:260px;max-width:100%;padding:10px;box-sizing:border-box;background:#fff}#veGridPanel{padding:10px 0}
</style><div id="panel"><div class="phead">Тематични слоеве</div><section id="veThemePanel">ТЕМАТИЧНИ КАРТИ</section><section id="veWindProjectsPanel">ВЯТЪРНИ ПАРКОВЕ</section><section id="veGridPanel" class="psec ve-native-layer"><label><input id="native-toggle" type="checkbox"> ЕП И ЕР МРЕЖА</label></section><section id="naturePanel">НАТУРА 2000</section></div>
<script>
class FakeMap {
 constructor(){this.sources={};this.layers={native:{id:"native",type:"line",layout:{visibility:"visible"}}};this.images={};this.events={};this.hits=[];}
 on(k,fn){(this.events[k]??=[]).push(fn);}
 emit(k,e){for(const fn of this.events[k]||[])fn(e);}
 getStyle(){return {layers:Object.values(this.layers)};}
 isStyleLoaded(){return true;}
 addSource(k,v){if(this.sources[k])throw Error("Duplicate source "+k);this.sources[k]=v;}
 getSource(k){return this.sources[k];}
 addLayer(v){if(this.layers[v.id])throw Error("Duplicate layer "+v.id);this.layers[v.id]=structuredClone(v);}
 getLayer(k){return this.layers[k];}
 moveLayer(k,before){const moved=this.layers[k];const entries=Object.entries(this.layers).filter(([id])=>id!==k);const index=before?entries.findIndex(([id])=>id===before):entries.length;entries.splice(index,0,[k,moved]);this.layers=Object.fromEntries(entries);this.emit("styledata");}
 setFilter(k,v){this.layers[k].filter=v;}
 setPaintProperty(k,p,v){this.layers[k].paint[p]=v;}
 setLayoutProperty(k,p,v){(this.layers[k].layout??={})[p]=v;}
 getLayoutProperty(k,p){return this.layers[k].layout?.[p];}
 hasImage(k){return Boolean(this.images[k]);}
 addImage(k,image){this.images[k]=image;}
 queryRenderedFeatures(pos,{layers}){return this.hits.filter(f=>layers.includes(f.layer.id));}
 reset(){this.layers={native:{id:"native",type:"line",layout:{visibility:"visible"}}};this.sources={};this.images={};this.emit("style.load");}
}
window.map=new FakeMap();
window.maplibregl={Popup:class {setLngLat(){return this;}setDOMContent(el){if(this.el?.isConnected)this.el.replaceWith(el);this.el=el;return this;}addTo(){document.body.append(this.el);return this;}remove(){this.el.remove();}}};
</script><script defer src="/eso-grid-layers.js"></script><script defer src="/thematic-layer-order.js"></script></html>`;
function server(){
 return http.createServer((req,res)=>{
   const u=new URL(req.url,"http://localhost");
   if(u.pathname==="/"){res.writeHead(200,{"content-type":"text/html; charset=utf-8"});res.end(fixture);return;}
   const name=u.pathname.slice(1);
   if(!/^(?:eso-grid-layers\.(?:js|css)|thematic-layer-order\.js|data\/eso\/[a-z_]+\.(?:geojson\.gz|json))$/.test(name)){res.writeHead(404);res.end();return;}
   const p=path.join(root,name);if(!fs.existsSync(p)){res.writeHead(404);res.end();return;}
   res.setHeader("content-type",name.endsWith(".js")?"text/javascript":name.endsWith(".css")?"text/css":"application/octet-stream");
   res.end(fs.readFileSync(p));
 });
}
(async()=>{
  const srv=server(); await new Promise(resolve=>srv.listen(0,"127.0.0.1",resolve));
  let browser;
  try{
    browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox","--disable-dev-shm-usage"]});
    const page=await browser.newPage({viewport:{width:420,height:960}});
    const errors=[];const fetched=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.on("console",m=>{if(m.type()==="warning"&&m.text().includes("Via Eolica ESO"))errors.push(m.text());});
    page.on("request",r=>{if(r.url().includes("data/eso/"))fetched.push(r.url());});
    await page.goto("http://127.0.0.1:"+srv.address().port);
    await page.waitForSelector("#veEsoPanel");
    await page.waitForSelector("#panel > #veWindProjectsPanel + #veEsoPanel + #veThemePanel");
    assert.equal(await page.locator("#veGridPanel > #veEsoPanel").count(),0);
    assert.equal(await page.locator("#naturePanel").count(),1);
    assert.equal(await page.locator("[data-eso-source]:checked").count(),0);
    assert.equal(fetched.filter(x=>x.endsWith(".gz")).length,0,"layers must be lazy");
    await page.locator('[data-eso-source="capacity"]').check();
    await page.waitForFunction(()=>map.getLayer("ve-eso-capacity-point"));
    assert.equal(await page.evaluate(()=>map.sources["ve-eso-capacity-points"].data.features.length),447);
    assert.equal(await page.evaluate(()=>map.sources["ve-eso-capacity-lines"].data.features.length),742);
    await page.locator('[data-eso-option="capacity-110"]').uncheck();
    assert.deepEqual(await page.evaluate(()=>map.layers["ve-eso-capacity-point"].filter),["in",["get","voltage"],["literal",[220,400,0]]]);
    await page.locator('[data-eso-option="capacity-lines"]').uncheck();
    assert.equal(await page.evaluate(()=>map.layers["ve-eso-capacity-line"].layout.visibility),"none");
    await page.locator('[data-eso-option="capacity-lines"]').check();
    await page.locator('[data-eso-opacity="capacity"]').evaluate(el=>{el.value="45";el.dispatchEvent(new Event("input",{bubbles:true}));});
    await page.waitForFunction(()=>map.layers["ve-eso-capacity-line"].paint["line-opacity"]===.45);
    assert.equal(await page.evaluate(()=>map.layers["ve-eso-capacity-point"].paint["icon-opacity"]),.45);
    await page.locator('[data-eso-source="joining"]').check();
    await page.waitForFunction(()=>map.getLayer("ve-eso-joining-point"));
    assert.equal(await page.evaluate(()=>map.sources["ve-eso-joining-points"].data.features.length),42);
    assert.equal(await page.evaluate(()=>map.sources["ve-eso-joining-lines"].data.features.length),110);
    assert.equal(await page.locator('[data-eso-option="greenabler"]').count(),1);
    assert.equal(await page.locator('[data-eso-option="joining-110"]').count(),0);
    assert.equal(await page.locator(".ve-eso-rehab-symbol").count(),1);
    assert.equal(await page.locator(".ve-eso-build-symbol").count(),1);
    await page.locator('[data-eso-option="greenabler"]').uncheck();
    assert.equal(await page.evaluate(()=>map.layers["ve-eso-joining-project-greenabler"].layout.visibility),"none");
    assert.equal(await page.evaluate(()=>map.layers["ve-eso-joining-project-carmen"].layout.visibility),"visible");
    await page.locator('[data-eso-option="joining-400"]').uncheck();
    await page.locator('[data-eso-option="joining-220"]').uncheck();
    const pfilter=await page.evaluate(()=>map.layers["ve-eso-joining-point"].filter);
    assert.ok(JSON.stringify(pfilter).includes("carmen"),"project-only mode remains usable");
    await page.locator('[data-eso-option="joining-220"]').check();
    await page.locator('[data-eso-option="joining-400"]').check();
    // Name on hover, no pinned popup until click; move away removes the hint.
    const expectedPoint=await page.evaluate(()=> {
      const f=map.sources["ve-eso-capacity-points"].data.features[0];
      map.hits=[{...f,layer:{id:"ve-eso-capacity-point"}}];
      map.emit("mousemove",{point:{x:1,y:1},lngLat:f.geometry.coordinates});
      return f.properties.pinName_a;
    });
    assert.ok((await page.locator(".ve-eso-hover").textContent()).includes(expectedPoint));
    assert.equal(await page.locator(".ve-eso-popup").count(),0);
    await page.evaluate(()=>document.documentElement.dataset.theme="dark");
    assert.ok(await page.locator(".ve-eso-hover").evaluate(el=>[el,...el.querySelectorAll("*")].every(e=>getComputedStyle(e).color==="rgb(255, 255, 255)")));
    await page.evaluate(()=>document.documentElement.dataset.theme="light");
    assert.notEqual(await page.locator(".ve-eso-hover strong").evaluate(el=>getComputedStyle(el).color),"rgb(255, 255, 255)");
    await page.evaluate(()=>map.emit("mouseout",{}));
    assert.equal(await page.locator(".ve-eso-hover").count(),0);
    const expectedLine=await page.evaluate(()=>{
      const f=map.sources["ve-eso-joining-lines"].data.features[0];
      map.hits=[{...f,layer:{id:"ve-eso-joining-line"}}];
      map.emit("mousemove",{point:{x:1,y:1},lngLat:{lng:25,lat:42}});
      return f.properties.name;
    });
    assert.ok((await page.locator(".ve-eso-hover").textContent()).includes(expectedLine));
    await page.evaluate(()=>map.emit("click",{point:{x:1,y:1},lngLat:{lng:25,lat:42}}));
    assert.ok((await page.locator(".ve-eso-popup h3").textContent()).includes(expectedLine));
    assert.equal(await page.locator(".ve-eso-hover").count(),0);
    await page.evaluate(()=>{
      const f=map.sources["ve-eso-capacity-lines"].data.features[0];
      map.hits=[{...f,layer:{id:"ve-eso-capacity-line"}}];
      map.emit("mousemove",{point:{x:1,y:1},lngLat:{lng:25,lat:42}});
    });
    assert.match(await page.locator(".ve-eso-hover").textContent(),/без име в източника/);
    await page.evaluate(()=>{
      map.addLayer({id:"obs-line",type:"line",layout:{visibility:"visible"}});
      map.hits=[{properties:{k:"line",n:"Име от основната мрежа",v:110},geometry:{type:"LineString"},layer:{id:"obs-line"}}];
      map.emit("mousemove",{point:{x:1,y:1},lngLat:{lng:25,lat:42}});
    });
    assert.match(await page.locator(".ve-eso-hover").textContent(),/Име от основната мрежа/);
    await page.evaluate(()=> {
      const f=map.sources["ve-eso-capacity-points"].data.features[0];
      map.hits=[{...f,layer:{id:"ve-eso-capacity-point"}}];
      map.emit("click",{point:{x:1,y:1},lngLat:f.geometry.coordinates});
    });
    assert.ok(await page.locator(".ve-eso-popup").textContent());
    assert.match(await page.locator(".ve-eso-popup").textContent(),/Параметри от източника/);
    const popup=page.locator(".ve-eso-popup");
    assert.equal(await popup.evaluate(el=>getComputedStyle(el).color),"rgb(23, 33, 43)");
    assert.equal(await popup.locator("small").evaluate(el=>getComputedStyle(el).color),"rgb(82, 92, 105)");
    await page.evaluate(()=>document.documentElement.dataset.theme="dark");
    assert.ok(await popup.evaluate(el=>[el,...el.querySelectorAll("*")].every(e=>getComputedStyle(e).color==="rgb(255, 255, 255)")));
    await page.evaluate(()=>document.documentElement.dataset.theme="light");
    assert.equal(await popup.evaluate(el=>getComputedStyle(el).color),"rgb(23, 33, 43)");
    await page.locator('[data-eso-source="capacity"]').uncheck();
    assert.equal(await page.evaluate(()=>map.layers["ve-eso-capacity-point"].layout.visibility),"none");
    assert.equal(await page.evaluate(()=>map.layers["ve-eso-joining-point"].layout.visibility),"visible");
    await page.evaluate(()=>map.reset());
    await page.waitForFunction(()=>map.getLayer("ve-eso-joining-point"));
    assert.equal(await page.evaluate(()=>map.layers["ve-eso-joining-project-greenabler"].layout.visibility),"none");
    assert.equal(await page.evaluate(()=>map.getLayer("ve-eso-capacity-point")),undefined);
    assert.equal(await page.evaluate(()=>map.layers.native.layout.visibility),"visible");
    assert.equal(fetched.filter(x=>x.endsWith(".gz")).length,4,"style reset uses cached data");
    assert.equal(await page.locator("#native-toggle").isChecked(),false);
    assert.equal(await page.locator("#veEsoPanel").count(),1);
    const overflow=await page.locator("#veEsoPanel").evaluate(el=>el.scrollWidth>el.clientWidth+1);
    assert.equal(overflow,false,"compact legend must fit panel");
    assert.deepEqual(errors,[]);
    if(process.env.ESO_SCREENSHOT)await page.screenshot({path:process.env.ESO_SCREENSHOT,fullPage:true});
    console.log("PASS: real Chromium DOM, lazy gzip loading, 4 data layers, filters, opacity, popup, style recreation, independent switches, no panel overflow.");
  } finally {if(browser)await browser.close();srv.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
