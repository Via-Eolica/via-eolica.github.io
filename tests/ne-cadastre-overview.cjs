const {chromium}=require("playwright-core");
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const root=process.cwd();
const archive=path.resolve(process.argv[2]||"ne-cadastre-overview.pmtiles");
const far=path.resolve(process.argv[3]||"ne-cadastre-far.pmtiles");
const files={
 "/data/cadastre-ne/overview-far.pmtiles":[far,"application/octet-stream"],
 "/gis-layer-loading.js":[path.join(root,"gis-layer-loading.js"),"application/javascript"],
 "/gis-layer-loading.css":[path.join(root,"gis-layer-loading.css"),"text/css"],
 "/regional-cadastre.js": [path.join(root,"regional-cadastre.js"),"application/javascript"],
 "/data/cadastre-ne/manifest.json": [path.join(root,"data/cadastre-ne/manifest.json"),"application/json"],
 "/data/cadastre-ne/overview-axis.pmtiles": [archive,"application/octet-stream"],
 "/maplibre.js":[path.join(root,"node_modules/maplibre-gl/dist/maplibre-gl.js"),"application/javascript"],
 "/vendor/pmtiles.js":[path.join(root,"node_modules/pmtiles/dist/pmtiles.js"),"application/javascript"]
};
const html=`<!DOCTYPE html><html lang="bg"><meta charset="utf-8"><style>body{margin:0}#map{position:absolute;inset:0 0 0 330px;}#panel{position:absolute;inset:0 auto 0 0;width:315px;overflow:auto;background:white}</style><div id="map"></div><aside id="panel"></aside>
<link rel="stylesheet" href="/gis-layer-loading.css"><script src="/gis-layer-loading.js"></script><script src="/maplibre.js"></script><script src="/vendor/pmtiles.js"></script>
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
 await page.evaluate(()=>map.jumpTo({center:[26.236037037,42.982041516],zoom:5.2,pitch:0,bearing:0}));
 await page.waitForFunction(()=>map.getLayer("ve-ne-cadastre-far-ownership")&&map.queryRenderedFeatures({layers:["ve-ne-cadastre-far-ownership","ve-ne-cadastre-far-ownership-point"]}).some(f=>f.properties.scope_ekatte==="47130"&&f.properties.generalized===1),{},{timeout:90000});
 const territory=page.locator(".ve-ne-theme").nth(0),purposeFar=page.locator(".ve-ne-theme").nth(1);
 for(const theme of [territory,purposeFar]){
   await theme.locator(":scope > summary").click();
   await theme.locator("select").nth(0).selectOption(land.province);await theme.locator("select").nth(1).selectOption(land.municipality);await theme.locator("select").nth(2).selectOption(land.code);
   await theme.locator(":scope > label input[type=checkbox]").first().check();
 }
 await page.waitForFunction(()=>["territory","purpose","ownership"].every(t=>map.queryRenderedFeatures({layers:["ve-ne-cadastre-far-"+t,"ve-ne-cadastre-far-"+t+"-point"]}).some(f=>f.properties.scope_ekatte==="47130"&&f.properties.generalized===1&&!f.properties.cadnum)),{},{timeout:90000});
 console.log("PASS: actual generalized land scope 47130 visible independently in all three themes at zoom 5.2; no invented parcel identifiers.");
 for(const theme of [territory,purposeFar])await theme.locator(":scope > label input[type=checkbox]").first().uncheck();
 await purposeFar.locator(":scope > summary").click();
 await page.evaluate(()=>map.jumpTo({center:[26.236037037,42.982041516],zoom:9.1,pitch:0,bearing:0}));
 await page.waitForFunction(()=>map.queryRenderedFeatures({layers:["ve-ne-cadastre-overview-ownership"]}).some(f=>f.properties.cadnum==="47130.501.3"),{},{timeout:90000});
 const low=await page.evaluate(()=>({scale:map.getZoom(),parcels:map.queryRenderedFeatures({layers:["ve-ne-cadastre-overview-ownership"]}).filter(f=>f.properties.cadnum==="47130.501.3").map(f=>f.properties),labels:map.queryRenderedFeatures({layers:["ve-ne-cadastre-overview-labels"]}).map(f=>f.properties.cadnum)}));
 assert.equal(low.parcels[0].label_angle,42);assert.equal(low.parcels[0].label_minzoom,16.5);assert.ok(!low.labels.includes("47130.501.3"));
 console.log("PASS: small actual parcel remains visible at 5 km, but its label is hidden until its calculated fit zoom.");
 // Large real territorial-water parcel: the ID fits at 5 km. Test the grouped NTP legend and its physical-block color crosswalk.
 await owner.locator(":scope > label input[type=checkbox]").first().uncheck();
 const purpose=page.locator(".ve-ne-theme").nth(1);await purpose.locator(":scope > summary").click();
 await purpose.locator("select").nth(0).selectOption("Варна");await purpose.locator("select").nth(1).selectOption("Варна");await purpose.locator("select").nth(2).selectOption("10135");
 await purpose.locator(":scope > details > summary").click();
 assert.equal(await purpose.locator(".ve-ntp-family").count(),5);assert.equal(await purpose.locator(".ve-ntp-code-group").count(),22);
 await purpose.getByRole("button",{name:"Нито един",exact:true}).first().click();
 await purpose.locator("input[type=search]").fill("3300");
 await purpose.locator('input[data-ntp-code="3300"]').check();
 assert.equal(await purpose.locator('input[data-ntp-code="3300"]').isChecked(),true);
 assert.equal(await purpose.locator('input[data-ntp-code="3100"]').isChecked(),false);
 await purpose.locator(":scope > label input[type=checkbox]").first().check();
 await page.evaluate(()=>map.jumpTo({center:[28.106736392975172,43.1926596933476],zoom:9.1,pitch:0,bearing:0}));
 await page.waitForFunction(()=>map.queryRenderedFeatures({layers:["ve-ne-cadastre-overview-purpose"]}).some(f=>f.properties.cadnum==="10135.1511.1"),{},{timeout:90000});
 await page.waitForFunction(()=>map.queryRenderedFeatures({layers:["ve-ne-cadastre-overview-labels"]}).some(f=>f.properties.cadnum==="10135.1511.1"),{},{timeout:60000});
 const state=await page.evaluate(()=>({zoom:map.getZoom(),field:map.getLayoutProperty("ve-ne-cadastre-overview-labels","text-field"),rotate:map.getLayoutProperty("ve-ne-cadastre-overview-labels","text-rotate"),size:map.getLayoutProperty("ve-ne-cadastre-overview-labels","text-size"),halo:map.getPaintProperty("ve-ne-cadastre-overview-labels","text-halo-width"),colors:map.getPaintProperty("ve-ne-cadastre-overview-purpose","fill-color"),labels:map.queryRenderedFeatures({layers:["ve-ne-cadastre-overview-labels"]}).map(f=>f.properties)}));
 assert.ok(Math.abs(state.zoom-9.1)<0.001);assert.ok(JSON.stringify(state.field).includes("cadnum"));assert.ok(JSON.stringify(state.rotate).includes("label_angle"));assert.equal(state.halo,0);assert.ok(JSON.stringify(state.size).includes("7.5"));assert.ok(state.labels.some(f=>f.cadnum==="10135.1511.1"&&f.label_minzoom===9));const i=state.colors.indexOf("3300");assert.equal(state.colors[i+1],"#429DCB");
 console.log("PASS: large actual parcel identifier fits at 5 km, no halo, smaller font, physical-block color and NTP code group.");
 // Close the overview theme and inspect the same small, diagonally oriented parcel after zooming in.
 await purpose.locator(":scope > label input[type=checkbox]").first().uncheck();await owner.locator(":scope > label input[type=checkbox]").first().check();
 await page.evaluate(()=>map.jumpTo({center:[26.236037037,42.982041516],zoom:17.5,pitch:0,bearing:0}));
 await page.waitForFunction(()=>map.queryRenderedFeatures({layers:["ve-ne-cadastre-labels"]}).some(f=>f.properties.cadnum==="47130.501.3"&&f.properties.label_angle===42),{},{timeout:90000});
 let detail=await page.evaluate(()=>({halo:map.getPaintProperty("ve-ne-cadastre-labels","text-halo-width"),alignment:map.getLayoutProperty("ve-ne-cadastre-labels","text-rotation-alignment"),labels:map.queryRenderedFeatures({layers:["ve-ne-cadastre-labels"]}).map(f=>f.properties)}));
 assert.equal(detail.halo,0);assert.equal(detail.alignment,"map");assert.ok(detail.labels.some(f=>f.cadnum==="47130.501.3"&&f.label_angle===42));console.log("PASS: original detailed parcel label appears at closer scale and is oriented 42 degrees along its real longitudinal axis.");
 await page.locator("#veRegionalCadastrePanel > details > label input[type=checkbox]").first().uncheck();assert.equal(await page.evaluate(()=>map.getLayoutProperty("ve-ne-cadastre-labels","visibility")),"none");
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);server.close();process.exitCode=1;});

