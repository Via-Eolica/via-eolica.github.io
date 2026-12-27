/* Real MapLibre 4.7.1/WebGL regression for viewshed draping on terrain.
   Synthetic flat DEM and a real Worker result deliberately isolate render clipping. */
const assert=require("node:assert/strict"),http=require("node:http"),fs=require("fs"),path=require("path"),{chromium}=require("playwright-core");
const root=path.resolve(__dirname,".."),maplibre=require.resolve("maplibre-gl"),png=Buffer.from(fs.readFileSync(path.join(__dirname,"viewshed-tile.png.b64"),"utf8"),"base64");
const fixture={type:"FeatureCollection",projects:[{id:"fixture",name:"Rendering test scenario"}],features:[{type:"Feature",geometry:{type:"Point",coordinates:[28,43.5]},properties:{project_id:"fixture"}}]};
const html=`<!doctype html><html lang="en"><head><style>body,html,#map{height:100%;margin:0}#veToolsMenu{position:fixed;top:0;left:0;z-index:99}</style></head><body><div id="map"></div><div id="veToolsMenu"><div class="prow"></div></div><script src="/maplibre-gl.js"></script><script>
var style=()=>({version:8,sources:{dem:{type:"raster-dem",encoding:"terrarium",tileSize:256,maxzoom:13,tiles:["https://dem.example.test/{z}/{x}/{y}.png"]}},layers:[{id:"background",type:"background",paint:{"background-color":"#e5e9e9"}}]});
var map=new maplibregl.Map({container:"map",style:style(),center:[28,43.5],zoom:10,maxPitch:80,preserveDrawingBuffer:true,attributionControl:false,renderWorldCopies:false});
</script><script src="viewshed-core.js" defer></script><script src="viewshed.js" defer></script></body></html>`;
(async()=>{
 const server=http.createServer((req,res)=>{const p=new URL(req.url,"http://localhost").pathname;
  if(p==="/"){res.setHeader("content-type","text/html");return res.end(html);}
  if(p.startsWith("/data/wind-")){res.setHeader("content-type","application/json");return res.end(JSON.stringify(p.includes("existing")?{type:"FeatureCollection",features:[]}:fixture));}
  if(p==="/maplibre-gl.js"){res.setHeader("content-type","application/javascript");return res.end(fs.readFileSync(maplibre));}
  if(["/viewshed.js","/viewshed-core.js","/viewshed-worker.js"].includes(p)){res.setHeader("content-type","application/javascript");return res.end(fs.readFileSync(path.join(root,p)));}
  res.writeHead(404);res.end();
 });
 await new Promise(r=>server.listen(0,"127.0.0.1",r));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  const ctx=await browser.newContext({viewport:{width:1100,height:800},deviceScaleFactor:1});
  await ctx.route("https://dem.example.test/**",r=>r.fulfill({status:200,contentType:"image/png",headers:{"Access-Control-Allow-Origin":"*"},body:png}));
  const page=await ctx.newPage();page.on("pageerror",e=>console.log("BROWSER",e.message));
  await page.goto("http://127.0.0.1:"+server.address().port);
  await page.waitForFunction(()=>map.loaded()&&document.getElementById("veViewshedMenuButton"));
  await page.locator("#veViewshedMenuButton").click();await page.locator('#veViewshedPark option[value="project:fixture"]').waitFor({state:"attached"});await page.locator("#veViewshedPark").selectOption("project:fixture");
  await page.getByLabel("Radius (km)",{exact:true}).selectOption("20");
  await page.locator("#veViewshedCanopy").uncheck();await page.locator("#veViewshedRun").click();
  await page.waitForFunction(()=>window.veViewshedZonalResult?.(),{},{timeout:120000});
  await page.evaluate(()=>{const o=document.getElementById("veViewshedOpacity");o.value=100;o.dispatchEvent(new Event("input"));document.getElementById("veViewshedPanel").hidden=true;document.getElementById("veToolsMenu").hidden=true;map.stop();});
  const result=await page.evaluate(()=>{const d=window.veViewshedZonalResult();return {width:d.extent.width,height:d.extent.height,drawn:[...d.visible].filter(Boolean).length,source:map.getStyle().sources["ve-viewshed-source"]}});
  assert.equal(result.source.type,"raster");assert.ok(result.drawn>1000);console.log("CALCULATED GRID",JSON.stringify(result));
  // Recreate old single-image source from exact same calculation, so the two
  // pathways can be compared on the identical camera and DEM.
  await page.evaluate(()=>{const d=window.veViewshedZonalResult(),g=d.extent,C=VeViewshedCore,c=document.createElement("canvas");c.width=g.width;c.height=g.height;c.getContext("2d").putImageData(new ImageData(C.colorize(d,1).rgba,g.width,g.height),0,0);
   map.addSource("old-image",{type:"image",url:c.toDataURL(),coordinates:[C.unproject(g.minX,g.minY),C.unproject(g.maxX,g.minY),C.unproject(g.maxX,g.maxY),C.unproject(g.minX,g.maxY)]});
   map.addLayer({id:"old-raster",type:"raster",source:"old-image",layout:{visibility:"none"},paint:{"raster-opacity":1,"raster-resampling":"nearest","raster-fade-duration":0}});
  });
  async function idle(){await page.waitForFunction(()=>map.loaded()&&map.areTilesLoaded(),{},{timeout:60000});await page.waitForTimeout(500);}
  async function measure(layer){await page.evaluate(id=>{map.setLayoutProperty("ve-viewshed-raster","visibility",id==="new"?"visible":"none");map.setLayoutProperty("old-raster","visibility",id==="old"?"visible":"none");},layer);await idle();
   return await page.evaluate(()=>{const d=window.veViewshedZonalResult(),g=d.extent,C=VeViewshedCore,canvas=map.getCanvas(),gl=canvas.getContext("webgl2")||canvas.getContext("webgl"),W=canvas.width,H=canvas.height,buf=new Uint8Array(W*H*4);gl.readPixels(0,0,W,H,gl.RGBA,gl.UNSIGNED_BYTE,buf);
    let sampled=0,painted=0,pixelCount=0;const color=C.bins(1)[1].color;
    function red(x,y){const i=((H-1-y)*W+x)*4;return Math.abs(buf[i]-color[0])<20&&Math.abs(buf[i+1]-color[1])<20&&Math.abs(buf[i+2]-color[2])<20;}
    for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(red(x,y))pixelCount++;
    for(let y=2;y<g.height-2;y+=5)for(let x=2;x<g.width-2;x+=5){
     const idx=y*g.width+x;if(!d.visible[idx]||d.unknown[idx])continue;
     // Exclude the edge of the computed visibility mask.
     if(![-1,0,1].every(dy=>[-1,0,1].every(dx=>d.visible[(y+dy)*g.width+x+dx]&&!d.unknown[(y+dy)*g.width+x+dx])))continue;
     const ll=C.unproject(g.minX+(x+.5)*g.pixel,g.minY+(y+.5)*g.pixel),p=map.project(ll),px=Math.round(p.x),py=Math.round(p.y);
     if(px<4||py<4||px>=W-4||py>=H-4)continue;sampled++;
     if([-2,0,2].some(dy=>[-2,0,2].some(dx=>red(px+dx,py+dy))))painted++;
    }
    return {sampled,painted,ratio:painted/Math.max(sampled,1),pixelCount};
   });
  }
  const scenarios=[{terrain:false,center:[28,43.5],zoom:9,pitch:0,bearing:0},{terrain:true,center:[28,43.5],zoom:9,pitch:0,bearing:0},{terrain:true,center:[28,43.5],zoom:10.4,pitch:55,bearing:18},{terrain:true,center:[28.12,43.55],zoom:12.4,pitch:58,bearing:-30},{terrain:true,center:[27.86,43.44],zoom:13.6,pitch:62,bearing:70},{terrain:false,center:[28,43.5],zoom:10,pitch:0,bearing:0}];
  let loss=0;
  for(const s of scenarios){await page.evaluate(s=>{map.setTerrain(s.terrain?{source:"dem",exaggeration:1}:null);map.jumpTo({center:s.center,zoom:s.zoom,pitch:s.pitch,bearing:s.bearing});},s);await idle();
   const old=await measure("old"),current=await measure("new");
   console.log("RENDER",JSON.stringify({scenario:s,old,current}));assert.ok(current.sampled>15,"Too few interior samples");assert.ok(current.ratio>.94,"Clipped/missing current raster: "+JSON.stringify(current));assert.ok(current.pixelCount>1000);
   loss=Math.max(loss,current.ratio-old.ratio);
  }
  await page.evaluate(()=>{const o=document.getElementById("veViewshedOpacity");o.value=0;o.dispatchEvent(new Event("input"));});await idle();assert.equal(await page.evaluate(()=>map.getPaintProperty("ve-viewshed-raster","raster-opacity")),0);
  await page.evaluate(()=>{const o=document.getElementById("veViewshedOpacity");o.value=100;o.dispatchEvent(new Event("input"));});await idle();assert.equal(await page.evaluate(()=>map.getPaintProperty("ve-viewshed-raster","raster-opacity")),1);
  await page.evaluate(()=>map.setStyle(style(),{diff:false}));await page.waitForFunction(()=>map.loaded()&&map.getLayer("ve-viewshed-raster")&&map.isSourceLoaded("ve-viewshed-source"));assert.equal(await page.evaluate(()=>map.getPaintProperty("ve-viewshed-raster","raster-opacity")),1);
  console.log("PASS full WebGL coverage at multiple 2D and 3D cameras, opacity 0/100, style restoration. Maximum old-vs-new sample loss:",loss);
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
})().catch(err=>{console.error(err);process.exitCode=1;});
