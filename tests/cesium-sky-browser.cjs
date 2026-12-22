/* Real native Cesium/WebGL integration smoke test, with a stub MapLibre host. */
const assert=require("node:assert/strict");
const http=require("node:http");
const fs=require("node:fs");
const path=require("node:path");
const {chromium}=require("playwright");
const {PNG}=require("pngjs");
const site=path.resolve(process.argv[2]);
const fixture=`<!doctype html><meta charset="utf-8"><style>html,body,#map{margin:0;width:100%;height:100%;position:relative;overflow:hidden}</style><div id="map"></div>
<script>
const handlers={},layers=new Set();let terrain=false,pitch=88,bearing=10;
window.wxMode="2d";
window.map={transform:{fov:36.87},getContainer:()=>document.querySelector("#map"),getTerrain:()=>terrain,
  getLayersOrder:()=>["base"],getLayer:id=>layers.has(id),addLayer:l=>layers.add(l.id),removeLayer:id=>layers.delete(id),
  getCenter:()=>({lng:27.5,lat:43.2}),getPadding:()=>({left:0,right:0,top:0,bottom:0}),getPitch:()=>pitch,getBearing:()=>bearing,
  on:(e,fn)=>handlers[e]=fn,once:(e,fn)=>handlers[e]=fn};
window.testHost={enter(){terrain=true;wxMode="3d";handlers.terrain()},turn(){bearing+=70;handlers.move()},leave(){terrain=false;wxMode="2d";handlers.terrain()},hasGround:()=>layers.has("ve-sky-ground")};
</script><script src="/sky-3d.js"></script>`;
const mime={".js":"application/javascript",".json":"application/json",".css":"text/css",".png":"image/png",".jpg":"image/jpeg",".webp":"image/webp",".svg":"image/svg+xml",".wasm":"application/wasm",".ktx2":"application/octet-stream"};
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,"http://localhost");
  if(url.pathname==="/"){res.writeHead(200,{"Content-Type":"text/html"});res.end(fixture);return;}
  const file=path.resolve(site,"."+decodeURIComponent(url.pathname));
  if(!file.startsWith(site+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
  res.writeHead(200,{"Content-Type":mime[path.extname(file)]||"application/octet-stream"});
  fs.createReadStream(file).pipe(res);
});
(async()=>{
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  let browser;
  try{
    browser=await chromium.launch({headless:true,args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--no-sandbox"]});
    const page=await browser.newPage({viewport:{width:720,height:480},deviceScaleFactor:1});
    const errors=[];
    page.on("pageerror",error=>errors.push(String(error)));
    page.on("console",message=>{if(message.type()==="error"||message.text().includes("native Cesium sky unavailable"))console.log(message.type()+": "+message.text());});
    await page.goto("http://127.0.0.1:"+server.address().port+"/");
    assert.equal(await page.locator("#veSunnySky").getAttribute("data-sky-renderer"),"inactive");
    assert.equal(await page.evaluate(()=>Boolean(window.Cesium)),false,"Cesium must not load in 2D");
    await page.evaluate(()=>testHost.enter());
    await page.waitForFunction(()=>document.querySelector("#veSunnySky").dataset.skyRenderer==="cesium",{},{timeout:60000});
    assert.match(await page.evaluate(()=>Cesium.VERSION),/^1\.127(?:\.0)?$/);
    assert.equal(await page.evaluate(()=>testHost.hasGround()),true);
    // Inspect the actual rendered native framebuffer via a browser screenshot.
    const picture=PNG.sync.read(await page.locator("#veSunnySky canvas").screenshot());
    let blue=0,colors=new Set();
    for(let y=10;y<picture.height/3;y+=13)for(let x=10;x<picture.width;x+=17){
      const o=(y*picture.width+x)*4,r=picture.data[o],g=picture.data[o+1],b=picture.data[o+2];
      if(b>r+5&&b>70)blue++;
      colors.add([r,g,b].join(","));
    }
    assert(blue>10&&colors.size>5,"Native sky pixels must contain a blue atmospheric gradient");
    await page.evaluate(()=>{
      window.skyUpdates=0;window.cloudUpdates=0;
      const s=Cesium.SkyAtmosphere.prototype.update,c=Cesium.CloudCollection.prototype.update;
      Cesium.SkyAtmosphere.prototype.update=function(...args){skyUpdates++;return s.apply(this,args)};
      Cesium.CloudCollection.prototype.update=function(...args){cloudUpdates++;return c.apply(this,args)};
      testHost.turn();
    });
    await page.waitForFunction(()=>skyUpdates>0&&cloudUpdates>0,{},{timeout:20000});
    // Verify real scene lifecycle and no impact on the map in 2D.
    await page.evaluate(()=>testHost.leave());
    assert.equal(await page.locator("#veSunnySky").getAttribute("data-sky-renderer"),"inactive");
    assert.equal(await page.locator("#veSunnySky canvas").count(),0);
    assert.equal(await page.evaluate(()=>testHost.hasGround()),false);
    await page.evaluate(()=>testHost.enter());
    await page.waitForFunction(()=>document.querySelector("#veSunnySky").dataset.skyRenderer==="cesium",{},{timeout:30000});
    assert.deepEqual(errors,[]);
    console.log("PASS: original Cesium SkyAtmosphere and CloudCollection render via WebGL, follow bearing, and release in 2D.");
  }finally{if(browser)await browser.close();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
