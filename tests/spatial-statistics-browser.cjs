"use strict";
const assert=require("node:assert/strict"),http=require("node:http"),fs=require("node:fs"),path=require("node:path"),{chromium}=require("playwright-core");
const root=path.resolve(__dirname,".."),vendor=process.env.STATS_VENDOR||path.join(root,"vendor");
const box=(x,y,X,Y,p)=>({type:"Feature",properties:p,geometry:{type:"Polygon",coordinates:[[[x,y],[X,y],[X,Y],[x,Y],[x,y]]]}});
const collection=features=>({type:"FeatureCollection",features});
const data={
 "/natura.json":collection([box(27,43,27.02,43.02,{c:"BG0000001",b:"Тест зона",t:"A"})]),
 "/protected.json":collection([box(27.01,43.01,27.03,43.03,{i:"p1",n:"Тест територия",t:"P"})]),
 "/soil.geojson":collection([box(27,43,27.03,43.03,{FAOSMU:"CH"})]),
 "/mosv-priority.geojson":collection([box(27,43,27.03,43.03,{Text:"Тест"})]),
 "/data/wind-projects.geojson":collection([{type:"Feature",id:"w1",properties:{project_id:"test"},geometry:{type:"Point",coordinates:[27.015,43.015]}}])
};
const html=`<!doctype html><html lang="bg"><head><meta charset="utf-8"></head><body><div><div id="veAreaWrap"></div></div><script>
var points=[];window.wxRulerGet=()=>points;window.wxAreaMode=false;
window.map={getLayer:()=>null,getBounds:()=>({getWest:()=>27.012,getSouth:()=>43.012,getEast:()=>27.018,getNorth:()=>43.018})};
</script><script src="/spatial-statistics-core.js"></script><script src="/spatial-statistics-sources.js"></script><script src="/polygon-statistics.js" defer></script></body></html>`;
function fileResponse(req,res,file){
 const size=fs.statSync(file).size,ext=path.extname(file);
 const headers={"content-type":ext===".js"||ext===".mjs"?"application/javascript":"application/octet-stream","accept-ranges":"bytes"};
 const match=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||"");
 if(match){const start=Number(match[1]),end=Math.min(size-1,match[2]?Number(match[2]):size-1);if(start>end){res.writeHead(416,{"content-range":"bytes */"+size});return res.end();}
 res.writeHead(206,{...headers,"content-range":`bytes ${start}-${end}/${size}`,"content-length":end-start+1});fs.createReadStream(file,{start,end}).pipe(res);
 }else{res.writeHead(200,{...headers,"content-length":size});fs.createReadStream(file).pipe(res);}
}
const routes=new Set(["/spatial-statistics-core.js","/spatial-statistics-sources.js","/polygon-statistics.js","/viewshed-chm.js","/vendor/flh-vector-tile.mjs","/BGR_wind-speed_150m.tif","/BGR_power-density_150m.tif","/data/flh-pgn.pmtiles"]);
(async()=>{
 const server=http.createServer((req,res)=>{
   const pathname=new URL(req.url,"http://localhost").pathname;
   if(pathname==="/"){res.setHeader("content-type","text/html; charset=utf-8");return res.end(html);}
   if(data[pathname]){res.setHeader("content-type","application/json");return res.end(JSON.stringify(data[pathname]));}
   if(routes.has(pathname)){const file=path.join(root,pathname.slice(1));if(fs.existsSync(file))return fileResponse(req,res,file);}
   if(/^\/vendor\/(turf.min.js|xlsx.full.min.js|pmtiles.js|geotiff-2.1.3.js)$/.test(pathname)){
     const file=path.join(vendor,path.basename(pathname));if(fs.existsSync(file))return fileResponse(req,res,file);
   }
   res.writeHead(404);res.end();
 });
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"/usr/bin/chromium",headless:true,args:["--no-sandbox"]});
  const context=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true});
  const page=await context.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto("http://127.0.0.1:"+server.address().port);
  await page.locator("#vePolygonStatsButton").click();await page.locator("#veStatsBoundary").selectOption("layer");
  assert.ok(await page.locator("#veStatsLayerControls").isVisible());
  await page.locator("#veStatsReference").selectOption("natura");
  assert.ok(await page.locator('#veStatsSources input[value="protected"]').isEnabled(),"hidden protected layer available");
  assert.ok(await page.locator('#veStatsSources input[value="wind-projects"]').isEnabled(),"project layer available");
  assert.equal(await page.locator('#veStatsSources input[value="natura"]').isEnabled(),false);
  await page.locator("#veStatsClearTargets").click();
  await page.locator("#veStatsLayerSearch").fill("Защитени");
  assert.ok(await page.locator('#veStatsSources input[value="protected"]').isVisible());
  assert.equal(await page.locator('#veStatsSources input[value="wind-projects"]').isVisible(),false);
  await page.locator('#veStatsSources input[value="protected"]').check();
  await page.locator("#veStatsLayerSearch").fill("");
  await page.locator('#veStatsSources input[value="wind-projects"]').check();
  await page.locator("#veStatsGenerate").click();
  await page.waitForFunction(()=>/^(Готово:|Анализът не успя:)/.test(document.querySelector("#veStatsStatus").textContent));
  assert.match(await page.locator("#veStatsStatus").innerText(),/^Готово: 2/);
  const rows=await page.locator("#veStatsResults tbody tr").evaluateAll(rs=>rs.map(r=>Array.from(r.cells,x=>x.textContent)));
  assert.equal(rows.length,2);assert.equal(rows.find(r=>r[3]==="Защитени територии")[6],"1");
  assert.equal(rows.find(r=>r[3]==="Проектни вятърни генератори")[10],"1");
  const save=page.waitForEvent("download");await page.locator("#veStatsCSV").click();const downloaded=await save;
  const csv=fs.readFileSync(await downloaded.path(),"utf8");assert.match(csv,/reference_layer/);assert.match(csv,/intersected_pairs/);assert.match(csv,/percent_of_reference_area/);
  const xlsx=page.waitForEvent("download");await page.locator("#veStatsXLSX").click();assert.match((await xlsx).suggestedFilename(),/\.xlsx$/);
  await page.locator("#veStatsScope").selectOption("view");await page.locator("#veStatsGenerate").click();
  await page.waitForFunction(()=>/^(Готово:|Анализът не успя:)/.test(document.querySelector("#veStatsStatus").textContent));
  assert.match(await page.locator("#veStatsResults > p").first().innerText(),/Текущ изглед/);
  await page.locator("#veStatsClose").click();
  await page.evaluate(()=>{window.wxAreaMode=true;points=[[27,43],[27.02,43],[27.02,43.02],[27,43.02]];});
  await page.locator("#vePolygonStatsButton").click();assert.equal(await page.locator("#veStatsBoundary").inputValue(),"drawn");
  assert.equal(await page.locator("#veStatsLayerControls").isVisible(),false);
  await page.locator("#veStatsClearTargets").click();await page.locator('#veStatsSources input[value="wind-projects"]').check();
  await page.locator("#veStatsGenerate").click();await page.waitForFunction(()=>/^(Готово:|Анализът не успя:)/.test(document.querySelector("#veStatsStatus").textContent));
  assert.match(await page.locator("#veStatsStatus").innerText(),/^Готово: 1/);
  assert.match(await page.locator("#veStatsResults tbody").innerText(),/Проектни вятърни генератори/);
  console.log("PASS: mobile layer A/B selection, searchable hidden sources, point and polygon results, viewport scope, drawn polygon, CSV and XLSX");
  if(process.env.STATS_REAL==="1"){
    const raster=await page.evaluate(async()=>{
      const sources=window.VeStatisticsSources.sources(),bbox=[27.70,43.82,27.72,43.84],t=window.turf;
      const out={};
      for(const id of ["gwa-wind-speed","gwa-power-density","flh-pgn","terrain","canopy"]){
        const src=sources.find(s=>s.id===id);
        try{
          const geo=await src.fetchData({bbox,t});
          if(!geo.features.length)throw Error("no cells");
          const field=id==="flh-pgn"?"flh":"value";
          const values=geo.features.map(f=>f.properties[field]).filter(Number.isFinite);
          if(values.length!==geo.features.length)throw Error("missing numeric values");
          out[id]={cells:values.length,min:Math.min(...values),max:Math.max(...values),method:src.method};
        }catch(e){out[id]={error:e.message};}
      }
      return out;
    });
    console.log("REAL DATA:",JSON.stringify(raster,null,2));
    for(const [id,r] of Object.entries(raster))assert.ok(r.cells>0,id+": "+r.error);
  }
  assert.deepEqual(errors,[]);
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1;});
