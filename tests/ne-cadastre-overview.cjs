const {chromium}=require("playwright-core");
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const root=process.cwd();
const archive=path.resolve(process.argv[2]||"ne-cadastre-overview.pmtiles");
const files={
 "/regional-cadastre.js": [path.join(root,"regional-cadastre.js"),"application/javascript"],
 "/data/cadastre-ne/manifest.json": [path.join(root,"data/cadastre-ne/manifest.json"),"application/json"],
 "/data/cadastre-ne/overview.pmtiles": [archive,"application/octet-stream"],
 "/maplibre.js":[path.join(root,"node_modules/maplibre-gl/dist/maplibre-gl.js"),"application/javascript"],
 "/vendor/pmtiles.js":[path.join(root,"node_modules/pmtiles/dist/pmtiles.js"),"application/javascript"]
};
const html=`<!DOCTYPE html><html lang="bg"><meta charset="utf-8"><style>body{margin:0}#map{position:absolute;inset:0 0 0 330px;}#panel{position:absolute;inset:0 auto 0 0;width:315px;overflow:auto;background:white}</style><div id="map"></div><aside id="panel"></aside>
<script src="/maplibre.js"></script><script src="/vendor/pmtiles.js"></script>
<script>
window.map=new maplibregl.Map({container:"map",style:{version:8,sources:{},glyphs:"https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",layers:[{id:"background",type:"background",paint:{"background-color":"#e6e4df"}}]},center:[26.236037037,42.982041516],zoom:9.1,maxZoom:22,attributionControl:false,preserveDrawingBuffer:true});
</script><script src="/regional-cadastre.js" defer></script></html>`;
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,"http://127.0.0.1").pathname;
 if(url==="/"){res.writeHead(200,{"content-type":"text/html; charset=utf-8"});res.end(html);return;}
 const file=files[url];if(!file){res.writeHead(404);res.end();return;}
 const [filename,contentType]=file,n=fs.statSync(filename).size,headers={"content-type":contentType,"Accept-Ranges":"bytes"};
 if(req.headers.range){const [,a,b]=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range)||[];let start=Number(a),end=b?Math.min(Number(b),n-1):n-1;
 if(!Number.isFinite(start)||start<0||start>end){res.writeHead(416,{"Content-Range":"bytes */"+n});res.end();return;}
 res.writeHead(206,{...headers,"Content-Length":end-start+1,"Content-Range":`bytes ${start}-${end}/${n}`});fs.createReadStream(filename,{start,end}).pipe(res);
 }else{res.writeHead(200,{...headers,"Content-Length":n});fs.createReadStream(filename).pipe(res);}
});
(async()=>{
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
 try{
 const page=await browser.newPage({viewport:{width:1250,height:850}});
 page.on("pageerror",e=>console.log("Page error:",e.message));page.on("console",m=>{if(m.type()==="error")console.log("Console error:",m.text().slice(0,350));});
 await page.goto("http://127.0.0.1:"+server.address().port);
 await page.waitForFunction(()=>map.getLayer("ve-ne-cadastre-overview-ownership"),{},{timeout:60000});
 await page.locator("#veRegionalCadastrePanel > details > summary").click();
 const owner=page.locator(".ve-ne-theme").nth(2);
 await owner.locator(":scope > summary").click();
 const manifest=JSON.parse(fs.readFileSync(files["/data/cadastre-ne/manifest.json"][0]));
 const land=manifest.settlements.find(r=>r.code==="47130");
 await owner.locator("select").nth(0).selectOption(land.province);await owner.locator("select").nth(1).selectOption(land.municipality);await owner.locator("select").nth(2).selectOption(land.code);
 await owner.locator(":scope > label input[type=checkbox]").first().check();
 await page.waitForFunction(()=>map.queryRenderedFeatures({layers:["ve-ne-cadastre-overview-ownership"]}).some(f=>f.properties.cadnum==="47130.501.3"),{},{timeout:90000});
 await page.waitForFunction(()=>map.queryRenderedFeatures({layers:["ve-ne-cadastre-overview-labels"]}).some(f=>f.properties.cadnum==="47130.501.3"),{},{timeout:60000});
 const state=await page.evaluate(()=>({zoom:map.getZoom(),field:map.getLayoutProperty("ve-ne-cadastre-overview-labels","text-field"),visible:map.getLayoutProperty("ve-ne-cadastre-overview-labels","visibility"),labels:map.queryRenderedFeatures({layers:["ve-ne-cadastre-overview-labels"]}).map(f=>f.properties.cadnum)}));
 assert.ok(Math.abs(state.zoom-9.1)<0.001);assert.ok(JSON.stringify(state.field).includes("cadnum"));assert.equal(state.visible,"visible");assert.ok(state.labels.includes("47130.501.3"));
 console.log("PASS: real MapLibre + PMTiles over byte range at zoom 9.1 (5 km scale); parcel ID; label visibility:",JSON.stringify(state));
 // Labels must not render outside the enabled scope.
 await page.locator("#veRegionalCadastrePanel > details > label input[type=checkbox]").first().uncheck();
 assert.equal(await page.evaluate(()=>map.getLayoutProperty("ve-ne-cadastre-overview-labels","visibility")),"none");
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);server.close();process.exitCode=1;});
