/* Real MapLibre 4.7.1 probe, with a minimal local base map (no external services). */
const assert=require("node:assert/strict");
const fs=require("node:fs");
const http=require("node:http");
const path=require("node:path");
const {chromium}=require("playwright");
const root=path.resolve(__dirname,"..");
const dist=path.dirname(require.resolve("maplibre-gl"));
const fixture=`<!doctype html><html lang="bg"><meta charset="utf-8"><link rel="stylesheet" href="/maplibre-gl.css"><link rel="stylesheet" href="/eso-grid-layers.css"><style>
html,body{height:100%;margin:0}body{font:13px system-ui;display:flex;color:#17212b;background:#fff}#panel{width:280px;padding:12px;box-sizing:border-box;overflow:auto;flex:none}#map{flex:1}
</style><div id="panel"><div class="phead">Тематични слоеве</div><section id="veThemePanel">ТЕМАТИЧНИ КАРТИ</section><section id="veWindProjectsPanel">ВЯТЪРНИ ПАРКОВЕ</section><section id="veGridPanel"><label><input id="native-toggle" type="checkbox"> ЕП И ЕР МРЕЖА</label></section><section id="naturePanel">НАТУРА 2000</section></div><div id="map"></div>
<script src="/maplibre-gl.js"></script><script>
window.map=new maplibregl.Map({container:"map",center:[25.2,42.7],zoom:6.3,style:{version:8,sources:{},layers:[{id:"background",type:"background",paint:{"background-color":"#f2f4f4"}}]}});
window.mapErrors=[];
map.on("error",e=>mapErrors.push(e.error?.message||String(e.error||e)));
</script><script defer src="/eso-grid-layers.js"></script><script defer src="/thematic-layer-order.js"></script></html>`;
function server(){
 return http.createServer((req,res)=>{
   const u=new URL(req.url,"http://localhost");
   if(u.pathname==="/"){res.writeHead(200,{"content-type":"text/html; charset=utf-8"});res.end(fixture);return;}
   const name=u.pathname.slice(1);
   const p=/^maplibre-gl\.(js|css)$/.test(name)?path.join(dist,name):
     /^(eso-grid-layers\.(js|css)|thematic-layer-order\.js|data\/eso\/[a-z_]+\.(geojson\.gz|json))$/.test(name)?path.join(root,name):null;
   if(!p||!fs.existsSync(p)){res.writeHead(404);res.end();return;}
   res.setHeader("content-type",name.endsWith(".js")?"text/javascript":name.endsWith(".css")?"text/css":"application/octet-stream");
   res.end(fs.readFileSync(p));
 });
}
(async()=>{
  const srv=server(); await new Promise(resolve=>srv.listen(0,"127.0.0.1",resolve));let browser;
  try{
    browser=await chromium.launch({headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader"]});
    const page=await browser.newPage({viewport:{width:1280,height:850}});
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    page.on("console",m=>{if(m.type()==="warning"&&m.text().includes("Via Eolica ESO"))errors.push(m.text());});
    await page.goto("http://127.0.0.1:"+srv.address().port);
    await page.waitForFunction(()=>window.map?.loaded()&&document.getElementById("veEsoPanel"));
    const orderIsCorrect=async (windCount)=>page.waitForFunction(count=>{
      const ids=map.getStyle().layers.map(layer=>layer.id);
      const eso=ids.filter(id=>id.startsWith("ve-eso-"));
      const wind=ids.filter(id=>/^ve-wind-projects-turbines(?:-styled)?$/.test(id));
      return eso.length>0&&wind.length===count&&ids.slice(-(eso.length+wind.length)).join("|")===[...eso,...wind].join("|");
    },windCount);
    const addTestLayer=async id=>page.evaluate(id=>map.addLayer({id,type:"background",paint:{"background-opacity":0}}),id);
    await page.waitForSelector("#panel > #veWindProjectsPanel + #veEsoPanel + #veThemePanel");
    await page.locator('[data-eso-source="capacity"]').check();
    await page.waitForFunction(()=>map.getLayer("ve-eso-capacity-point")&&map.isSourceLoaded("ve-eso-capacity-points"));
    await page.waitForFunction(()=>map.queryRenderedFeatures({layers:["ve-eso-capacity-point"]}).length>0);
    await page.locator('[data-eso-source="joining"]').check();
    await page.waitForFunction(()=>map.getLayer("ve-eso-joining-point")&&map.isSourceLoaded("ve-eso-joining-points"));
    await page.waitForFunction(()=>map.queryRenderedFeatures({layers:["ve-eso-joining-point"]}).length>0);
    // Use real rendered geometry, and a real pointer location on the map.
    const hit=await page.evaluate(()=>{
      const f=map.queryRenderedFeatures({layers:["ve-eso-joining-point"]})[0];
      const lngLat=f.geometry.coordinates,pt=map.project(lngLat),rect=map.getCanvas().getBoundingClientRect();
      return {x:pt.x+rect.left,y:pt.y+rect.top,name:f.properties.name};
    });
    await page.mouse.move(hit.x,hit.y);
    await page.waitForSelector(".ve-eso-hover");
    assert.ok((await page.locator(".ve-eso-hover").textContent()).includes(hit.name));
    await page.mouse.click(hit.x,hit.y);
    await page.waitForSelector(".ve-eso-popup h3");
    assert.ok((await page.locator(".ve-eso-popup h3").textContent()).includes(hit.name));
    await page.mouse.move(20,20);
    await page.waitForSelector(".ve-eso-hover",{state:"detached"});
    await addTestLayer("late-other-overlay");
    await orderIsCorrect(0);
    await addTestLayer("ve-wind-projects-turbines");
    await addTestLayer("ve-wind-projects-turbines-styled");
    await addTestLayer("another-late-overlay");
    await orderIsCorrect(2);
    await page.locator('[data-eso-option="joining-400"]').uncheck();
    assert.match(JSON.stringify(await page.evaluate(()=>map.getFilter("ve-eso-joining-point"))),/220/);
    await page.locator('[data-eso-option="joining-400"]').check();
    await page.locator('[data-eso-opacity="capacity"]').evaluate(el=>{el.value="40";el.dispatchEvent(new Event("input",{bubbles:true}));});
    await page.waitForFunction(()=>map.getPaintProperty("ve-eso-capacity-line","line-opacity")===.4);
    await page.locator('[data-eso-source="capacity"]').uncheck();
    assert.equal(await page.evaluate(()=>map.getLayoutProperty("ve-eso-capacity-point","visibility")),"none");
    assert.equal(await page.evaluate(()=>map.getLayoutProperty("ve-eso-joining-point","visibility")),"visible");
    await page.evaluate(()=>map.setStyle({version:8,sources:{},layers:[{id:"background2",type:"background",paint:{"background-color":"#e6efee"}}]},{diff:false}));
    await page.waitForFunction(()=>map.getLayer("ve-eso-joining-point")&&map.isSourceLoaded("ve-eso-joining-points"));
    await addTestLayer("late-overlay-after-style-reset");
    await orderIsCorrect(0);
    await addTestLayer("ve-wind-projects-turbines-styled");
    await addTestLayer("final-overlay");
    await orderIsCorrect(1);
    assert.deepEqual(await page.evaluate(()=>mapErrors),[]);
    assert.deepEqual(errors,[]);
    if(process.env.ESO_SCREENSHOT)await page.screenshot({path:process.env.ESO_SCREENSHOT});
    console.log("PASS: MapLibre 4.7.1 real geometry, icons, source loading, filtering, opacity, style recreation, and top-priority wind/ESO layer ordering.");
  }finally{if(browser)await browser.close();srv.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
