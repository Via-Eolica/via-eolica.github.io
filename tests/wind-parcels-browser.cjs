// Local integration test. The GitHub service and parcel are test fixtures;
// real data and credentials are never written by this test.
const {chromium}=require("playwright-core");
const assert=require("node:assert/strict"),http=require("http"),fs=require("fs");
const {encode,decode,validateCollection,OWNER,REPO,PUBLIC_REPO,HISTORY_FIELDS,HISTORY_BRANCH,HISTORY_SEED,validateHistoryEdits,V20_BRANCH}=require("../wind-parcels.js");
const hash=require("node:crypto").createHash;
const html=`<!DOCTYPE html><html lang="bg"><div id="panel"></div><div id="popup"></div><button id="langbtn"></button><div id="canvas" style="position:fixed;right:0;top:0;width:500px;height:400px;background:#ddd;"></div>
<script src="/wind-parcels.js"></script><script src="/ve-language.js"></script>
<script>
const sources=new Map(),layers=new Map(),handlers={};
window.lastFit=null;window.maplibregl={LngLatBounds:class {constructor(){this.points=[];}extend(c){this.points.push(c);return this;}},Popup:class {constructor(){this.el=document.createElement("div");this.el.className="mock-history-popup";this.el.style.cssText="position:fixed;left:480px;top:15px;z-index:5000;background:white;max-width:350px";}setLngLat(xy){this.xy=xy;return this;}setDOMContent(el){this.el.replaceChildren(el);return this;}addTo(){document.body.append(this.el);return this;}on(event,fn){this.closed=fn;return this;}remove(){this.el.remove();this.closed?.();return this;}}};
window.historyHit=null;window.registryHit=null;window.markedHit=null;window.normalClicks=0;document.querySelector("#canvas").addEventListener("click",()=>window.normalClicks++);
window.boxZoomEnabled=true;window.fakeMap={fitBounds:bounds=>{window.lastFit=bounds.points;},boxZoom:{isEnabled:()=>window.boxZoomEnabled,disable:()=>window.boxZoomEnabled=false,enable:()=>window.boxZoomEnabled=true},getCanvas:()=>document.querySelector("#canvas"),unproject:()=>({lng:25.12345,lat:42.54321}),getCanvasContainer:()=>document.querySelector("#canvas"),getSource:id=>sources.get(id),getLayer:id=>layers.get(id),addSource:(id,o)=>sources.set(id,{...o,setData(d){this.data=d}}),addLayer:l=>layers.set(l.id,l),removeLayer:id=>layers.delete(id),removeSource:id=>sources.delete(id),getStyle:()=>({layers:[...layers.values()]}),setLayoutProperty:(id,k,v)=>{layers.get(id).layout[k]=v},setFilter:(id,f)=>{layers.get(id).filter=f},on:(name,fn)=>handlers[name]=fn,queryRenderedFeatures:(point,opts)=>opts?.layers?.includes("ve-private-history-2013-points")&&window.historyHit?[{properties:{record_id:window.historyHit}}]:opts?.layers?.includes("ve-private-register-v20-position")&&window.registryHit?window.registryHit.map(properties=>({properties})):opts?.layers?.includes("ve-wind-parcels-fill")&&window.markedHit?[{properties:{cadnum:window.markedHit}}]:[]};
window.synthetic={type:"Feature",geometry:{type:"Polygon",coordinates:[[[25,42],[25.01,42],[25.01,42.01],[25,42]]]},properties:{cadnum:"12345.1.1",scope_ekatte:"12345",AREA:1234}};
window.openParcel=(exact=true)=>{{const box=window.veWindParcels?.popupContent("12345.1.1",exact?synthetic:null,{province:"Тест",municipality:"Тест",land:"Тест"},"a".repeat(40));document.querySelector("#popup").replaceChildren(...(box?[box]:[]));}};
const controller=window.veWindParcelsMount(fakeMap,document.querySelector("#panel"));
window.publicTimeOffset=0;const actualNow=Date.now.bind(Date);Date.now=()=>actualNow()+window.publicTimeOffset;
window.synthetic2={...synthetic,properties:{...synthetic.properties,cadnum:"12345.1.2"}};
window.boxState="boxInactive";window.boxBounds=null;window.boxFeatures=[synthetic,synthetic2];
const fixtureSelect=bounds=>{window.boxBounds=bounds;const x=typeof bounds[0]==="number"?bounds[0]:bounds.x;const features=typeof x==="number"?(x<50?[synthetic]:x<100?[synthetic2]:[]):window.boxFeatures;return features.map(exact=>({id:exact.properties.cadnum,exact,admin:{province:"Тест",municipality:"Тест",land:"Тест"},revision:"a".repeat(40)}));};
controller?.setBoxSelector?.({ready:()=>window.boxState,select:fixtureSelect,selectPoint:point=>window.boxState&&window.boxState!=="boxLoading"?[]:fixtureSelect(point),closePopup:()=>document.querySelector("#popup").replaceChildren()});
</script></html>`;
const server=http.createServer((req,res)=>{
 if(req.url==="/"||req.url==="/?private=1"){res.writeHead(200,{"content-type":"text/html; charset=utf-8"});res.end(html);return;}
 if(!["/wind-parcels.js","/ve-language.js"].includes(req.url)){res.writeHead(404);res.end();return;}
 res.writeHead(200,{"content-type":"application/javascript; charset=utf-8"});res.end(fs.readFileSync("."+req.url));
});
(async()=>{
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"/usr/bin/chromium",headless:true,args:["--no-sandbox"]});
 let data={type:"FeatureCollection",features:[]},sha="1".repeat(40),writes=0,reads=0,requests=0,publicReads=0,publicDownloads=0,failNextWrite=false;
 const historySeed=Array.from({length:4485},(_,i)=>{const id="WF2013-"+(i+1),xy=[25+i*0.00001,42];return {type:"Feature",id,geometry:{type:"Point",coordinates:xy},properties:{...Object.fromEntries(HISTORY_FIELDS.map(k=>[k,null])),record_id:id,longitude:xy[0],latitude:xy[1],Investor:i===1?"Second investor":"Synthetic archive",is_current:0}};});
 const historyFiles={};const historyShards=[];
 for(let i=0;i<historySeed.length;i+=300){const path="points-"+String(i/300+1).padStart(2,"0")+".geojson",features=historySeed.slice(i,i+300);historyShards.push({path,count:features.length});historyFiles[path]={type:"FeatureCollection",features};}
 historyFiles["manifest.json"]={schema_version:1,initial_point_count:4485,fields:HISTORY_FIELDS,shards:historyShards};
 let historyJournal={schema_version:1,changes:{}},historySha="6".repeat(40),historyWrites=0,historyReads=0;
 let registryReads=0,corruptRegistryOnce=true;
 // Synthetic V20 register: 100 records covering 1199 dossier ids; no real data.
 const v20Projects=Array.from({length:100},(_,i)=>({id:"MOSV-"+(i+1),lots:i?[i+1]:[1,...Array.from({length:1099},(_,j)=>101+j)],name:"Synthetic project "+(i+1),dossier:"DOS-"+i,investor:"Synthetic investor",period:i<60?"historical":"new",year:i<60?2012:2023,year_basis:"notification",registry_status:i<10||i>=90?"Текуща на Етап Преценяване":"Приключила с решение",legal_status:i===1?"loss_confirmed":"unverified",dossiers:["https://example.com/dossier"],documents:[{type:"decision",name:"Synthetic decision",url:"https://example.com/official-document"}]}));
 const v20Square={type:"Polygon",coordinates:[[[25,42],[25.01,42],[25.01,42.01],[25,42]]]},v20Point={type:"Point",coordinates:[25,42]};
 const v20Geoms=[];v20Projects.forEach((project,i)=>{const kinds=i<90?[i<80?"parcel":"associated_parcel","hull",i%2?"position":"centroid"]:["reference"];for(const kind of kinds)v20Geoms.push({type:"Feature",id:project.id+"-"+kind,geometry:["position","centroid","reference"].includes(kind)?v20Point:v20Square,properties:{project_id:project.id,period:project.period,kind}});});
 const v20Count=kinds=>v20Geoms.filter(f=>kinds.includes(f.properties.kind)).length;
 const registryFiles={},registryManifest={schema:"via-eolica-private-register-v20-map",private_only:true,source_version:"V20-100pct-COVERAGE",dossier_count:1199,project_record_count:100,period_counts:{historical:60,new:40},feature_counts:Object.fromEntries(["hull","parcel","associated_parcel","position","centroid","reference"].map(k=>[k,v20Count([k])])),tables:{}};
 for(const [k,arr] of [["projects",v20Projects],["geometries",v20Geoms]]){const path=k+"-01.json",str=JSON.stringify(arr);registryFiles[path]=str;registryManifest.tables[k]=[{path,count:arr.length,bytes:Buffer.byteLength(str),sha256:hash("sha256").update(str).digest("hex")}];}
 registryFiles["manifest.json"]=JSON.stringify(registryManifest);
 let publishedData=structuredClone(data),publishedSha=sha;
 const synchronize=()=>{publishedData=structuredClone(data);publishedSha=sha;};
 try{
  async function getPage(privateMode=true){
   const page=await browser.newPage();page.on("pageerror",err=>console.error(err));
   await page.route("https://api.github.com/**",async route=>{
    const req=route.request();const headers={"access-control-allow-origin":"*","access-control-allow-methods":"GET,POST,PUT,OPTIONS","access-control-allow-headers":"authorization,content-type,accept"};
    if(req.method()==="OPTIONS")return route.fulfill({status:204,headers});
    let obj;const token=req.headers().authorization;
    if(req.url().includes("/git/ref/heads/")){
     assert.equal(token,undefined);assert.equal(req.method(),"GET");assert.ok(req.url().includes("/repos/"+PUBLIC_REPO+"/"));publicReads++;
     return route.fulfill({status:200,headers,contentType:"application/json",body:JSON.stringify({object:{sha:publishedSha}})});
    }
    if(req.url().includes("/repos/"+PUBLIC_REPO+"/contents/")){assert.equal(token,undefined);assert.equal(req.method(),"GET");return route.fulfill({status:200,headers,contentType:"application/json",body:JSON.stringify({sha:publishedSha})});}
    requests++;assert.ok(token?.startsWith("Bearer github_pat_"));
    if(req.url().includes("/contents/")&&req.url().includes("ref="+V20_BRANCH)){
     assert.ok(req.url().includes("/repos/"+REPO+"/"));assert.equal(req.method(),"GET");registryReads++;const path=new URL(req.url()).pathname.split("/").at(-1);let str=registryFiles[path];assert.ok(str);if(corruptRegistryOnce&&path==="projects-01.json"){corruptRegistryOnce=false;str=str.replace("Synthetic project 1","Synthetic project X");}obj={type:"file",sha:"a".repeat(40),size:Buffer.byteLength(str),encoding:"base64",content:encode(str)};return route.fulfill({status:200,headers,contentType:"application/json",body:JSON.stringify(obj)});
    }
    if(req.url().includes("/contents/")&&(req.url().includes("ref="+HISTORY_SEED)||req.url().includes("ref="+HISTORY_BRANCH)||req.url().endsWith("/edits.json"))){
     assert.ok(req.url().includes("/repos/"+REPO+"/"));const url=new URL(req.url()),path=url.pathname.split("/").at(-1);historyReads++;
     if(req.method()==="PUT"){const b=req.postDataJSON();assert.equal(path,"edits.json");assert.equal(b.branch,HISTORY_BRANCH);assert.equal(b.sha,historySha);historyJournal=validateHistoryEdits(JSON.parse(decode(b.content)));historyWrites++;historySha=(10+historyWrites).toString(16).repeat(40);obj={content:{sha:historySha}};}
     else {const v=path==="edits.json"?historyJournal:historyFiles[path];assert.ok(v);const str=JSON.stringify(v);obj={type:"file",sha:path==="edits.json"?historySha:"a".repeat(40),size:str.length,encoding:"base64",content:encode(str)};}
     return route.fulfill({status:200,headers,contentType:"application/json",body:JSON.stringify(obj)});
    }
    if(req.url().endsWith("/user")){
     if(token.endsWith("_expired"))return route.fulfill({status:401,headers,contentType:"application/json",body:"{}"});
     if(token.endsWith("_identity403"))return route.fulfill({status:403,headers,contentType:"application/json",body:"{}"});
     obj={login:token.endsWith("_wrong")?"not-the-owner":OWNER};
    }
    else if(req.method()==="POST"){
     assert.ok(req.url().endsWith("/repos/"+REPO+"/git/blobs"));
     const body=req.postDataJSON();assert.equal(body.content,'{"type":"FeatureCollection","features":[]}\n');assert.equal(body.encoding,"utf-8");
     if(token.endsWith("_readonly"))return route.fulfill({status:403,headers,contentType:"application/json",body:"{}"});
     obj={sha:"66b7952b5620e1b78e0b4962e73e13f1151f6918"};
    }
    else if(req.method()==="PUT"){assert.ok(req.url().includes("/repos/"+REPO+"/"));
     if(failNextWrite){failNextWrite=false;return route.fulfill({status:403,headers,contentType:"application/json",body:"{}"});}
     const body=req.postDataJSON();assert.equal(body.sha,sha);data=validateCollection(JSON.parse(decode(body.content)));writes++;sha=(writes+1).toString().repeat(40);obj={content:{sha}};}
    else {assert.ok(req.url().includes("/repos/"+REPO+"/"));
     if(token.endsWith("_read403")||token.endsWith("_read404"))return route.fulfill({status:token.endsWith("_read403")?403:404,headers,contentType:"application/json",body:"{}"});
     reads++;obj={type:"file",size:JSON.stringify(data).length,sha,encoding:"base64",content:encode(JSON.stringify(data))};}
    return route.fulfill({status:200,headers,contentType:"application/json",body:JSON.stringify(obj)});
   });
   await page.route("https://raw.githubusercontent.com/**",async route=>{
    const req=route.request();assert.equal(req.headers().authorization,undefined);assert.equal(req.method(),"GET");assert.ok(req.url().includes("/"+PUBLIC_REPO+"/"+publishedSha+"/"));publicDownloads++;
    return route.fulfill({status:200,headers:{"access-control-allow-origin":"*"},contentType:"application/json",body:JSON.stringify(publishedData)});
   });
   await page.goto("http://127.0.0.1:"+server.address().port+(privateMode?"/?private=1":"/"));return page;
  }
  async function assertLocked(page){
   assert.equal(await page.locator("#veWindParcelsPanel,#veHistoryPrivatePanel,#veRegistryDatabasePanel,.mock-history-popup").count(),0);
   assert.equal(await page.evaluate(()=>!!fakeMap.getSource("ve-private-history-2013")||!!fakeMap.getSource("ve-private-register-v20")),false);
   assert.equal(await page.locator("#veWindBoxOverlay,#veWindBoxResult,#veWindBoxSelect,#veWindClickSelect").count(),0);assert.equal(await page.evaluate(()=>boxZoomEnabled),true);
   assert.equal(await page.evaluate(()=>!!fakeMap.getSource("ve-wind-parcels-selection")),false);
   assert.equal(await page.evaluate(()=>!!fakeMap.getSource("ve-wind-parcels")),false);
   await page.evaluate(()=>openParcel(true));assert.equal(await page.locator("#popup select").count(),0);
  }
  async function login(page,token="github_pat_browser_fixture"){
   await page.locator('input[type="password"]').fill(token);
   await page.getByRole("button",{name:"Отключи редактирането",exact:true}).click();
  }
  const guest=await getPage(false);
  await guest.waitForFunction(()=>!!fakeMap.getSource("ve-wind-parcels"));
  assert.equal(await guest.locator("#veWindParcelsPanel").count(),1);assert.equal(await guest.locator("#vePrivateParcelLogin,#veWindBoxSelect,#veWindClickSelect,input[type=password]").count(),0);
  assert.equal(requests,0);assert.equal(publicReads,1);assert.equal(publicDownloads,1);
  async function refreshGuest(expected){
   await guest.bringToFront();
   await guest.evaluate(()=>{window.publicTimeOffset+=31000;window.dispatchEvent(new Event("focus"));});
   await guest.waitForFunction(count=>fakeMap.getSource("ve-wind-parcels").data.features.length===count,expected);
  }
  const p=await getPage();await assertLocked(p);assert.equal(requests,0);
  await login(p,"github_pat_browser_wrong");
  await p.getByText("Ключът не е на собственика на Via Eolica.",{exact:true}).waitFor();await assertLocked(p);assert.equal(reads,0);
  const settings=new URL(await p.getByRole("link",{name:"Създай ограничен GitHub ключ"}).getAttribute("href"));
  assert.equal(settings.searchParams.get("target_name"),"ladenspark-beep");assert.equal(settings.searchParams.get("contents"),"write");
  for(const [token,message] of [["ghp_fixture","Classic ключът не се приема"],["github_pat_expired","HTTP 401"],["github_pat_identity403","GitHub отказа проверката на профила"],["github_pat_readonly","Ключът няма право за запис"],["github_pat_read403","GitHub отказа четене"],["github_pat_read404","HTTP 404"]]){
   await login(p,token);await p.getByRole("status").filter({hasText:message}).waitFor();await assertLocked(p);
  }
  await p.evaluate(()=>document.documentElement.lang="en");await p.getByText(/GitHub cannot find the layer/).waitFor();
  await p.evaluate(()=>document.documentElement.lang="bg");await p.getByText(/GitHub не намира слоя/).waitFor();
  await login(p);
  await p.getByText("Правото за запис в личния слой е потвърдено.",{exact:true}).waitFor();
  assert.equal(await p.getByRole("button",{name:"Експорт GeoJSON",exact:true}).count(),0);
  await p.evaluate(()=>openParcel(false));assert.equal(await p.locator("#popup select").isDisabled(),true);assert.ok((await p.locator("#popup").innerText()).includes("Приближете"));
  await p.evaluate(()=>openParcel(true));assert.equal(await p.locator("#popup select").isDisabled(),false);
  await p.locator("#popup select").selectOption("turbine");
  failNextWrite=true;await p.locator("#popup button").filter({hasText:"Запази"}).click();
  await p.locator("#popup small[role=status]").filter({hasText:"GitHub отказа запис"}).waitFor();
  assert.equal(await p.locator("#vePrivateParcelLogin").isVisible(),false);assert.equal(await p.locator("#popup select").inputValue(),"turbine");assert.equal(writes,0);
  await p.locator("#popup button").filter({hasText:"Запази"}).click();
  await p.waitForFunction(()=>window.fakeMap.getSource("ve-wind-parcels").data.features.length===1);
  assert.equal(writes,1);
  assert.equal(await guest.evaluate(()=>fakeMap.getSource("ve-wind-parcels").data.features.length),0);assert.equal(publishedData.features.length,0);synchronize();
  await refreshGuest(1);assert.equal(await guest.evaluate(()=>fakeMap.getSource("ve-wind-parcels").data.features[0].properties.wind_status),"turbine");
  await guest.evaluate(()=>openParcel(true));assert.equal(await guest.locator("#popup select,#popup button").count(),0);assert.ok((await guest.locator("#popup").innerText()).includes("Устроен за ветрогенератор"));
  // Each category is ticked on and off by itself; the map keeps one fill and one line layer.
  const shownCategories=page=>page.evaluate(()=>["ve-wind-parcels-fill","ve-wind-parcels-line"].map(id=>fakeMap.getLayer(id).filter[2][1]));
  const tick=(page,key)=>page.evaluate(k=>document.querySelector('#veWindParcelsPanel input[data-category="'+k+'"]').click(),key);
  assert.equal(await guest.locator("#veWindParcelsPanel input[data-category]").count(),4);assert.equal(await p.locator("#veWindParcelsPanel input[data-category]").count(),5);
  await tick(guest,"turbine");
  for(const keys of await shownCategories(guest))assert.deepEqual(keys,["substation","prepared","pv"]);
  assert.equal(await guest.evaluate(()=>veWindParcels.legend().entries.length),3);
  for(const key of ["substation","prepared","pv"])await tick(guest,key);assert.equal(await guest.evaluate(()=>veWindParcels.legend()),null);
  for(const key of ["substation","prepared","pv"])await tick(guest,key);
  await guest.evaluate(()=>openParcel(true));assert.equal(await guest.locator("#popup .ve-wind-parcels-public-popup").count(),0);
  await tick(guest,"turbine");
  for(const keys of await shownCategories(guest))assert.deepEqual(keys,["turbine","substation","prepared","pv"]);
  await guest.evaluate(()=>openParcel(true));

  assert.deepEqual(data.features[0].geometry,await p.evaluate(()=>synthetic.geometry));
  assert.equal(await p.locator("#veWindParcelsToggle").isChecked(),true);
  await p.evaluate(()=>document.documentElement.lang="en");await p.getByText("Wind energy development parcels",{exact:true}).waitFor();
  assert.equal(await p.locator("#popup select").inputValue(),"turbine");
  await p.locator("#popup option").nth(2).waitFor({state:"attached"});assert.equal(await p.locator("#popup option").nth(2).textContent(),"Designated for a substation");
  await p.evaluate(()=>document.documentElement.lang="bg");await p.getByText("Имоти за вятърна енергия",{exact:true}).waitFor();
  assert.equal(await p.locator("#popup select").inputValue(),"turbine");
  const p2=await getPage();await assertLocked(p2);await login(p2);await p2.getByText("Правото за запис в личния слой е потвърдено.",{exact:true}).waitFor();
  await p2.waitForFunction(()=>window.fakeMap.getSource("ve-wind-parcels").data.features[0].properties.wind_status==="turbine");
  await p2.evaluate(()=>openParcel(false));assert.equal(await p2.locator("#popup select").inputValue(),"turbine");
  await tick(p,"substation");
  for(const keys of await shownCategories(p))assert.ok(!keys.includes("substation"));
  assert.ok(!(await p.evaluate(()=>veWindParcels.legend().entries.some(e=>e.label==="Устроен за подстанция"))));
  await p.locator("#popup select").selectOption("substation");await p.locator("#popup button").filter({hasText:"Запази"}).click();
  await p.waitForFunction(()=>window.fakeMap.getSource("ve-wind-parcels").data.features[0].properties.wind_status==="substation");
  assert.equal(await p.locator('#veWindParcelsPanel input[data-category="substation"]').isChecked(),true);
  for(const keys of await shownCategories(p))assert.ok(keys.includes("substation"));
  synchronize();await guest.bringToFront();await guest.evaluate(()=>{window.publicTimeOffset+=31000;window.dispatchEvent(new Event("focus"));});
  await guest.waitForFunction(()=>fakeMap.getSource("ve-wind-parcels").data.features[0].properties.wind_status==="substation");
  await guest.getByText("Устроен за подстанция",{exact:true}).last().waitFor();

  await p2.bringToFront();await p2.evaluate(()=>window.dispatchEvent(new Event("focus")));
  await p2.waitForFunction(()=>window.fakeMap.getSource("ve-wind-parcels").data.features[0].properties.wind_status==="substation");
  p.once("dialog",d=>d.accept());await p.locator("#popup select").selectOption("");await p.locator("#popup button").filter({hasText:"Запази"}).click();
  await p.waitForFunction(()=>window.fakeMap.getSource("ve-wind-parcels").data.features.length===0);
  assert.equal(writes,3);assert.equal(await p.evaluate(()=>localStorage.length),0);
  synchronize();await refreshGuest(0);assert.equal(await guest.locator("#popup .ve-wind-parcels-public-popup").count(),0);
  // The actual mouse gesture must select normalized screen bounds in either
  // direction, show a count and full-geometry preview, and make one private write.
  const boxButton=p.locator("#veWindBoxSelect");
  await boxButton.click();await p.getByText("Включете кадастралния слой и изберете видимите класове.").waitFor();
  await p.evaluate(()=>boxState="boxZoom");await boxButton.click();await p.getByText("Приближете до оригиналните кадастрални граници за правоъгълна селекция.").waitFor();
  await p.evaluate(()=>boxState=null);
  async function draw(){
   await boxButton.click();await p.locator("#veWindBoxOverlay").waitFor();
   const b=await p.locator("#canvas").boundingBox();await p.mouse.move(b.x+150,b.y+160);await p.mouse.down();await p.mouse.move(b.x+25,b.y+40,{steps:5});await p.mouse.up();
   await p.locator("#veWindBoxResult").waitFor();
   assert.deepEqual(await p.evaluate(()=>boxBounds),[[25,40],[150,160]]);
  }
  await draw();assert.equal(await p.locator("#veWindBoxResult strong").innerText(),"2 · Избрани кадастрални имоти");
  assert.equal(await p.evaluate(()=>fakeMap.getSource("ve-wind-parcels-selection").data.features.length),2);
  assert.equal(writes,3);await p.locator("#veWindBoxStatus").selectOption("prepared");
  await p.evaluate(()=>document.documentElement.lang="en");await p.getByText("2 · Selected cadastral parcels",{exact:true}).waitFor();assert.equal(await p.locator("#veWindBoxStatus").inputValue(),"prepared");
  await p.evaluate(()=>document.documentElement.lang="bg");await p.getByText("2 · Избрани кадастрални имоти",{exact:true}).waitFor();
  failNextWrite=true;await p.locator("#veWindBoxResult button").filter({hasText:"Запази"}).click();
  await p.locator("#veWindBoxResult small[role=status]").filter({hasText:"GitHub отказа запис"}).waitFor();
  assert.equal(await p.locator("#vePrivateParcelLogin").isVisible(),false);assert.equal(await p.locator("#veWindBoxStatus").inputValue(),"prepared");assert.equal(writes,3);
  assert.equal(await p.evaluate(()=>fakeMap.getSource("ve-wind-parcels-selection").data.features.length),2);
  await p.locator("#veWindBoxResult button").filter({hasText:"Запази"}).click();
  await p.waitForFunction(()=>fakeMap.getSource("ve-wind-parcels").data.features.length===2);
  assert.equal(writes,4);assert.ok(data.features.every(f=>f.properties.wind_status==="prepared"));assert.equal(await p.locator("#veWindBoxResult").count(),0);
  assert.equal(await p.evaluate(()=>!!fakeMap.getSource("ve-wind-parcels-selection")),false);
  await draw();await p.evaluate(()=>veWindParcels.invalidateBoxSelection());assert.equal(await p.locator("#veWindBoxResult").count(),0);assert.equal(writes,4);
  await draw();await p.keyboard.press("Escape");assert.equal(await p.locator("#veWindBoxResult").count(),0);assert.equal(writes,4);
  await draw();await p.locator("#veWindBoxStatus").selectOption("remove");p.once("dialog",d=>d.accept());await p.locator("#veWindBoxResult button").filter({hasText:"Запази"}).click();
  await p.waitForFunction(()=>fakeMap.getSource("ve-wind-parcels").data.features.length===0);assert.equal(writes,5);
  console.log("PASS: mouse rectangle, reverse drag, count, exact preview, translation, one batch write, cancel and repeat selection.");

  // Default private mode is first-click selection; Shift toggles additional
  // parcels. Attributes mode and explicit popup selection remain available.
  const shiftPoint=async(page,x)=>{const b=await page.locator("#canvas").boundingBox();await page.keyboard.down("Shift");try{await page.mouse.click(b.x+x,b.y+30);}finally{await page.keyboard.up("Shift");}};
  assert.equal(await p.locator("#veWindClickSelect").isChecked(),true);assert.equal(await p.evaluate(()=>boxZoomEnabled),false);
  const plainBefore=await p.evaluate(()=>normalClicks);const pb=await p.locator("#canvas").boundingBox();await p.mouse.click(pb.x+25,pb.y+30);
  await p.getByText("1 · Избрани кадастрални имоти",{exact:true}).waitFor();assert.equal(await p.evaluate(()=>normalClicks),plainBefore);assert.deepEqual(await p.evaluate(()=>boxBounds),[25,30]);
  // Ordinary click replaces a previous multiple selection; explicit attributes
  // mode passes unmodified clicks through to the original popup listener.
  await shiftPoint(p,75);await p.getByText("2 · Избрани кадастрални имоти",{exact:true}).waitFor();await p.mouse.click(pb.x+25,pb.y+30);await p.getByText("1 · Избрани кадастрални имоти",{exact:true}).waitFor();
  await p.locator("#veWindBoxResult button").filter({hasText:"Режим атрибути"}).click();assert.equal(await p.locator("#veWindClickSelect").isChecked(),false);assert.equal(await p.locator("#veWindBoxResult").count(),0);
  await p.mouse.click(pb.x+25,pb.y+30);assert.equal(await p.evaluate(()=>normalClicks),plainBefore+1);assert.equal(await p.locator("#veWindBoxResult").count(),0);
  await p.evaluate(()=>openParcel(true));await p.locator("#popup button").filter({hasText:"Добави или махни"}).click();await p.getByText("1 · Избрани кадастрални имоти",{exact:true}).waitFor();await p.keyboard.press("Escape");
  await p.locator("#veWindClickSelect").check();
  // Map-event fallback, including duplicate delivery of one original event and
  // an already verified rendered parcel during background source loading.
  assert.equal(await p.evaluate(()=>{boxState="boxLoading";const e=new MouseEvent("click",{button:0,shiftKey:true});const point={x:25,y:30};return veWindParcels.handleParcelClick(point,e)&&veWindParcels.handleParcelClick(point,e);}),true);
  await p.getByText("1 · Избрани кадастрални имоти",{exact:true}).waitFor();await p.evaluate(()=>boxState=null);
  await p.locator("#veWindBoxStatus").selectOption("prepared");await shiftPoint(p,75);
  await p.getByText("2 · Избрани кадастрални имоти",{exact:true}).waitFor();assert.equal(await p.locator("#veWindBoxStatus").inputValue(),"prepared");assert.equal(writes,5);
  await p.evaluate(()=>veWindParcels.invalidateBoxSelection("view"));assert.equal(await p.evaluate(()=>fakeMap.getSource("ve-wind-parcels-selection").data.features.length),2);
  await p.evaluate(()=>document.documentElement.lang="en");await p.getByText("2 · Selected cadastral parcels",{exact:true}).waitFor();
  await shiftPoint(p,25);await p.getByText("1 · Selected cadastral parcels",{exact:true}).waitFor();assert.equal(await p.locator("#veWindBoxStatus").inputValue(),"prepared");
  await shiftPoint(p,150);assert.equal(await p.evaluate(()=>fakeMap.getSource("ve-wind-parcels-selection").data.features.length),1);
  await shiftPoint(p,25);await p.getByText("2 · Selected cadastral parcels",{exact:true}).waitFor();
  await p.evaluate(()=>document.documentElement.lang="bg");await p.getByText("2 · Избрани кадастрални имоти",{exact:true}).waitFor();
  await p.locator("#veWindBoxResult button").filter({hasText:"Запази"}).click();await p.waitForFunction(()=>fakeMap.getSource("ve-wind-parcels").data.features.length===2);assert.equal(writes,6);assert.ok(data.features.every(f=>f.properties.wind_status==="prepared"));
  // When the national cadastral layer is off, already classified parcels can
  // still be selected using the previously verified geometry in the personal layer.
  await p.evaluate(()=>{boxState="boxInactive";markedHit="12345.1.1";});await shiftPoint(p,25);
  await p.getByText("1 · Избрани кадастрални имоти",{exact:true}).waitFor();
  await p.evaluate(()=>markedHit="12345.1.2");await shiftPoint(p,75);await p.getByText("2 · Избрани кадастрални имоти",{exact:true}).waitFor();
  await p.evaluate(()=>veWindParcels.invalidateBoxSelection("scope"));assert.equal(await p.locator("#veWindBoxResult").count(),0);assert.equal(writes,6);
  await p.evaluate(()=>markedHit="12345.1.1");await shiftPoint(p,25);await p.evaluate(()=>markedHit="12345.1.2");await shiftPoint(p,75);
  await p.locator("#veWindBoxStatus").selectOption("remove");p.once("dialog",d=>d.accept());await p.locator("#veWindBoxResult button").filter({hasText:"Запази"}).click();
  await p.waitForFunction(()=>fakeMap.getSource("ve-wind-parcels").data.features.length===0);assert.equal(writes,7);
  await p.evaluate(()=>{boxState=null;markedHit=null;});await shiftPoint(p,25);await p.keyboard.press("Escape");assert.equal(await p.locator("#veWindBoxResult").count(),0);assert.equal(writes,7);
  // Touch screens: taps without Shift add and remove parcels in the multi mode.
  {const tap=async x=>{const b=await p.locator("#canvas").boundingBox();await p.mouse.click(b.x+x,b.y+30);};
   const count=n=>p.getByText(n+" · Избрани кадастрални имоти",{exact:true}).waitFor();
   await tap(25);await count(1);await tap(75);await count(1);
   await p.locator("#veWindMultiInline").check();assert.equal(await p.locator("#veWindMultiSelect").isChecked(),true);
   await tap(25);await count(2);await tap(75);await count(1);await tap(75);await count(2);
   await p.evaluate(()=>document.documentElement.lang="en");await p.getByText("Select several by tapping",{exact:true}).first().waitFor({state:"attached"});await p.evaluate(()=>document.documentElement.lang="bg");
   await p.locator("#veWindBoxResult button").filter({hasText:"Отказ"}).click();assert.equal(await p.locator("#veWindMultiSelect").isChecked(),false);
   await tap(25);await count(1);await tap(75);await count(1);
   await p.locator("#veWindMultiSelect").check();await tap(25);await count(2);
   await p.locator("#veWindBoxResult button").filter({hasText:"Режим атрибути"}).click();assert.equal(await p.locator("#veWindMultiSelect").isChecked(),false);
   await p.locator("#veWindClickSelect").check();assert.equal(writes,7);
   console.log("PASS: multi-select by tapping adds and removes parcels without Shift and switches off cleanly.");}
  await shiftPoint(guest,25);assert.equal(await guest.locator("#veWindBoxResult").count(),0);assert.equal(writes,7);
  console.log("PASS: plain click selects one parcel, Shift-click toggles, attributes mode, popup selection, forwarded map-event deduplication, selection while another shard loads, pan-safe selection, language and status persistence, batch write, removal, scope invalidation, Escape and public privacy.");

  // Private-only history: lazy immutable archive, note editing, remove/restore, add,
  // persistence on a second authenticated browser, and BG/EN/BG without losing input.
  assert.equal(historyReads,0);assert.equal(await guest.locator("#veHistoryPrivatePanel").count(),0);
  await p.locator("#veHistoryPrivatePanel summary").first().click();
  await p.locator("#veHistoryPrivateToggle").check();
  await p.waitForFunction(()=>fakeMap.getSource("ve-private-history-2013")?.data.features.length===4485);
  const colors=await p.evaluate(()=>fakeMap.getSource("ve-private-history-2013").data.features.slice(0,3).map(f=>f.properties.investor_color));
  assert.equal(colors[0],colors[2]);assert.notEqual(colors[0],colors[1]);
  await p.locator("#veHistoryPrivateSearch").fill("WF2013-1");
  await p.evaluate(()=>window.historyHit="WF2013-1");const hitbox=await p.locator("#canvas").boundingBox();await p.mouse.click(hitbox.x+25,hitbox.y+25);await p.evaluate(()=>window.historyHit=null);
  await p.locator(".mock-history-popup #veHistoryPrivateNotes").waitFor();
  assert.ok((await p.locator(".mock-history-popup").innerText()).includes("Synthetic archive"));
  assert.equal(await p.locator(".mock-history-popup details[open]").count(),1);
  await p.locator("#veHistoryPrivateNotes").fill("Synthetic note");
  await p.evaluate(()=>document.documentElement.lang="en");
  await p.getByText("Private historical points (2013)",{exact:true}).waitFor();assert.equal(await p.locator("#veHistoryPrivateNotes").inputValue(),"Synthetic note");
  await p.evaluate(()=>document.documentElement.lang="bg");
  await p.getByText("Лични исторически точки (2013)",{exact:true}).waitFor();
  await p.locator("#veHistoryPrivateSave").click();await p.waitForFunction(()=>fakeMap.getSource("ve-private-history-2013").data.features.find(f=>f.id==="WF2013-1").properties.has_notes);
  assert.equal(historyJournal.changes["WF2013-1"].notes,"Synthetic note");assert.equal(historyWrites,1);
  await p2.locator("#veHistoryPrivatePanel summary").first().click();await p2.locator("#veHistoryPrivateToggle").check();
  await p2.waitForFunction(()=>fakeMap.getSource("ve-private-history-2013")?.data.features.length===4485);
  await p2.locator("#veHistoryPrivateSearch").fill("WF2013-1");await p2.locator("#veHistoryPrivateResults").selectOption("WF2013-1");
  assert.equal(await p2.locator("#veHistoryPrivateNotes").inputValue(),"Synthetic note");
  p.once("dialog",d=>d.accept());await p.locator("#veHistoryPrivateRemove").click();
  await p.waitForFunction(()=>fakeMap.getSource("ve-private-history-2013")?.data.features.length===4484);
  await p.locator("#veHistoryPrivatePanel").getByRole("checkbox",{name:"Включи премахнатите точки"}).check();
  await p.locator("#veHistoryPrivateResults").selectOption("WF2013-1");await p.locator("#veHistoryPrivateRemove").click();
  await p.waitForFunction(()=>fakeMap.getSource("ve-private-history-2013")?.data.features.length===4485);
  await p.locator("#veHistoryPrivateAdd").click();const hbox=await p.locator("#canvas").boundingBox();await p.mouse.click(hbox.x+25,hbox.y+25);
  await p.locator("#veHistoryPrivateCreate").waitFor();assert.equal(await p.locator("#veHistoryPrivateLon").inputValue(),"25.12345");
  await p.locator("#veHistoryPrivateNotes").fill("Manual synthetic point");await p.locator("#veHistoryPrivateCreate").click();
  await p.waitForFunction(()=>fakeMap.getSource("ve-private-history-2013")?.data.features.length===4486);
  assert.equal(historyWrites,4);assert.ok(Object.values(historyJournal.changes).some(e=>e.notes==="Manual synthetic point"&&e.feature?.geometry.coordinates[0]===25.12345));
  assert.equal(await guest.evaluate(()=>!!fakeMap.getSource("ve-private-history-2013")),false);
  console.log("PASS: private 4485-point history loads only on demand; note, delete, restore, map addition, second browser persistence, language switch, no public exposure.");
  // Registry catalogue and private map geometries are separate from archive and parcel edits.
  assert.equal(registryReads,0);assert.equal(await guest.locator("#veRegistryDatabasePanel").count(),0);
  await p.locator("#veHistoryPrivateToggle").uncheck();const panel=p.locator("#veRegistryDatabasePanel");await panel.locator("summary").first().click();
  const toggle=p.locator("#veRegistryDatabaseToggle"),results=p.locator("#veRegistryProjectResults"),search=p.locator("#veRegistryProjectSearch"),title=panel.locator("strong").getByText("Synthetic project 1",{exact:true});
  const shown=predicate=>p.waitForFunction(`(${predicate})(fakeMap.getSource("ve-private-register-v20")?.data.features||[])`);
  const total=n=>shown(`f=>f.length===${n}`);
  // A tampered shard must be refused before anything reaches the map.
  await toggle.check();await panel.getByRole("status").filter({hasText:"V20 не е достъпна"}).waitFor();
  assert.equal(await p.evaluate(()=>!!fakeMap.getSource("ve-private-register-v20")),false);
  await toggle.uncheck();await toggle.check();await total(v20Geoms.length);
  await panel.getByRole("status").filter({hasText:"1199 досиета · "+v20Geoms.length+" видими обекта"}).waitFor();
  assert.equal(await results.locator("option").count(),100);assert.ok(registryReads>0);
  await search.fill("DOS-0");assert.equal(await results.locator("option").count(),1);await results.selectOption("MOSV-1");await title.waitFor();
  assert.ok(await panel.locator("a[href='https://example.com/official-document']").count()>0);assert.ok(await p.evaluate(()=>lastFit.length>0));
  const only=p.locator("#veRegistryOnlySelected");await only.check();await shown(f=>f.length===3&&f.every(x=>x.properties.project_id==="MOSV-1"));await only.uncheck();await total(v20Geoms.length);
  const box=name=>panel.getByRole("checkbox",{name});
  for(const [name,kinds] of [[/convex hull/,["hull"]],[/Имоти по документи/,["parcel","associated_parcel"]],[/Позиции на ВГ/,["position","centroid","reference"]]]){
   await box(name).uncheck();await total(v20Geoms.length-v20Count(kinds));await box(name).check();await total(v20Geoms.length);
  }
  await box(/До 2020/).uncheck();await shown(f=>f.length>0&&f.every(x=>x.properties.period==="new"));await box(/До 2020/).check();
  await box(/От 2021/).uncheck();await shown(f=>f.length>0&&f.every(x=>x.properties.period==="historical"));await box(/От 2021/).check();
  // Only historical records with an ongoing status: projects 1-10, never the new ones with the same status.
  await p.locator("#veRegistryHistoricalOngoing").check();await shown(f=>new Set(f.map(x=>x.properties.project_id)).size===10&&f.every(x=>x.properties.period==="historical"));await p.locator("#veRegistryHistoricalOngoing").uncheck();await total(v20Geoms.length);
  await p.evaluate(()=>document.documentElement.lang="en");await panel.getByText("Wind projects from registers · V20",{exact:true}).waitFor();await panel.getByText("Investor",{exact:true}).waitFor();assert.equal(await search.inputValue(),"DOS-0");assert.equal(await results.inputValue(),"MOSV-1");
  await p.evaluate(()=>document.documentElement.lang="bg");await panel.getByText("Вятърни проекти от регистрите · V20",{exact:true}).waitFor();assert.equal(await results.inputValue(),"MOSV-1");
  // Overlapping hits: the documented position wins, the other project stays selectable.
  await p.evaluate(()=>window.registryHit=[{project_id:"MOSV-1",kind:"centroid"},{project_id:"MOSV-2",kind:"position"}]);const rbox=await p.locator("#canvas").boundingBox();await p.mouse.click(rbox.x+25,rbox.y+25);await p.evaluate(()=>window.registryHit=null);
  const popup=p.locator(".mock-history-popup").filter({hasText:"Припокриващи се проекти"});await popup.locator("strong").getByText("Synthetic project 2",{exact:true}).waitFor();
  await popup.getByText("Загубило правно действие (публикувана справка на РИОСВ)",{exact:true}).waitFor();
  await popup.locator("select").selectOption("MOSV-1");await popup.getByText("Центроид на имот – не позиция на ВГ.",{exact:true}).waitFor();assert.ok(await popup.locator("a[href='https://example.com/official-document']").count()>0);
  await search.fill("DOS-99");await results.selectOption("MOSV-100");await only.check();await shown(f=>f.length===1&&f[0].properties.kind==="reference");await only.uncheck();
  await toggle.uncheck();assert.equal(await p.evaluate(()=>!!fakeMap.getSource("ve-private-register-v20")),false);await toggle.check();await total(v20Geoms.length);
  assert.equal(await guest.evaluate(()=>!!fakeMap.getSource("ve-private-register-v20")),false);
  console.log("PASS: owner-only V20 register, tampered shard refusal, 100 project records, period/type/ongoing filters, search, source links, overlapping popup, language switch and no public exposure.");
  await p2.getByRole("button",{name:"Заключи редактирането",exact:true}).click();await assertLocked(p2);
  await p.getByRole("button",{name:"Заключи редактирането",exact:true}).click();await assertLocked(p);
  assert.equal(await guest.evaluate(()=>!!fakeMap.getSource("ve-wind-parcels")),true);
  synchronize();await refreshGuest(0);assert.equal(await guest.locator("#veWindBoxSelect,#vePrivateParcelLogin").count(),0);
  console.log("PASS: private writes and independent public mirror; public snapshot updates after synchronization without credentials; no public editor UI; owner authentication, logout removes editor geometry, zoom requirement, exact geometry, independent layer, 3 statuses, BG→EN→BG, second browser refresh and deletion; no credential storage.");
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);server.close();process.exitCode=1;});
