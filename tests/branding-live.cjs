/* Check the exact published brand, assets and responsive menu. */
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),{chromium}=require("playwright-core");
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
 try{
  const ctx=await browser.newContext({viewport:{width:320,height:780},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  const base="https://via-eolica.github.io/";
  const page=await ctx.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto(base+"?branding-check="+Date.now(),{waitUntil:"domcontentloaded",timeout:90000});
  await page.waitForFunction(()=>document.querySelector("#veBrand img")?.complete&&document.querySelector("#veThematicLayersHeading"),{},{timeout:120000});
  await page.locator("#menubtn").click();
  await page.waitForFunction(()=>!document.getElementById("panel").hidden&&document.querySelector("#veBrand img")?.naturalWidth>0);
  const dom=await page.evaluate(()=>{
    const b=document.getElementById("veBrand"),panel=document.getElementById("panel"),label=b.querySelector("small"),close=document.getElementById("panelclose");
    return {title:b.querySelector("strong").textContent,tag:label.textContent,logo:b.querySelector("img").getAttribute("src"),logoLoaded:b.querySelector("img").naturalWidth,
      panelWidth:panel.clientWidth,scrollWidth:panel.scrollWidth,brandRight:label.getBoundingClientRect().right,closeLeft:close.getBoundingClientRect().left,
      manifest:document.querySelector('link[rel="manifest"]').getAttribute("href"),apple:document.querySelector('link[rel="apple-touch-icon"]').getAttribute("href"),favicon:document.querySelector('link[rel="icon"]').getAttribute("href"),og:document.querySelector('meta[property="og:image"]').content};
  });
  assert.equal(dom.title,"VIA EOLICA");assert.equal(dom.tag,"GIS AND WIND ENERGY");assert.equal(dom.logoLoaded,256);assert.ok(dom.scrollWidth<=dom.panelWidth+2&&dom.brandRight<=dom.closeLeft+1,JSON.stringify(dom));assert.match(dom.apple,/via-eolica-brand-180\.png$/);assert.match(dom.favicon,/via-eolica-brand-favicon-32\.png$/);
  const m=await (await ctx.request.get(new URL(dom.manifest,base).href)).json();assert.equal(m.id,"./");assert.equal(m.start_url,"./");assert.equal(m.scope,"./");assert.equal(m.short_name,"Via Eolica");assert.equal(m.icons.length,3);assert.ok(m.icons.some(i=>i.purpose==="maskable"));
  for(const entry of [...m.icons,{src:dom.apple,sizes:"180x180"},{src:dom.favicon,sizes:"32x32"}]){
    const response=await ctx.request.get(new URL(entry.src,base).href);assert.ok(response.ok());const bytes=await response.body();assert.equal(bytes.subarray(1,4).toString(),"PNG");assert.equal(bytes.readUInt32BE(16)+"x"+bytes.readUInt32BE(20),entry.sizes);
  }
  const master=await ctx.request.get(dom.og);assert.ok(master.ok());assert.deepEqual(await master.body(),fs.readFileSync(path.resolve(__dirname,"../assets/via-eolica-logo.webp")));
  await page.goto(base+"about.html",{waitUntil:"domcontentloaded"});await page.waitForFunction(()=>document.querySelector("header h1 img")?.naturalWidth>0);
  assert.match(await page.locator("header h1 img").getAttribute("alt"),/GIS AND WIND ENERGY/);
  console.log("PASS published artwork, browser and Apple icons, PWA manifest and all icon dimensions, responsive menu, about page, and byte-identical master",JSON.stringify(dom));
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
