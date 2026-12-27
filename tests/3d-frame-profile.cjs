const {chromium}=require("playwright-core"),fs=require("fs"),assert=require("node:assert/strict");
const mode=process.env.PROFILE_MODE||"baseline";
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
 try{
 const page=await browser.newPage({viewport:{width:960,height:680}});
 page.on("pageerror",e=>console.log("Browser:",e.message));
 if(mode==="candidate")await page.route("https://via-eolica.github.io/**",async route=>{
  const name=new URL(route.request().url()).pathname.slice(1);
  if(["wind-projects.js","canopy-landscape-layer.js","turbine-shadows.js"].includes(name)){await route.fulfill({status:200,contentType:"application/javascript",body:fs.readFileSync(name,"utf8")});return;}
  if(name===""){const response=await route.fetch(),html=await response.text();const marker="(function(){\nif(!window.THREE)return;\nvar T=window.THREE, layer, ready=false, items=[]";
   const start=html.indexOf(marker),end=html.indexOf("function obsRefresh(){",start);
   assert.ok(start>=0&&end>start,"Original power hook not found");
   await route.fulfill({response,body:html.slice(0,start)+fs.readFileSync("power-mesh-3d.js","utf8")+"\n"+html.slice(end)});return;}
  await route.continue();
 });
 await page.goto("https://via-eolica.github.io/?3dprofile="+Date.now(),{waitUntil:"domcontentloaded",timeout:120000});
 await page.waitForFunction(()=>window.map&&map.loaded()&&window.wxSetMode&&window.wxSetObs&&window.THREE&&document.getElementById("veChmToggle")&&map.getSource("ve-wind-existing"),{},{timeout:120000});
 await page.evaluate(()=>{
  window.wxSetObs(false);window.wxSetMode("2d");
  let current="",stats={},frames=[],collect=false,last=0;
  const gl=map.getCanvas().getContext("webgl2")||map.getCanvas().getContext("webgl");
  for(const name of ["drawElements","drawArrays","drawElementsInstanced","drawArraysInstanced"]){
   if(!gl[name])continue;const original=gl[name].bind(gl);gl[name]=function(...args){
    if(collect){const key=current||"map-native";const s=stats[key]??=( {calls:0,triangles:0,ms:0,frames:0});s.calls++;if(args[0]===gl.TRIANGLES)s.triangles+=args[name.includes("Elements")?1:2]/3*(name.includes("Instanced")?args[args.length-1]:1);}
    return original(...args);
   };
  }
  const add=map.addLayer.bind(map);map.addLayer=function(layer,...args){
   if(layer.type==="custom"&&layer.render){const render=layer.render;layer.render=function(...a){const prev=current;current=layer.id;const t=performance.now();try{return render.apply(this,a);}finally{if(collect){const s=stats[current]??=({calls:0,triangles:0,ms:0,frames:0});s.ms+=performance.now()-t;s.frames++;}current=prev;}};}
   return add(layer,...args);
  };
  map.on("render",()=>{const t=performance.now();if(collect&&last)frames.push(t-last);last=t;});
  window.veProfileStart=()=>{frames=[];stats={};last=0;collect=true;};
  window.veProfileEnd=()=>{collect=false;const sorted=frames.slice().sort((a,b)=>a-b),q=p=>sorted[Math.min(sorted.length-1,Math.floor(sorted.length*p))]||0;
   return {frames:frames.length,avg_ms:frames.reduce((a,b)=>a+b,0)/Math.max(1,frames.length),p50_ms:q(.5),p95_ms:q(.95),layers:Object.fromEntries(Object.entries(stats).map(([k,s])=>[k,{calls_per_frame:s.calls/Math.max(1,s.frames||frames.length+1),triangles_per_frame:s.triangles/Math.max(1,s.frames||frames.length+1),cpu_ms:s.ms/Math.max(1,s.frames),frames:s.frames}]))};};
  window.wxSetMode("3d");map.jumpTo({center:[27.59,43.377],zoom:14.8,pitch:57,bearing:12});
 });
 await page.waitForFunction(()=>map.getLayer("ve-wind-turbines-3d")&&map.getTerrain(),{},{timeout:90000});
 await page.waitForTimeout(5000);
 async function measure(name){await page.evaluate(()=>window.veProfileStart());await page.waitForTimeout(5000);const result=await page.evaluate(()=>window.veProfileEnd());console.log("PROFILE",mode,name,JSON.stringify(result));assert.ok(result.frames>0&&result.layers["ve-wind-turbines-3d"]?.triangles_per_frame>0,"No actual rotating turbine draw");return result;}
 await measure("wind");
 await page.evaluate(()=>window.wxSetObs(true));await page.waitForFunction(()=>map.getLayer("via-power-mesh")&&OBS.busy===0,{},{timeout:90000}).catch(()=>{});
 await page.waitForTimeout(4500);await measure("wind+grid");
 await page.evaluate(()=>document.getElementById("veChmToggle").click());
 await page.waitForFunction(()=>map.getLayer("ve-chm-3d"),{},{timeout:90000});await page.waitForTimeout(18000);
 console.log("CHM",await page.locator("#veChmStatus").textContent());
 const all=await measure("wind+grid+canopy");
 if(process.env.DIAGNOSTIC==="1"){
  await page.evaluate(()=>{for(const id of ["buildings","obs-3d"])if(map.getLayer(id))map.setPaintProperty(id,"fill-extrusion-opacity",1);});
  await page.waitForTimeout(2000);await measure("opaque-extrusions");
  await page.evaluate(()=>map.setLayoutProperty("buildings","visibility","none"));await page.waitForTimeout(2000);await measure("opaque-no-buildings");
  await page.evaluate(()=>{map.setLayoutProperty("buildings","visibility","visible");if(map.getLayer("obs-3d"))map.setLayoutProperty("obs-3d","visibility","none");});
  await page.waitForTimeout(2000);await measure("opaque-no-native-3d");
  await page.evaluate(()=>{if(map.getLayer("obs-3d"))map.setLayoutProperty("obs-3d","visibility","visible");});
 }
 await page.evaluate(()=>window.wxSetObs(false));await page.waitForTimeout(2500);await measure("wind+canopy");
 assert.ok(all.layers["via-power-mesh"]?.triangles_per_frame>0,"No real grid draw in combined test");
 assert.ok(all.layers["ve-chm-3d"]?.triangles_per_frame>0,"No real CHM draw in combined test");
 if(mode!=="baseline")assert.ok(all.layers["via-power-mesh"].triangles_per_frame<400000,"Grid workload not sufficiently reduced in real test scene");
 console.log("PASS real 3D layers measured together");
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1);});
