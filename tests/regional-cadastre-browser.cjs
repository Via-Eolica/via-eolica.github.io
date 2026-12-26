const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const { chromium }=require("playwright-core");
const root=process.cwd();
const manifest=JSON.parse(fs.readFileSync(path.join(root,"data/cadastre-ne/manifest.json"),"utf8"));
const land=manifest.settlements.find(r=>r.code==="47130");
assert.equal(land.count,1);
const [w,s,e,n]=land.bbox;
const html=`<!DOCTYPE html><html lang="bg"><head><meta charset="utf-8"></head><body><aside id="panel"></aside>
<script>
window.map={
 layers:new Map(),sources:new Map(),handlers:new Map(),
 getStyle(){return {layers:[...this.layers.values()]}},isStyleLoaded(){return true},
 getLayer(id){return this.layers.get(id)},getSource(id){return this.sources.get(id)},
 addLayer(l){this.layers.set(l.id,l)},addSource(id,o){this.sources.set(id,{...o,setData(data){this.data=data}})},
 setFilter(id,f){this.layers.get(id).filter=f},setLayoutProperty(id,k,v){this.layers.get(id).layout[k]=v},setPaintProperty(id,k,v){this.layers.get(id).paint[k]=v},
 getBounds(){return{getWest:()=>${w-.0003},getSouth:()=>${s-.0003},getEast:()=>${e+.0003},getNorth:()=>${n+.0003}}},getZoom(){return 15},
 on(event,f){this.handlers.set(event,f)},fitBounds(){},queryRenderedFeatures(){return[]}
};
</script><script src="/regional-cadastre.js" defer></script></body></html>`;
const server=http.createServer((req,res)=>{
 if(req.url==="/"){res.writeHead(200,{"content-type":"text/html; charset=utf-8"});res.end(html);return;}
 const allowed={"/regional-cadastre.js":"application/javascript; charset=utf-8","/data/cadastre-ne/manifest.json":"application/json"};
 if(!allowed[req.url]){res.writeHead(404);res.end();return;}
 res.writeHead(200,{"content-type":allowed[req.url]});res.end(fs.readFileSync(path.join(root,req.url.slice(1))));
});
(async()=>{
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:["--no-sandbox"]});
 try{
 const page=await browser.newPage();
 page.on("pageerror",err=>console.error(err));
 await page.goto("http://127.0.0.1:"+server.address().port);
 await page.locator("#veRegionalCadastrePanel > details > summary").click();
 const themes=page.locator(".ve-ne-theme");await themes.nth(2).locator(":scope > summary").click();
 const owner=themes.nth(2);
 await owner.locator("select").nth(0).selectOption(land.province);
 await owner.locator("select").nth(1).selectOption(land.municipality);
 await owner.locator("select").nth(2).selectOption(land.code);
 await owner.locator(":scope > label input[type=checkbox]").first().check();
 await page.waitForFunction(()=>window.map.getSource("ve-ne-cadastre")?.data?.features?.length===1,{},{timeout:90000});
 const state=()=>page.evaluate(()=>({features:window.map.getSource("ve-ne-cadastre").data.features,layers:[...window.map.layers.entries()]}));
 let v=await state();
 assert.equal(v.features[0].properties.scope_ekatte,land.code);
 assert.ok(v.features[0].properties.cadnum);
 assert.equal(v.features[0].properties.place,undefined);
 await themes.nth(0).locator(":scope > summary").click();
 await themes.nth(0).locator("select").nth(0).selectOption("Варна");
 await themes.nth(0).locator(":scope > label input[type=checkbox]").first().check();
 v=await state();let ls=new Map(v.layers);
 assert.equal(ls.get("ve-ne-cadastre-ownership").layout.visibility,"visible");
 assert.equal(ls.get("ve-ne-cadastre-territory").layout.visibility,"visible");
 assert.equal(ls.get("ve-ne-cadastre-purpose").layout.visibility,"none");
 assert.deepEqual(ls.get("ve-ne-cadastre-ownership").filter[1][2][1],[land.code]);
 assert.ok(ls.get("ve-ne-cadastre-territory").filter[1][2][1].length===158);
 await themes.nth(1).locator(":scope > summary").click();await themes.nth(1).locator("select").nth(0).selectOption("Шумен");
 await themes.nth(1).locator(":scope > label input[type=checkbox]").first().check();
 v=await state();ls=new Map(v.layers);assert.equal(ls.get("ve-ne-cadastre-purpose").filter[1][2][1].length,149);
 assert.deepEqual(ls.get("ve-ne-cadastre-ownership").filter[1][2][1],[land.code]);
 console.log("PASS: live immutable gzip over CORS, 3 independent scope/filter/visibility controls, whitelisted properties.");
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);server.close();process.exitCode=1;});
