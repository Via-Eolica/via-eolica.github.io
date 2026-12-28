const {chromium}=require("playwright-core"),fs=require("node:fs"),assert=require("node:assert/strict");
const live=process.env.LIVE==="1",overview=process.env.OVERVIEW_PATH;
const files=["physical-blocks-overlay.js","physical-blocks-statistics.js","physical-detail-core.js","thematic-layer-order.js","gis-layer-loading.js","ve-language.js","data/physical-original-manifest.json"];
const oldRequests=[];
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
 try{
  const page=await browser.newPage({viewport:{width:1000,height:700}});
  page.on("pageerror",e=>console.log("BROWSER",e.message));
  page.on("crash",()=>console.log("BROWSER CRASH"));
  page.on("framenavigated",f=>{if(f===page.mainFrame())console.log("NAVIGATION",f.url());});
  page.on("console",m=>{if(m.type()==="error")console.log("CONSOLE",m.text().slice(0,350));});
  page.on("request",r=>{if(new URL(r.url()).pathname==="/data/physical_blocks_2025.pmtiles")oldRequests.push(r.url());});
  if(!live){
   const fileSize=fs.statSync(overview).size,fd=fs.openSync(overview,"r");
   await page.route("https://via-eolica.github.io/**",async route=>{
    const name=new URL(route.request().url()).pathname.slice(1);
    if(files.includes(name)){await route.fulfill({status:200,contentType:name.endsWith(".json")?"application/json":"application/javascript",body:fs.readFileSync(name,"utf8")});return;}
    if(name==="data/physical_blocks_2025_overview.pmtiles"){
     const range=route.request().headers().range;
     if(!range||!/^bytes=\d+-\d+$/.test(range))throw Error("Expected bounded PMTiles range request: "+range);
     const [a,b]=range.slice(6).split("-").map(Number),end=Math.min(b,fileSize-1);
     if(a>end){await route.fulfill({status:416,headers:{"Content-Range":"bytes */"+fileSize}});return;}
     const data=Buffer.alloc(end-a+1);assert.equal(fs.readSync(fd,data,0,data.length,a),data.length);
     await route.fulfill({status:206,headers:{"Content-Range":`bytes ${a}-${end}/${fileSize}`,"Content-Length":String(data.length),"Accept-Ranges":"bytes","Content-Type":"application/octet-stream"},body:data});return;
    }
    if(!name){const response=await route.fetch();let html=await response.text();if(!html.includes("physical-detail-core.js"))html=html.replace("</head>",'<script src="physical-detail-core.js?v=2" defer></script></head>');await route.fulfill({response,body:html});return;}
    await route.continue();
   });
  }
  await page.goto("https://via-eolica.github.io/?physical-hybrid-test="+Date.now(),{waitUntil:"domcontentloaded",timeout:120000});
  await page.waitForFunction(()=>window.VePhysicalDetail&&window.vePhysicalDetailState&&window.vePhysicalOriginalIndex&&typeof map!=="undefined"&&document.getElementById("vePhysicalEnabled"),{},{timeout:120000});
  await page.evaluate(()=>{map.jumpTo({center:[28.25,43.42],zoom:10,pitch:0,bearing:0});const d=document.getElementById("vePhysicalPanel").querySelector("details");if(d)d.open=true;document.getElementById("vePhysicalEnabled").checked=true;document.getElementById("vePhysicalEnabled").dispatchEvent(new Event("change"));});
  await page.waitForFunction(()=>map.getLayer("ve-physical-2025-fill")&&map.isSourceLoaded("ve-physical-2025")&&window.vePhysicalDetailState().mode==="overview"&&map.queryRenderedFeatures([[420,270],[580,430]],{layers:["ve-physical-2025-fill"]}).length>0,{},{timeout:120000});
  console.log("PASS overview zoom 10",await page.evaluate(()=>map.queryRenderedFeatures([[420,270],[580,430]],{layers:["ve-physical-2025-fill"]}).length));
  // Click a real overview polygon: the sole EKATTE row must be the PHBIDENT prefix.
  const click=await page.evaluate(()=>{const r=map.getCanvas().getBoundingClientRect();for(let x=420;x<=580;x+=12)for(let y=270;y<=430;y+=12){const f=map.queryRenderedFeatures([x,y],{layers:["ve-physical-2025-fill"]})[0];if(f?.properties?.PHBIDENT&&String(f.properties.PHBIDENT).slice(0,5)!=="87374")return {x:r.left+x,y:r.top+y,code:String(f.properties.PHBIDENT).slice(0,5)};}return null;});
  assert.ok(click,"A real overview block with different EKATTE exists");await page.mouse.click(click.x,click.y);
  await page.waitForFunction(code=>[...document.querySelectorAll(".maplibregl-popup-content")].some(el=>{const rows=[...el.querySelectorAll("div")].filter(r=>r.childElementCount===0);return rows.filter(r=>r.textContent.startsWith("EKATTE:")).length===1&&rows.some(r=>r.textContent==="EKATTE: "+code)&&!el.textContent.includes("ЕКАТТЕ (PHBIDENT)")&&!el.textContent.includes("EKATTE: 87374");}),click.code,{timeout:20000});
  await page.evaluate(()=>document.querySelectorAll(".maplibregl-popup-close-button").forEach(b=>b.click()));console.log("PASS real overview popup has a single corrected EKATTE",click.code);
  await page.evaluate(()=>map.jumpTo({center:[28.25,43.42],zoom:12.5,pitch:0,bearing:0}));
  await page.waitForFunction(()=>window.vePhysicalDetailState().mode==="detail"&&window.vePhysicalDetailState().count>0&&map.isSourceLoaded("ve-physical-2025-detail")&&map.queryRenderedFeatures([[420,270],[580,430]],{layers:["ve-physical-2025-detail-fill"]}).length>0,{},{timeout:120000});
  let state=await page.evaluate(()=>({state:window.vePhysicalDetailState(),overview:map.getLayoutProperty("ve-physical-2025-fill","visibility"),detail:map.getLayoutProperty("ve-physical-2025-detail-fill","visibility"),sample:map.queryRenderedFeatures([[420,270],[580,430]],{layers:["ve-physical-2025-detail-fill"]})[0].properties}));
  console.log("PASS original detail",JSON.stringify(state));assert.equal(state.overview,"none");assert.equal(state.detail,"visible");assert.ok(/^\d{5}-\d+$/.test(state.sample.PHBIDENT));assert.equal(String(state.sample.EKATTE),String(state.sample.PHBIDENT).slice(0,5));
  await page.evaluate(()=>{const b=[...document.querySelectorAll("#vePhysicalPanel button")].find(x=>x.textContent==="Нито един"||x.textContent==="None");if(!b)throw Error("Missing class-clear button: "+document.getElementById("vePhysicalPanel").innerText);b.click();});
  assert.ok(JSON.stringify(await page.evaluate(()=>map.getFilter("ve-physical-2025-detail-fill"))).includes("__VE_NO_USAGES_SELECTED__"));
  await page.evaluate(()=>[...document.querySelectorAll("#vePhysicalPanel button")].find(x=>x.textContent==="Всички"||x.textContent==="All").click());
  await page.waitForFunction(()=>window.vePhysicalDetailState().mode==="detail"&&map.getLayoutProperty("ve-physical-2025-detail-fill","visibility")==="visible",{},{timeout:120000});
  await page.evaluate(()=>{const i=document.querySelector("#vePhysicalPanel input[type=range]");i.value=43;i.dispatchEvent(new Event("input"));});
  assert.equal(await page.evaluate(()=>map.getPaintProperty("ve-physical-2025-detail-fill","fill-opacity")),0.43);
  assert.equal(await page.evaluate(()=>map.getPaintProperty("ve-physical-2025-fill","fill-opacity")),0.43);
  // Compare exact original records and polygon statistics against the previous production source.
  if(!(await page.evaluate(()=>!!window.turf)))await page.addScriptTag({url:"https://via-eolica.github.io/vendor/turf.min.js"});
  const comparison=await page.evaluate(async()=>{
    const bounds=[28.24,43.40,28.27,43.42],t=window.turf;
    const overlap=(a,b)=>a[0]<=b[2]&&b[0]<=a[2]&&a[1]<=b[3]&&b[1]<=a[3];
    const oldBase="https://raw.githubusercontent.com/Via-Eolica/via-eolica.github.io/18e1a37f3cfcbe4f2b7c3d41b03ee262dcfc30c9/";
    const old=await(await fetch(oldBase+"manifest.json")).json(),next=await window.vePhysicalOriginalIndex();
    const previous=new Map(),current=new Map();
    const accept=(line,dest)=>{const f=JSON.parse(line);if(overlap(t.bbox(f),bounds))dest.set(f.properties.PHBIDENT,line);};
    for(const file of old.files.filter(f=>overlap(f.bbox,bounds))){
      const response=await fetch(oldBase+file.name);if(!response.ok)throw Error("Old source HTTP "+response.status);
      const z=await response.arrayBuffer();const txt=await new Response(new Blob([z]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
      for(const line of txt.trimEnd().split("\n"))accept(line,previous);
    }
    for(const file of next.files.filter(f=>overlap(f.bbox,bounds)))for(const line of await window.vePhysicalOriginalRead(file))accept(line,current);
    const same=previous.size===current.size&&[...previous].every(([id,line])=>current.get(id)===line);
    const polygon=t.bboxPolygon(bounds),expected=new Map(),actual=new Map();
    for(const [id,line] of previous){const cut=t.intersect(polygon,JSON.parse(line));if(cut){const a=t.area(cut);if(a>0)expected.set(id,a);}}
    const source=window.vePhysicalStatsSource({includeHidden:true,allClasses:true});
    await source.processPolygon(polygon,t,x=>{if(x.props.EKATTE!==String(x.props.PHBIDENT).slice(0,5))throw Error("Uncorrected EKATTE in polygon analysis");actual.set(x.props.PHBIDENT,x.area);},()=>{});
    const operational=await source.fetchData({bbox:bounds,t});
    for(const f of operational.features){const original=JSON.parse(previous.get(f.properties.PHBIDENT));if(f.properties.EKATTE!==String(f.properties.PHBIDENT).slice(0,5)||JSON.stringify(f.geometry)!==JSON.stringify(original.geometry)||JSON.stringify(f.properties)!==JSON.stringify({...original.properties,EKATTE:String(original.properties.PHBIDENT).slice(0,5)}))throw Error("EKATTE correction changed other attributes or geometry");}
    if(operational.features.length!==previous.size)throw Error("Corrected operational feature count mismatch");
    let maxDelta=0;for(const [id,a] of expected){if(!actual.has(id))throw Error("Missing polygon intersection "+id);maxDelta=Math.max(maxDelta,Math.abs(a-actual.get(id)));}
    return {previous:previous.size,current:current.size,same,expected:expected.size,actual:actual.size,maxDelta,corrected:operational.features.length};
  });
  console.log("PASS original source and polygon audit",JSON.stringify(comparison));assert.equal(comparison.same,true);assert.ok(comparison.previous>0&&comparison.expected>0);assert.equal(comparison.expected,comparison.actual);assert.ok(comparison.maxDelta<0.00001);
  await page.evaluate(()=>map.jumpTo({center:[28.25,43.42],zoom:11,pitch:0,bearing:0}));
  await page.waitForFunction(()=>window.vePhysicalDetailState().mode==="overview"&&map.getLayoutProperty("ve-physical-2025-detail-fill","visibility")==="none"&&map.getLayoutProperty("ve-physical-2025-fill","visibility")==="visible",{},{timeout:60000});
  // Verify the visible, cascading administrative controls against the same checked index.
  await page.waitForFunction(()=>window.vePhysicalMapScopeState?.().ready,{},{timeout:120000});
  if(!await page.locator("#panel").isVisible())await page.locator("#menubtn").click();
  const landTab=page.locator("#veThemeAccordion-land");await landTab.waitFor();if(await landTab.getAttribute("aria-expanded")==="false")await landTab.click();
  await page.locator("#vePhysicalScope").waitFor({state:"visible",timeout:15000});
  assert.ok(await page.locator("#vePhysicalScope").isVisible(),"Administrative controls must be visible in Land use");
  const province=page.locator("#vePhysicalProvince"),municipality=page.locator("#vePhysicalMunicipality"),land=page.locator("#vePhysicalLand");
  assert.equal(await province.locator("option").count(),29);
  assert.ok(await municipality.isDisabled()&&await land.isDisabled());
  const sample=await page.evaluate(async()=>{
    const index=await window.vePhysicalOriginalIndex(),f=index.files.find(x=>x.ekatte==="72693");
    if(!f)throw Error("Expected verified land 72693");
    const municipalityCount=new Set(index.files.filter(r=>r.province===f.province).map(r=>r.municipality)).size;
    const landCount=new Set(index.files.filter(r=>r.municipality===f.municipality).map(r=>r.ekatte)).size;
    return {province:f.province,municipality:f.municipality,land:f.ekatte,bbox:f.bbox,municipalityCount,landCount};
  });
  async function checkScope(level){
    const s=await page.evaluate(()=>window.vePhysicalMapScopeState());
    const expected=await page.evaluate(async s=>{const i=await window.vePhysicalOriginalIndex();return i.files.filter(f=>(!s.province||f.province===s.province)&&(!s.municipality||f.municipality===s.municipality)&&(!s.land||f.ekatte===s.land)).reduce((n,f)=>n+f.count,0);},s);
    assert.equal(s.count,expected);assert.ok(s.codes.length>0&&s.codes.includes(sample.land));
    assert.ok(JSON.stringify(await page.evaluate(()=>map.getFilter("ve-physical-2025-fill"))).includes("PHBIDENT"));
    await page.waitForFunction(codes=>{const f=map.queryRenderedFeatures([[420,270],[580,430]],{layers:["ve-physical-2025-fill"]});return f.length>0&&f.every(x=>codes.includes(String(x.properties.PHBIDENT).slice(0,5)));},s.codes,{timeout:60000});
    console.log("PASS scope",level,"blocks",s.count,"lands",s.codes.length);
  }
  await page.evaluate(b=>map.jumpTo({center:[(b[0]+b[2])/2,(b[1]+b[3])/2],zoom:10,pitch:0,bearing:0}),sample.bbox);
  await province.selectOption(sample.province);assert.equal(await municipality.locator("option").count(),sample.municipalityCount+1);assert.ok(await land.isDisabled());await checkScope("province");
  await municipality.selectOption(sample.municipality);assert.equal(await land.locator("option").count(),sample.landCount+1);await checkScope("municipality");
  await land.selectOption(sample.land);await checkScope("land");
  await page.locator("#vePhysicalFitScope").click();
  await page.waitForFunction(()=>!map.isMoving(),{},{timeout:30000});
  const selected=await page.evaluate(()=>window.vePhysicalMapScopeState());assert.deepEqual(selected.codes,[sample.land]);
  const fit=await page.evaluate(()=>{const b=map.getBounds();return [b.getWest(),b.getSouth(),b.getEast(),b.getNorth()];});
  assert.ok(fit[0]<=selected.bbox[0]+.001&&fit[1]<=selected.bbox[1]+.001&&fit[2]>=selected.bbox[2]-.001&&fit[3]>=selected.bbox[3]-.001,"Fit to selected land");
  if(await page.evaluate(()=>map.getZoom())<12)await page.evaluate(b=>map.jumpTo({center:[(b[0]+b[2])/2,(b[1]+b[3])/2],zoom:13,pitch:0,bearing:0}),selected.bbox);
  await page.waitForFunction(code=>window.vePhysicalDetailState().mode==="detail"&&window.vePhysicalDetailState().count>0&&map.isSourceLoaded("ve-physical-2025-detail")&&map.queryRenderedFeatures({layers:["ve-physical-2025-detail-fill"]}).length>0&&map.queryRenderedFeatures({layers:["ve-physical-2025-detail-fill"]}).every(f=>String(f.properties.PHBIDENT).startsWith(code+"-")),sample.land,{timeout:120000});
  const limited=await page.evaluate(async()=>{const s=window.vePhysicalMapScopeState(),d=window.vePhysicalDetailState(),i=await window.vePhysicalOriginalIndex();return {loaded:d.files,expected:window.VePhysicalDetail.select(i,d.loadedBox,s).files.length,count:d.count};});
  assert.equal(limited.loaded,limited.expected);assert.ok(limited.count<=selected.count);
  const snapshot=await page.evaluate(()=>window.veShareSnapshot().controls.filter(([k])=>/^vePhysicalPanel\/i:vePhysical(Province|Municipality|Land)$/.test(k)));
  assert.deepEqual(Object.fromEntries(snapshot),{"vePhysicalPanel/i:vePhysicalProvince":sample.province,"vePhysicalPanel/i:vePhysicalMunicipality":sample.municipality,"vePhysicalPanel/i:vePhysicalLand":sample.land});
  await page.evaluate(()=>{if(!document.documentElement.lang.startsWith("en"))document.getElementById("langbtn").click();});
  await page.waitForFunction(()=>document.documentElement.lang.startsWith("en")&&document.querySelector("#vePhysicalProvince option").textContent==="All 28 provinces",{},{timeout:10000});
  assert.ok(!/[А-Яа-я]/.test(await land.locator("option:checked").textContent()));assert.equal(await land.inputValue(),sample.land);
  await page.evaluate(()=>{if(document.documentElement.lang.startsWith("en"))document.getElementById("langbtn").click();});
  await page.waitForFunction(()=>document.documentElement.lang.startsWith("bg")&&document.querySelector("#vePhysicalProvince option").textContent==="Всички 28 области",{},{timeout:10000});
  if(!await page.locator("#panel").isVisible())await page.locator("#menubtn").click();
  if(await landTab.getAttribute("aria-expanded")==="false")await landTab.click();
  await page.locator("#vePhysicalScope").waitFor({state:"visible",timeout:15000});
  await province.selectOption("");assert.ok(await municipality.isDisabled()&&await land.isDisabled());assert.equal(await municipality.inputValue(),"");assert.equal(await land.inputValue(),"");
  assert.equal(await page.evaluate(()=>window.vePhysicalMapScopeState().count),1511442);
  assert.ok(!JSON.stringify(await page.evaluate(()=>map.getFilter("ve-physical-2025-fill"))).includes("PHBIDENT"));
  console.log("PASS visible cascading province/municipality/land, real overview and original scoped features, fit, shared view, bilingual labels, national reset",JSON.stringify(limited));
  assert.equal(oldRequests.length,0);
  console.log("PASS zoom transitions, class filters, opacity, original byte equality, polygon-area equality, no old full archive requests");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
