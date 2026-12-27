/* Integration test with a mock media transport: no external audio or WebGL needed. */
const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
const path=require('node:path');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
 try{
 const page=await browser.newPage();
 await page.route('https://nature.test/**',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="bg"><body><div id="rightui"><div><button id="to2d">2D</button><button id="to3d">3D</button><div id="veSceneOverride"><button id="day">Ден</button><button id="night">Нощ</button></div></div></div></body></html>'}));
 await page.goto('https://nature.test/');
 await page.evaluate(()=>{
  window.wxMode='3d';window.testNight=false;
  window.map={on(){},once(){}};
  window.veSolarScene={state:()=>({night:window.testNight})};
  window.log=[];window.rejectAudio=false;
  const proto=HTMLMediaElement.prototype;
  Object.defineProperty(proto,'paused',{get(){return !this.__testPlaying;}});
  proto.play=function(){if(window.rejectAudio)return Promise.reject(Error('NotAllowedError'));this.__testPlaying=true;window.log.push('play');return Promise.resolve();};
  proto.pause=function(){this.__testPlaying=false;window.log.push('pause');};
  proto.load=function(){window.log.push('load');};
  for(const name of ['day','night'])document.getElementById(name).onclick=()=>{window.testNight=name==='night';window.dispatchEvent(new CustomEvent('veSceneModeChanged'));};
  for(const name of ['2d','3d'])document.getElementById('to'+name).onclick=()=>{window.wxMode=name;document.getElementById('to'+name).classList.toggle('on');};
 });
 await page.addScriptTag({path:path.resolve(__dirname,'../scene-nature-audio.js')});
 const control=page.locator('#veNatureAudio'),btn=page.locator('#veNatureAudioButton');
 const state=()=>control.evaluate(n=>({mode:n.dataset.mode,playing:n.dataset.playing}));
 const source=()=>page.locator('#veNatureAudioMedia source').first().getAttribute('src');
 assert.deepEqual(await state(),{mode:'day',playing:'false'});
 assert.equal(await page.evaluate(()=>window.log.includes('play')),false,'no autoplay before a gesture');
 await page.click('#day');assert.deepEqual(await state(),{mode:'day',playing:'true'});assert.match(await source(),/alauda-arvensis-field\.mp3$/);
 await page.click('#night');assert.deepEqual(await state(),{mode:'night',playing:'true'});assert.match(await source(),/gryllus-campestris-field\.mp3$/);
 assert.match(await btn.getAttribute('aria-label'),/Тиха нощ с полски щурци/);
 await page.evaluate(()=>document.documentElement.lang='en');await page.waitForFunction(()=>document.querySelector('#veNatureAudioButton').getAttribute('aria-label').includes('Quiet night with common field crickets'));
 assert.deepEqual(await state(),{mode:'night',playing:'true'});
 await page.evaluate(()=>document.documentElement.lang='bg');await page.waitForFunction(()=>document.querySelector('#veNatureAudioButton').getAttribute('aria-label').includes('Тиха нощ с полски щурци'));
 await page.click('#to2d');assert.deepEqual(await state(),{mode:'off',playing:'false'});assert.equal(await control.isVisible(),false);
 await page.click('#to3d');assert.deepEqual(await state(),{mode:'night',playing:'true'});
 await btn.click();assert.equal((await state()).playing,'false');assert.equal(await page.evaluate(()=>localStorage.getItem('veNatureAudioMuted')),'1');
 await page.click('#day');assert.deepEqual(await state(),{mode:'day',playing:'false'});
 await btn.click();assert.equal((await state()).playing,'true');assert.match(await source(),/alauda-arvensis-field\.mp3$/);
 await page.click('#to2d');await page.evaluate(()=>window.rejectAudio=true);await page.click('#to3d');assert.equal((await state()).playing,'false');
 await page.evaluate(()=>window.rejectAudio=false);await btn.click();assert.equal((await state()).playing,'true');
 assert.equal(await page.locator('#veNatureAudioMedia').evaluate(a=>a.loop),true);
 console.log('Nature audio: species, day/night, 2D/3D, mute, autoplay rejection and BG–EN–BG passed.');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1);});
