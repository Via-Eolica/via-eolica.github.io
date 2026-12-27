const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'..'),script=name=>path.join(root,name);
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:1024,height:768}});
  await page.route('https://share.test/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="bg"><body><div id="rightui"><button id="langbtn">EN</button><div class="seg"><button id="to2d">2D</button><button id="to3d">3D</button></div><div id="veAreaWrap"></div></div><div id="panel"><div class="psec"><b data-i18n="secTools">Инструменти</b><button id="sharebtn">Сподели</button></div><div class="psec"><b data-i18n="secTheme">Тема</b><div id="thmseg"></div></div></div><div id="vePhysicalPanel"><input type="checkbox" id="vePhysicalEnabled"><input type="checkbox" data-usagebul="Нива" checked><input type="range" min="0" max="100" value="82"></div></body></html>'}));
  const init=async(record,cam)=>{await page.goto('https://share.test/');await page.evaluate(({record,cam})=>{
    window.ST={shared:record?{ve:record}:null};window.wxMode='3d';window.wxLoaded=true;
    window.map={getCenter:()=>({lng:cam[0],lat:cam[1]}),getZoom:()=>cam[2],getPitch:()=>cam[3],getBearing:()=>cam[4],loaded:()=>true,on(){},once(){},triggerRepaint(){},jumpTo(v){window.restoredCamera=v;}};
    window.wxRulerGet=()=>[];
    window.layerChanges=[];for(const e of document.querySelectorAll('#vePhysicalPanel input'))e.addEventListener('change',()=>layerChanges.push(e.id||e.dataset.usagebul||e.value));
  },{record,cam});};
  const cam=[28.43244444,43.42424444,15.123456,72.45,-132.341];await init(null,cam);
  await page.evaluate(()=>{const p=document.querySelector('#vePhysicalPanel');p.querySelector('#vePhysicalEnabled').checked=true;p.querySelector('[data-usagebul]').checked=false;p.querySelector('[type=range]').value='37';const a=document.createElement('div');a.id='veWindProjectsPanel';a.innerHTML='<input type="checkbox" data-project="farm-a" checked>';document.body.append(a);window.veShareCadastreGet=()=>({labels:false,themes:[{id:'purpose',on:true,p:'Добрич',m:'Каварна',l:'12345',opacity:51,included:['1']}]});window.veShareViewshedGet=()=>({selection:[{id:'farm'}],radius:'10'});});
  await page.addScriptTag({path:script('solar-scene.js')});await page.locator('[data-scene=night]').click();await page.addScriptTag({path:script('scene-nature-audio.js')});await page.addScriptTag({path:script('top-right-tools.js')});await page.addScriptTag({path:script('polygon-statistics.js')});await page.addScriptTag({path:script('shared-view.js')});
  assert.equal(await page.locator('#veTopActions > #veNatureAudio').count(),1);assert.equal(await page.locator('#veTopActions > #langbtn').count(),1);assert.equal(await page.locator('#veNatureAudioCredits').count(),0);
  assert.equal(await page.locator('#veToolsMenu #vePolygonStatsButton').count(),1);assert.equal(await page.locator('#veMeasureStatsStack #vePolygonStatsButton').count(),0);
  await page.evaluate(()=>document.documentElement.lang='en');await page.waitForFunction(()=>document.querySelector('#veToolsButton').textContent==='Tools ▾'&&document.querySelector('#veNatureAudioButton').getAttribute('aria-label').includes('Quiet night'));
  await page.evaluate(()=>document.documentElement.lang='bg');await page.waitForFunction(()=>document.querySelector('#veToolsButton').textContent==='Инструменти ▾'&&document.querySelector('#veNatureAudioButton').getAttribute('aria-label').includes('Тиха нощ'));
  const record=await page.evaluate(()=>window.veShareSnapshot());assert.deepEqual(record.camera,cam);assert.equal(record.scene,'night');
  await init(record,[25,42,7,0,0]);await page.evaluate(()=>{window.veShareCadastreSet=v=>window.restoredCadastre=v;window.veShareViewshedSet=v=>window.restoredViewshed=v;setTimeout(()=>{const a=document.createElement('div');a.id='veWindProjectsPanel';a.innerHTML='<input type="checkbox" data-project="farm-a">';document.body.append(a);},150);});
  await page.addScriptTag({path:script('solar-scene.js')});await page.addScriptTag({path:script('shared-view.js')});await page.waitForFunction(()=>document.querySelector('[data-project="farm-a"]')?.checked&&window.restoredCadastre&&document.querySelector('#vePhysicalEnabled').checked);
  assert.deepEqual(await page.evaluate(()=>window.restoredCamera),{center:cam.slice(0,2),zoom:cam[2],pitch:cam[3],bearing:cam[4]});assert.equal(await page.locator('[data-usagebul]').isChecked(),false);assert.equal(await page.locator('#vePhysicalPanel [type=range]').inputValue(),'37');assert.deepEqual(await page.evaluate(()=>window.restoredCadastre),record.region);assert.deepEqual(await page.evaluate(()=>window.restoredViewshed),record.viewshed);assert.equal(await page.evaluate(()=>window.veSolarScene.getMode()),'night');
  console.log('Passed: DOM layout, BG/EN/BG, snapshot round trip, late-mounted controls, cadastral scope, viewshed handoff and precise 3D camera.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
