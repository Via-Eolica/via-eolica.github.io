/* Test the actual published viewer UI with a mock SDK, not a Google key.
   Real Google rendering requires the user's own demo key and remains unverified. */
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const http=require('node:http');
const {chromium}=require('playwright-core');
const source=require('../google-3d-camera.js');
const root=path.resolve(process.argv[2]||'_site');
const mockedKey='TEST_ONLY_NOT_A_REAL_API_KEY_123456';
const mockMap={getCenter:()=>({lat:43.410741,lng:28.3994503}),getZoom:()=>16,getPitch:()=>78,getBearing:()=>-20,getContainer:()=>({clientHeight:780}),transform:{cameraToCenterDistance:1100},getTerrain:()=>true,queryTerrainElevation:()=>72};
const handoff=source.fromMap(mockMap);
assert.equal(handoff.heading,340);assert.equal(handoff.tilt,78);assert.equal(handoff.alt,72);assert.ok(handoff.range>100&&handoff.range<5000);
assert.equal(source.fromSearch('').lat,42.75);
assert.equal(source.fromSearch('').lng,25.3);
assert.equal(source.fromSearch('?range=abc&lat=NaN&tilt=500&heading=-20').tilt,85);
assert.equal(source.fromSearch('?range=abc&lat=NaN&tilt=500&heading=-20').heading,340);
assert.equal(source.options(source.fromSearch('')).center.altitude,undefined);
assert.equal(source.options(handoff).mode,'SATELLITE');
const target=source.toURL(handoff,'https://via-eolica.github.io/','en');
assert.equal(target.pathname,'/google-3d.html');assert.equal(target.searchParams.get('lang'),'en');assert.equal(target.searchParams.get('alt'),'72.00');assert.equal(target.searchParams.has('key'),false);
const server=http.createServer((req,res)=>{
  const pathname=new URL(req.url,'http://127.0.0.1').pathname;
  const file=path.resolve(root,'.'+pathname);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
  const mime={'.html':'text/html;charset=utf-8','.js':'application/javascript','.css':'text/css'};
  res.setHeader('content-type',mime[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res);
});
const fakeSdk=`class FakeMap extends HTMLElement {constructor(options){super();Object.assign(this,options);window.testMapOptions=options;}connectedCallback(){setTimeout(()=>{const e=new Event('gmp-steadychange');e.isSteady=true;this.dispatchEvent(e);},10);}flyCameraTo(options){window.testFlight=options;Object.assign(this,options.endCamera);} } customElements.define('gmp-map-3d',FakeMap); window.google={maps:{importLibrary:async name=>({Map3DElement:FakeMap,AltitudeMode:{RELATIVE_TO_GROUND:'RELATIVE_TO_GROUND'}})}}; window.veGoogle3dReady();`;
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
  try{
    browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
    const url=`http://127.0.0.1:${server.address().port}/google-3d.html`;
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    let requests=0;
    await page.route('https://maps.googleapis.com/maps/api/js?**',route=>{
      requests++;const params=new URL(route.request().url()).searchParams;
      assert.equal(params.get('key'),mockedKey);assert.equal(params.get('libraries'),'maps3d');
      return route.fulfill({contentType:'application/javascript',body:fakeSdk});
    });
    await page.goto(url+target.search);await page.locator('#keyForm').waitFor();
    assert.equal(requests,0,'no API request before key submission');
    await page.locator('#apiKey').fill('bad');await page.locator('#start').click();
    assert.equal(requests,0);assert.match(await page.locator('#status').textContent(),/valid Google API key/);
    await page.locator('#apiKey').fill(mockedKey);await page.locator('#start').click();
    await page.locator('gmp-map-3d').waitFor();assert.equal(requests,1);
    await page.waitForFunction(()=>document.getElementById('status').hidden);
    const mapOptions=await page.evaluate(()=>window.testMapOptions);
    assert.equal(mapOptions.center.lat,43.410741);assert.equal(mapOptions.center.lng,28.3994503);
    assert.equal(mapOptions.mode,'SATELLITE');assert.equal(mapOptions.tilt,78);assert.equal(mapOptions.heading,340);assert.equal(mapOptions.center.altitude,72);
    assert.equal(await page.locator('#apiKey').inputValue(),'');assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);
    assert.equal(new URL(page.url()).searchParams.has('key'),false);
    assert.equal(await page.locator('#reference').count(),0,'no location-specific button');
    await page.locator('#overhead').click();assert.equal(await page.locator('gmp-map-3d').evaluate(el=>el.tilt),0);
    await page.locator('#flight').click();const flight=await page.evaluate(()=>window.testFlight);
    assert.equal(flight.endCamera.tilt,82);assert.equal(flight.endCamera.center.lat,43.410741);assert.equal(flight.endCamera.center.lng,28.3994503);assert.equal(flight.endCamera.altitudeMode,'RELATIVE_TO_GROUND');
    assert.deepEqual(errors,[]);
    await page.close();
    const rejected=await browser.newPage();
    await rejected.route('https://maps.googleapis.com/maps/api/js?**',route=>route.fulfill({contentType:'application/javascript',body:'window.gm_authFailure();'}));
    await rejected.goto(url);await rejected.locator('#apiKey').fill(mockedKey);await rejected.locator('#start').click();
    await rejected.locator('#retry').waitFor();assert.match(await rejected.locator('#status').textContent(),/Google отказа достъп/);
    assert.equal(await rejected.locator('gmp-map-3d').count(),0);
    console.log('PASS Google 3D prototype: camera handoff, explicit personal key, satellite initialization via mock SDK, flight controls, no stored key, authentication failure. Live Google service not tested.');
  }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
})().catch(err=>{console.error(err);process.exit(1);});
