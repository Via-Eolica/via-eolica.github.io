const {chromium}=require("playwright-core");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const liveHTML=fs.readFileSync("/tmp/via-grid-index.html","utf8");
const grid=fs.readFileSync("/tmp/electric-grid.geojson","utf8");
const data=JSON.parse(grid);
const sample=data.features.find(f=>f.properties.k==="line"&&f.properties.v>=110&&f.geometry.coordinates.some(p=>p[0]>25&&p[0]<26&&p[1]>42.5&&p[1]<43));
assert.ok(sample,"expected real central-Bulgaria transmission feature");
const center=sample.geometry.coordinates.find(p=>p[0]>25&&p[0]<26&&p[1]>42.5&&p[1]<43);
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:850}});
  page.on("pageerror",e=>console.log("Browser:",e.message));
  await page.route(/^https:\/\/via-eolica\.github\.io\/(?:\?.*)?$/,r=>r.fulfill({contentType:"text/html; charset=utf-8",body:liveHTML}));
  await page.route(/\/data\/electric-grid\.geojson(?:\?|$)/,r=>r.fulfill({contentType:"application/geo+json",body:grid}));
  await page.route(/\/native-layer-controls\.js(?:\?|$)/,r=>r.fulfill({contentType:"application/javascript",body:fs.readFileSync("native-layer-controls.js","utf8")}));
  await page.goto("https://via-eolica.github.io/?grid-test=1",{waitUntil:"domcontentloaded",timeout:120000});
  await page.waitForFunction(()=>typeof map!=="undefined"&&map.loaded&&map.isStyleLoaded()&&document.getElementById("veGridPanelToggle")&&document.getElementById("veNatHabitatsToggle"),{},{timeout:120000});
  await page.evaluate(()=>{document.getElementById("to2d").click();const b=document.getElementById("veGridPanelToggle");if(!b.checked)b.click();});
  const ids=["obs-line","obs-minor","obs-eso"];
  for(const z of [5,8,10,11,14,17]){
   await page.evaluate(({center,z})=>map.jumpTo({center,zoom:Math.max(z,map.getMinZoom()),pitch:0,bearing:0}),{center,z});
   await page.waitForFunction(({ids,center})=>{
    if(!map.getSource("wxobs-grid")||!map.isSourceLoaded("wxobs-grid")||!ids.every(id=>map.getLayer(id)))return false;
    const p=map.project(center);return map.queryRenderedFeatures([[p.x-8,p.y-8],[p.x+8,p.y+8]],{layers:ids}).some(f=>f.properties.k==="line");
   },{ids,center},{timeout:90000});
   const info=await page.evaluate(ids=>({zoom:map.getZoom(),layers:map.getStyle().layers.filter(x=>ids.includes(x.id)).map(x=>[x.id,x.source,x.minzoom]),count:map.queryRenderedFeatures({layers:ids}).length}),ids);
   console.log("Grid zoom",z,JSON.stringify(info));
   assert.ok(info.count>0);
   assert.ok(info.layers.length===3&&info.layers.every(x=>x[1]==="wxobs-grid"&&(x[2]===0||x[2]===undefined)));
  }
  assert.ok(await page.evaluate(center=>{
   const p=map.project(center),features=map.queryRenderedFeatures([[p.x-8,p.y-8],[p.x+8,p.y+8]],{layers:["obs-line"]});
   return features.some(f=>f.id!=null&&f.properties.k==="line"&&"v" in f.properties&&"n" in f.properties&&"t" in f.properties&&typeof window.wxObsName(f.properties)==="string");
  },center),"original line feature ids and popup metadata");
  await page.evaluate(center=>{document.getElementById("to3d").click();map.jumpTo({center,zoom:9,pitch:40,bearing:0});},center);
  await page.waitForFunction(ids=>map.getSource("wxobs-grid")&&map.isSourceLoaded("wxobs-grid")&&map.queryRenderedFeatures({layers:ids}).length>0,ids,{timeout:90000});
  await page.evaluate(center=>map.jumpTo({center,zoom:15,pitch:45}),center);
  await page.waitForFunction(()=>map.getLayer("obs-3d")&&map.getSource("wxobs3d")&&map.getLayer("obs-line"),{},{timeout:60000});
  await page.evaluate(()=>{const b=document.getElementById("veGridPanelToggle");if(b.checked)b.click();});
  await page.waitForFunction(()=>!map.getSource("wxobs-grid")&&!map.getLayer("obs-line"));
  console.log("PASS grid at all tested scales, 2D and 3D, original popup metadata and toggle");
  await page.evaluate(()=>{
   document.getElementById("to2d").click();
   for(const id of ["veNatBirdsToggle","veNatHabitatsToggle","veProtectedPanelToggle"]){const b=document.getElementById(id);if(!b.checked)b.click();}
  });
  await page.waitForFunction(()=>map.getLayer("wxnat-fill")&&map.getLayer("wxnat-hatch")&&map.getLayer("wxnat-birdhatch")&&map.getLayer("wxnat-t-fill"),{},{timeout:90000});
  let result=await page.evaluate(()=>{
   const input=document.getElementById("veNatHabitatsToggle");
   const sw=input.parentElement.querySelector("span");
   return {fill:map.getPaintProperty("wxnat-fill","fill-color"),edge:map.getPaintProperty("wxnat-line","line-color"),
    zzt:map.getPaintProperty("wxnat-t-fill","fill-color"),hab:window.wxNatColor({t:"B"}),birds:window.wxNatColor({t:"A"}),legend:sw?.style.borderColor};
  });
  console.log("Palette",JSON.stringify(result));
  assert.ok(JSON.stringify(result.fill).includes("#7cfc00")&&JSON.stringify(result.fill).includes("#1976d2"));
  assert.ok(JSON.stringify(result.edge).includes("#58c700"));
  assert.equal(result.zzt,"#2e7d32");
  assert.equal(result.hab,"#7cfc00");
  assert.equal(result.birds,"#1976d2");
  assert.ok(result.legend==="rgb(124, 252, 0)"||result.legend==="#7cfc00");
  await page.evaluate(()=>{document.getElementById("veNatBirdsToggle").click();});
  await page.waitForFunction(()=>window.wxNatColor({t:"C"})==="#7cfc00"&&JSON.stringify(map.getFilter("wxnat-hatch")).includes('"C"'));
  for(const lang of ["en","bg"]){
   if(await page.evaluate(()=>document.documentElement.lang)!==lang)await page.evaluate(()=>document.getElementById("langbtn").click());
   await page.waitForFunction(lang=>document.documentElement.lang===lang&&document.getElementById("veNatHabitatsToggle").checked&&!document.getElementById("veNatBirdsToggle").checked,lang);
  }
  console.log("PASS habitat electric-green legend, hatch/fill/outline, unchanged birds/protected territories and BG/EN switching");
  await page.close();
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1);});
