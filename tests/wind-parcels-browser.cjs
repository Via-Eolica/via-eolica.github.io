// Local integration test. The GitHub service and parcel are test fixtures;
// real data and credentials are never written by this test.
const {chromium}=require("playwright-core");
const assert=require("node:assert/strict"),http=require("http"),fs=require("fs");
const {encode,decode,validateCollection,OWNER}=require("../wind-parcels.js");
const html=`<!DOCTYPE html><html lang="bg"><div id="panel"></div><div id="popup"></div><button id="langbtn"></button>
<script src="/wind-parcels.js"></script><script src="/ve-language.js"></script>
<script>
const sources=new Map(),layers=new Map(),handlers={};
window.fakeMap={getSource:id=>sources.get(id),getLayer:id=>layers.get(id),addSource:(id,o)=>sources.set(id,{...o,setData(d){this.data=d}}),addLayer:l=>layers.set(l.id,l),getStyle:()=>({layers:[...layers.values()]}),setLayoutProperty:(id,k,v)=>{layers.get(id).layout[k]=v},on:(name,fn)=>handlers[name]=fn,queryRenderedFeatures:()=>[]};
window.synthetic={type:"Feature",geometry:{type:"Polygon",coordinates:[[[25,42],[25.01,42],[25.01,42.01],[25,42]]]},properties:{cadnum:"12345.1.1",scope_ekatte:"12345",AREA:1234}};
window.openParcel=(exact=true)=>{document.querySelector("#popup").replaceChildren(window.veWindParcels.popupContent("12345.1.1",exact?synthetic:null,{province:"Тест",municipality:"Тест",land:"Тест"},"a".repeat(40)))};
window.veWindParcelsMount(fakeMap,document.querySelector("#panel"));document.querySelector("details").open=true;
</script></html>`;
const server=http.createServer((req,res)=>{
 if(req.url==="/"){res.writeHead(200,{"content-type":"text/html; charset=utf-8"});res.end(html);return;}
 if(!["/wind-parcels.js","/ve-language.js"].includes(req.url)){res.writeHead(404);res.end();return;}
 res.writeHead(200,{"content-type":"application/javascript; charset=utf-8"});res.end(fs.readFileSync("."+req.url));
});
(async()=>{
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"/usr/bin/chromium",headless:true,args:["--no-sandbox"]});
 let data={type:"FeatureCollection",features:[]},sha="1".repeat(40),writes=0;
 try{
  async function getPage(){
   const page=await browser.newPage();page.on("pageerror",err=>console.error(err));
   await page.route("https://api.github.com/**",async route=>{
    const req=route.request();const headers={"access-control-allow-origin":"*","access-control-allow-methods":"GET,PUT,OPTIONS","access-control-allow-headers":"authorization,content-type,accept"};
    if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
    let obj;
    if(req.url().endsWith("/user"))obj={login:OWNER};
    else if(req.method()==="PUT"){const body=req.postDataJSON();assert.equal(body.sha,sha);data=validateCollection(JSON.parse(decode(body.content)));writes++;sha=(writes+1).toString().repeat(40);obj={content:{sha}};}
    else obj={type:"file",size:JSON.stringify(data).length,sha,encoding:"base64",content:encode(JSON.stringify(data))};
    return route.fulfill({status:200,headers,contentType:"application/json",body:JSON.stringify(obj)});
   });
   await page.goto("http://127.0.0.1:"+server.address().port);
   await page.getByText("Общият слой е обновен.",{exact:true}).waitFor();return page;
  }
  const p=await getPage();
  await p.evaluate(()=>openParcel(false));assert.equal(await p.locator("#popup select").isDisabled(),true);assert.ok((await p.locator("#popup").innerText()).includes("Приближете"));
  await p.evaluate(()=>openParcel(true));assert.equal(await p.locator("#popup select").isDisabled(),true);
  await p.locator("#popup button").filter({hasText:"Отключи редактирането"}).click();
  await p.locator('input[type="password"]').fill("github_pat_browser_fixture");
  await p.locator("#veWindParcelsPanel").getByRole("button",{name:"Отключи редактирането",exact:true}).click();
  await p.getByText("Редакторският достъп е потвърден.",{exact:true}).waitFor();
  await p.locator("#popup select").selectOption("turbine");await p.locator("#popup button").filter({hasText:"Запази"}).click();
  await p.waitForFunction(()=>window.fakeMap.getSource("ve-wind-parcels").data.features.length===1);
  assert.equal(writes,1);
  assert.deepEqual(data.features[0].geometry,await p.evaluate(()=>synthetic.geometry));
  assert.equal(await p.locator("#veWindParcelsToggle").isChecked(),true);
  await p.evaluate(()=>document.documentElement.lang="en");await p.getByText("Wind energy development parcels",{exact:true}).waitFor();
  assert.equal(await p.locator("#popup select").inputValue(),"turbine");
  await p.locator("#popup option").nth(2).waitFor({state:"attached"});assert.equal(await p.locator("#popup option").nth(2).textContent(),"Designated for a substation");
  await p.evaluate(()=>document.documentElement.lang="bg");await p.getByText("Имоти за вятърна енергия",{exact:true}).waitFor();
  assert.equal(await p.locator("#popup select").inputValue(),"turbine");
  const p2=await getPage();await p2.check("#veWindParcelsToggle");
  await p2.waitForFunction(()=>window.fakeMap.getSource("ve-wind-parcels").data.features[0].properties.wind_status==="turbine");
  await p2.evaluate(()=>openParcel(false));assert.equal(await p2.locator("#popup select").isDisabled(),true);
  await p.locator("#popup select").selectOption("substation");await p.locator("#popup button").filter({hasText:"Запази"}).click();
  await p.waitForFunction(()=>window.fakeMap.getSource("ve-wind-parcels").data.features[0].properties.wind_status==="substation");
  await p2.getByRole("button",{name:"Обнови",exact:true}).click();
  await p2.waitForFunction(()=>window.fakeMap.getSource("ve-wind-parcels").data.features[0].properties.wind_status==="substation");
  p.once("dialog",d=>d.accept());await p.locator("#popup select").selectOption("");await p.locator("#popup button").filter({hasText:"Запази"}).click();
  await p.waitForFunction(()=>window.fakeMap.getSource("ve-wind-parcels").data.features.length===0);
  assert.equal(writes,3);assert.equal(await p.evaluate(()=>localStorage.length),0);
  console.log("PASS: browser editing gate, zoom requirement, exact geometry, independent layer, 3 statuses, BG→EN→BG, second browser refresh and deletion; no credential storage.");
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);server.close();process.exitCode=1;});
