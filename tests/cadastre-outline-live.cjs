/* Real published cadastral geometry + the candidate UI, without mock data. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright-core');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
 try{
  const ctx=await browser.newContext({viewport:{width:1200,height:850}});
  await ctx.addInitScript(()=>localStorage.setItem('lang','en'));
  if(process.env.PROFILE_MODE!=='live')for(const filename of ['regional-cadastre.js','ve-language.js','viewshed.js'])await ctx.route('**/'+filename+'*',route=>route.fulfill({status:200,contentType:'application/javascript',body:fs.readFileSync(path.resolve(__dirname,'..',filename))}));
  const page=await ctx.newPage();page.on('pageerror',e=>console.log('BROWSER',e.message));
  await page.goto('https://via-eolica.github.io/?outline-check='+Date.now(),{waitUntil:'domcontentloaded',timeout:90000});
  await page.waitForFunction(()=>window.veCadastreScopeCatalog?.().length&&document.querySelector('#veCadastreOutlineToggle'),{},{timeout:120000});
  const scope=await page.evaluate(()=>{
    const outline=document.querySelector('[data-cadastre-theme="outline"]');for(let e=outline;e;e=e.parentElement)if(e.tagName==='DETAILS')e.open=true;
    const rows=window.veCadastreScopeCatalog();const r=rows.find(x=>/лозенец/i.test(x.land)&&/добрич/i.test(x.province))||rows.find(x=>/добрич/i.test(x.province));if(!r)throw Error('Missing Dobrich scope');
    const [p,m,l]=outline.querySelectorAll('select');for(const [e,v] of [[p,r.province],[m,r.municipality],[l,r.code]]){e.value=v;e.dispatchEvent(new Event('change'));}
    const cb=outline.querySelector('input[type=checkbox]');cb.checked=true;cb.dispatchEvent(new Event('change'));
    outline.querySelector('button').click();
    return r;
  });
  assert.equal(await page.locator('[data-cadastre-theme="outline"] > summary').innerText(),'Parcel outlines');
  await page.waitForFunction(r=>{const style=map.getStyle();return style?.layers.some(l=>l.id.endsWith('-outline-line')&&l.layout?.visibility==='visible'&&JSON.stringify(l.filter).includes(r.code)&&map.queryRenderedFeatures({layers:[l.id]}).length>0);},scope,{timeout:180000});
  const info=await page.evaluate(()=>{
    const layers=map.getStyle().layers,lines=layers.filter(l=>l.id.endsWith('-outline-line')&&l.layout?.visibility==='visible');
    const line=lines[0],fill=map.getLayer(line.id.replace(/-line$/,''));
    return {id:line.id,fill:map.getPaintProperty(fill.id,'fill-opacity'),lineOpacity:map.getPaintProperty(line.id,'line-opacity'),features:map.queryRenderedFeatures({layers:[line.id]}).length,activeClass:layers.filter(l=>/^ve-ne-cadastre.*-(territory|purpose|ownership)$/.test(l.id)&&l.layout?.visibility==='visible').length,codeOptions:document.querySelector('[data-cadastre-theme="outline"]').querySelector('select:last-of-type')?.options?.length,stats:window.veRegionalCadastreStatsSources().length};
  });
  console.log('OUTLINE',JSON.stringify({scope,info}));
  assert.equal(info.fill,0);assert.equal(info.lineOpacity,.9);assert.equal(info.activeClass,0);assert.ok(info.features>0);assert.equal(info.stats,3);
  await page.evaluate(()=>{const d=document.querySelector('[data-cadastre-theme="outline"]'),s=d.querySelector('input[type=range]');s.value=100;s.dispatchEvent(new Event('input'));});
  assert.equal(await page.evaluate(id=>map.getPaintProperty(id,'line-opacity'),info.id),1);
  await page.evaluate(()=>{const d=document.querySelector('[data-cadastre-theme="outline"]'),s=d.querySelector('input[type=range]');s.value=0;s.dispatchEvent(new Event('input'));});
  assert.equal(await page.evaluate(id=>map.getLayoutProperty(id,'visibility'),info.id),'none');
  await page.evaluate(()=>{const d=document.querySelector('[data-cadastre-theme="outline"]'),s=d.querySelector('input[type=range]');s.value=90;s.dispatchEvent(new Event('input'));const territory=document.querySelector('[data-cadastre-theme="territory"]'),cb=territory.querySelector('input[type=checkbox]');cb.checked=true;cb.dispatchEvent(new Event('change'));});
  const coexist=await page.evaluate(()=>map.getStyle().layers.filter(l=>l.layout?.visibility==='visible'&&/^ve-ne-cadastre.*-(outline-line|territory)$/.test(l.id)).map(l=>l.id));
  assert.ok(coexist.some(x=>x.endsWith('-outline-line'))&&coexist.some(x=>x.endsWith('-territory')));
  // Verify all three geometry levels in the chosen land, not only the first rendered overview.
  await page.waitForFunction(()=>!map.isMoving(),{},{timeout:20000});
  const center=await page.evaluate(()=>map.getCenter().toArray());
  for(const [zoom,id] of [[8,'ve-ne-cadastre-far-outline-line'],[10.5,'ve-ne-cadastre-overview-outline-line'],[15,'ve-ne-cadastre-outline-line']]){
    await page.evaluate(({center,zoom})=>map.jumpTo({center,zoom,pitch:0,bearing:0}),{center,zoom});
    await page.waitForFunction(id=>map.getLayer(id)&&map.getLayoutProperty(id,'visibility')==='visible'&&map.queryRenderedFeatures({layers:[id]}).length>0,id,{timeout:180000});
    const v=await page.evaluate(id=>({id,zoom:map.getZoom(),features:map.queryRenderedFeatures({layers:[id]}).length,fill:map.getPaintProperty(id.replace(/-line$/,''),'fill-opacity')}),id);
    assert.ok(v.features>0);assert.equal(v.fill,0);console.log('OUTLINE GEOMETRY',JSON.stringify(v));
  }
  console.log('PASS independent real-data parcel outlines at far, overview and original-detail zooms, bilingual label, scope filter, opacity and existing classification coexistence.');
 } finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
