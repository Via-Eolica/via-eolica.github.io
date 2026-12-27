const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const {chromium}=require("playwright-core");
const root=process.cwd();
const expected={
 energy:["veWindExistingPanel","veWindInactivePanel","veWindProjectsPanel","gwaPanel","veFlhPanel","mosvPanel"],
 network:["veGridPanel","veEsoPanel"],
 cadastre:["cadPanel","veRegionalCadastrePanel"],
 land:["vePhysicalPanel"],
 nature:["veNaturaPanel","veProtectedPanel","veChmPanel"],
 water:["veJicaPanel"],
 geology:["soilPanel","veGeologicalPanel"]
};
const names={veWindExistingPanel:"Изградени ВГ",veWindInactivePanel:"Неизградени ВГ",veWindProjectsPanel:"Проектни ВГ",gwaPanel:"Вятърен потенциал",veFlhPanel:"Часове",mosvPanel:"Приоритетни зони",veGridPanel:"ЕП И ЕР МРЕЖА",veEsoPanel:"ЕСО",cadPanel:"Кадастър",veRegionalCadastrePanel:"КАДАСТЪР · СИ РАЙОН",vePhysicalPanel:"ФИЗИЧЕСКИ БЛОКОВЕ",veNaturaPanel:"НАТУРА 2000",veProtectedPanel:"ЗАЩИТЕНИ ТЕРИТОРИИ",veChmPanel:"ВИСОЧИНА НА РАСТИТЕЛНОСТТА",veJicaPanel:"ВОДИ",soilPanel:"ПОЧВЕНА КАРТА",veGeologicalPanel:"ГЕОЛОЖКИ ОПАСНОСТИ"};
const section=(id)=>'<section id="'+id+'" class="psec"><details open><summary>'+names[id]+'</summary><label><input id="check-'+id+'" type="checkbox"> Показвай</label><label>Непрозрачност <input type="range" min="0" max="100" value="60"></label><select><option>Всички</option><option>Варна</option></select><p style="height:25px">Легенда</p></details></section>';
const html='<!doctype html><html lang="bg"><meta name="viewport" content="width=device-width, initial-scale=1"><style>:root{--accent:#2563eb;--glass-strong:#fff;--glass-bg:#fff;--border:#aaa;--fg:#222;--hover:#e7eefb;--muted:#555}body{margin:0}#panel{width:min(300px,calc(100vw - 20px));max-height:calc(100vh - 70px);overflow:auto;border:1px solid #aaa;border-radius:14px;padding:10px 12px;box-sizing:border-box}.phead{display:flex;justify-content:flex-end}.psec{padding:6px 0}.psec+.psec{border-top:1px solid var(--border)}.pfoot{padding:8px}.ve-native-source,[data-i18n="secZones"]{display:none!important}</style><link rel="stylesheet" href="/unified-layer-legend.css"><link rel="stylesheet" href="/thematic-menu-tabs.css"><div id="panel"><div class="phead"><button id="panelclose">×</button></div><div class="psec ve-native-source"><div data-i18n="secNat">Природа</div><input id="native-source" type="checkbox"></div>'+Object.values(expected).flat().filter(id=>id!=="veRegionalCadastrePanel").map(section).join("")+'<footer class="pfoot">Източници</footer></div><script>window.map={getStyle:()=>({layers:[]}),on(){},getLayer(){return false}};</script><script src="/thematic-layer-order.js"></script><script src="/thematic-menu-tabs.js"></script></html>';
const files={"thematic-menu-tabs.js":"application/javascript","thematic-layer-order.js":"application/javascript","thematic-menu-tabs.css":"text/css","unified-layer-legend.css":"text/css"};
const server=http.createServer((req,res)=>{
 if(req.url==="/"){res.writeHead(200,{"content-type":"text/html; charset=utf-8"});res.end(html);return;}
 const name=req.url.slice(1);
 if(!files[name]){res.writeHead(404);res.end();return;}
 res.writeHead(200,{"content-type":files[name]});res.end(fs.readFileSync(path.join(root,name)));
});
(async()=>{
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,headless:true,args:["--no-sandbox","--disable-dev-shm-usage"]});
 try {
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 await page.goto("http://127.0.0.1:"+server.address().port);
 await page.waitForSelector("#veThemeAccordion-energy");
 const panel=page.locator("#panel");
 const heading=panel.locator("#veThematicLayersHeading");assert.equal(await heading.innerText(),"Тематични слоеве");assert.equal(await heading.evaluate(h=>h.nextElementSibling.id),"veThemeAccordion-all");
 const tab=id=>panel.locator('#veThemeAccordion-'+id);
 assert.equal(await panel.locator('[data-ve-tab-group]:visible').count(),0,"start collapsed");
 assert.equal(await panel.locator('.ve-theme-toggle:visible').count(),8);
 assert.equal(await panel.locator("#vePhysicalPanel").isVisible(),false,"high-specificity legacy CSS must not show collapsed layers");
 await page.evaluate(html=>{document.getElementById("panel").insertAdjacentHTML("beforeend",html);},section("veRegionalCadastrePanel"));
 await page.waitForSelector('#veRegionalCadastrePanel[data-ve-tab-group="cadastre"]',{state:"attached"});
 const verifyOrder=async()=>{
  const actual=await panel.evaluate(p=>Array.from(p.children).filter(e=>e.matches(".ve-theme-toggle,[data-ve-tab-group]")).map(e=>e.id));
  const order=["veThemeAccordion-all",...Object.entries(expected).flatMap(([k,ids])=>["veThemeAccordion-"+k,...ids])];
  assert.deepEqual(actual,order);
 };
 await verifyOrder();
 for(const [key,ids] of Object.entries(expected)){
   await tab(key).click();
   assert.equal(await tab(key).getAttribute("aria-expanded"),"true");
   assert.deepEqual((await panel.locator('[data-ve-tab-group]:visible').evaluateAll(els=>els.map(el=>el.id))),ids,key);
   // Every layer is physically below the corresponding full-width header.
   const last=panel.locator("#"+ids[ids.length-1]);
   assert.ok((await last.boundingBox()).y>(await tab(key).boundingBox()).y);
   await tab(key).click();assert.equal(await tab(key).getAttribute("aria-expanded"),"false");
   assert.equal(await panel.locator('[data-ve-tab-group]:visible').count(),0);
 }
 await tab("cadastre").click();
 const cadastral=panel.locator("#veRegionalCadastrePanel");
 await cadastral.locator("input[type=checkbox]").check();
 await cadastral.locator("input[type=range]").evaluate(e=>{e.value="37";e.dispatchEvent(new Event("input",{bubbles:true}));});
 await cadastral.locator("select").selectOption("Варна");
 await cadastral.locator("details > summary").click();
 await page.evaluate(()=>window.savedControl=document.querySelector("#veRegionalCadastrePanel input[type=checkbox]"));
 await tab("nature").click();assert.equal(await tab("cadastre").getAttribute("aria-expanded"),"true","themes independently expandable");
 await tab("cadastre").click();assert.equal(await cadastral.isVisible(),false);
 await tab("cadastre").click();
 assert.equal(await cadastral.locator("input[type=checkbox]").isChecked(),true);
 assert.equal(await cadastral.locator("input[type=range]").inputValue(),"37");assert.equal(await cadastral.locator("select").inputValue(),"Варна");
 assert.equal(await cadastral.locator("details").evaluate(d=>d.open),false);
 assert.equal(await page.evaluate(()=>window.savedControl===document.querySelector("#veRegionalCadastrePanel input[type=checkbox]")),true);
 await tab("all").click();assert.equal(await tab("all").getAttribute("aria-expanded"),"true");
 assert.equal(await panel.locator("[data-ve-tab-group]:visible").count(),Object.values(expected).flat().length);
 assert.equal(await panel.locator(".ve-native-source").isVisible(),false);
 await tab("all").click();assert.equal(await panel.locator("[data-ve-tab-group]:visible").count(),0);
 await tab("water").click();await page.reload();
 await page.waitForSelector("#veThemeAccordion-water");
 assert.equal(await tab("water").getAttribute("aria-expanded"),"true");
 await page.evaluate(()=>document.documentElement.lang="en");await page.waitForFunction(()=>document.querySelector('#veThemeAccordion-water span').textContent==="Water");assert.equal(await heading.innerText(),"Thematic layers");
 await page.evaluate(()=>document.documentElement.lang="bg");await page.waitForFunction(()=>document.querySelector('#veThemeAccordion-water span').textContent==="Води");assert.equal(await heading.innerText(),"Тематични слоеве");
 await page.evaluate(()=>document.getElementById("panel").insertAdjacentHTML("beforeend",'<section id="future" class="psec">Бъдещ слой</section>'));
 await tab("other").waitFor();await tab("other").click();assert.equal(await panel.locator("#future").isVisible(),true);
 await tab("all").click();await tab("all").click();
 await tab("all").focus();await tab("all").press("ArrowDown");assert.equal(await tab("energy").evaluate(e=>e===document.activeElement),true);
 await tab("energy").press("Space");assert.equal(await tab("energy").getAttribute("aria-expanded"),"true");
 await tab("energy").click();
 await page.setViewportSize({width:320,height:844});
 const dims=await panel.evaluate(p=>({scrollWidth:p.scrollWidth,clientWidth:p.clientWidth,width:p.getBoundingClientRect().width,viewport:innerWidth,edge:p.getBoundingClientRect().left+p.clientLeft,buttons:[...p.querySelectorAll(":scope > .ve-theme-toggle")].map(b=>({left:b.getBoundingClientRect().left,width:b.getBoundingClientRect().width}))}));
 assert.ok(dims.scrollWidth<=dims.clientWidth+1&&dims.width<=dims.viewport,JSON.stringify(dims));
 assert.ok(dims.buttons.every(b=>Math.abs(b.left-dims.edge)<2&&Math.abs(b.width-dims.clientWidth)<2),JSON.stringify(dims));
 await tab("land").click();assert.equal(await panel.locator("#vePhysicalPanel").isVisible(),true);
 console.log("PASS: full-width expandable theme headers, direct controls directly beneath them, collapsed start, independent expansion and collapse, All, retained control state, dynamically added layers, keyboard, Bulgarian/English, 320px mobile edge-to-edge.");
 }finally{await browser.close();server.close();}
})().catch(err=>{console.error(err);server.close();process.exitCode=1;});
