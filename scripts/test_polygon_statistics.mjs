// Real browser smoke test for production Via Eolica (no mocks for GIS calculations).
import { chromium } from 'playwright-core';

const TARGET = process.env.VE_SITE || 'https://via-eolica.github.io/';
const browser = await chromium.launch({
  headless: true,
  executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
});
const page = await browser.newPage({ viewport: { width: 1420, height: 900 } });
const browserErrors = [];
page.on('pageerror', error => browserErrors.push(error.message));
page.on('console', message => {
  if (message.type() === 'error') console.log('BROWSER ERROR:', message.text().slice(0, 300));
});
try {
  console.log('Opening', TARGET);
  await page.goto(TARGET, {waitUntil:'domcontentloaded', timeout:90000});
  await page.waitForFunction(
    () => !!document.querySelector('#vePhysicalEnabled') &&
      typeof window.vePhysicalStatsReady === 'function' &&
      typeof window.vePhysicalStatsSource === 'function' &&
      !!document.querySelector('#vePolygonStatsButton'),
    undefined, {timeout: 90000},
  );
  const placement=await page.evaluate(()=>{
    const trigger=document.querySelector('#vePolygonStatsButton');
    const stack=document.querySelector('#veMeasureStatsStack');
    const measure=document.querySelector('#veAreaWrap');
    const menu=document.querySelector('#veMeasureMenu');
    const css=stack&&getComputedStyle(stack);
    return {
      separate:!!trigger&&!menu?.contains(trigger),
      belowMeasure:!!stack&&stack.children[0]===measure&&stack.children[1]===trigger,
      vertical:css?.flexDirection==='column',
      pill:trigger?.classList.contains('pill'),
      text:trigger?.textContent?.trim()
    };
  });
  if(!placement.separate||!placement.belowMeasure||!placement.vertical||!placement.pill)
    throw Error('Statistics must be a separate pill below measuring tools: '+JSON.stringify(placement));
  console.log('PASS: Independent Statistics pill below measurement tools:',placement);
  console.log('PASS: Layer controls, polygon statistics button and GIS source are present.');
  const result = await page.evaluate(async () => {
    const sourceToggle = document.querySelector('#vePhysicalEnabled');
    sourceToggle.checked = true;
    const inputs = [...document.querySelectorAll('#vePhysicalPanel input[data-usagebul]')];
    for (const input of inputs) input.checked = true;
    const ready = await window.vePhysicalStatsReady();
    if (!ready) throw Error('Original geometry manifest is not ready: ' +
      window.vePhysicalStatsSourceState()?.message);
    const manifestResponse = await fetch('data/physical-original-manifest.json', {cache:'no-store'});
    const manifest = await manifestResponse.json();
    const response = await fetch(manifest.index_url, {cache:'no-store'});
    if (!response.ok) throw Error('Cannot fetch published spatial index: '+response.status);
    const index = await response.json();
    const sum = index.files.reduce((n,f)=>n+f.count,0);
    if(sum!==1511442) throw Error('Index source feature count mismatch '+sum);
    // Find a small representative populated shard. This provides a real
    // original-geometry feature to use as an independent control polygon.
    const options = index.files.filter(f=>f.count>30 && f.count<15000 && f.bytes<6e6)
       .sort((a,b)=>a.bytes-b.bytes);
    const shard = options[Math.floor(options.length/2)] || index.files[0];
    const shardResponse = await fetch(new URL(shard.name, manifest.index_url));
    if(!shardResponse.ok) throw Error('Shard fetch failed '+shardResponse.status);
    const bytes=await shardResponse.arrayBuffer();
    if(bytes.byteLength!==shard.bytes)throw Error('Shard truncated');
    const hash=await crypto.subtle.digest('SHA-256',bytes);
    const hex=[...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join('');
    if(hex!==shard.sha256)throw Error('Shard SHA-256 mismatch');
    const data=await new Response(new Blob([bytes]).stream().pipeThrough(
      new DecompressionStream('gzip'))).text();
    const lines=data.trimEnd().split('\n');
    if(lines.length!==shard.count) throw Error('Shard record count mismatch '+lines.length);
    const feature=lines.map(JSON.parse).find(x=>
      x.geometry?.type==='Polygon' || x.geometry?.type==='MultiPolygon');
    if(!feature)throw Error('No polygon sample in shard');
    if(!window.turf){
      const script=document.createElement('script');
      script.src='vendor/turf.min.js';
      await new Promise((resolve,reject)=>{
        script.onload=resolve;script.onerror=reject;document.head.append(script);
      });
    }
    const t=window.turf;
    const point=t.pointOnFeature(feature);
    const poly=t.buffer(point,0.03,{units:'kilometers',steps:8});
    const expected=t.intersect(poly,feature);
    const expectedArea=expected?t.area(expected):0;
    if(!(expectedArea>0))throw Error('Invalid original geometry sample');
    const source=window.vePhysicalStatsSource();
    if(!source || !source.available)throw Error('Physical source unavailable after ready manifest');
    const counts={intersections:0,area:0,categories:new Set()};
    const diagnostic=await source.processPolygon(poly,t,item=>{
      counts.intersections++;
      counts.area+=item.area;
      counts.categories.add(item.props.USAGEBUL);
    },()=>{});
    if(!counts.intersections || !(counts.area>=expectedArea*0.999)){
      throw Error('GIS intersection mismatch: expected at least '+expectedArea+
       ' m2, got '+counts.area+' m2 for '+counts.intersections+' features');
    }
    return {
      dataFiles:index.files.length,
      originalFeatures:sum,
      verifiedShard:shard.name,
      selectedOriginalUSAGEBUL:feature.properties.USAGEBUL,
      expectedFeatureArea:expectedArea,
      returnedIntersections:counts.intersections,
      returnedTotalArea:counts.area,
      returnedCategories:[...counts.categories],
      polygonCoordinates:poly.geometry.coordinates[0].slice(0,-1),
      diagnostic:diagnostic.warning
    };
  });
  console.log('PASS: Real original feature intersected with Turf via production source');
  const {polygonCoordinates, ...summary}=result;
  console.log(JSON.stringify(summary,null,2));

  // Exercise the real UI controls using the same real control polygon.
  await page.locator('#rulerbtn').click();
  await page.locator('#veAreaChoice').click();
  const areaState=await page.evaluate(coords=>{
    if(typeof window.wxRulerSet!=='function')throw Error('Ruler API unavailable');
    window.wxRulerSet(coords);
    return {on:window.wxRulerOn,areaMode:window.wxAreaMode,
      points:window.wxRulerGet()?.length};
  }, polygonCoordinates);
  if(!areaState.on||!areaState.areaMode||areaState.points<3)
    throw Error('Could not draw test polygon via measurement tool: '+JSON.stringify(areaState));
  // Standalone Statistics button is outside the measurement menu.
  // Choosing Area already closed the menu; do not reopen it.
  await page.locator('#vePolygonStatsButton').click();
  await page.waitForFunction(()=>{
    const dialog=document.querySelector('#veStatsOverlay');
    return dialog&&!dialog.hidden;
  },undefined,{timeout:15000});
  const physicalSelected=await page.evaluate(()=>{
    const box=[...document.querySelectorAll('#veStatsSources input[type="checkbox"]')]
      .find(x=>x.value==='physical');
    return !!box&&box.checked&&!box.disabled;
  });
  if(!physicalSelected)throw Error('Original geometry not selected in statistics modal');
  await page.locator('#veStatsGenerate').click();
  await page.waitForFunction(()=>{
    const text=document.querySelector('#veStatsStatus')?.textContent||'';
    return text.startsWith('Готово:')||text.startsWith('Анализът не успя:');
  },undefined,{timeout:120000});
  const ui=await page.evaluate(()=>({
    status:document.querySelector('#veStatsStatus')?.textContent,
    summaryRows:document.querySelectorAll('#veStatsResults tbody tr').length,
    csvEnabled:!document.querySelector('#veStatsCSV')?.disabled,
    xlsxEnabled:!document.querySelector('#veStatsXLSX')?.disabled
  }));
  if(!ui.status.startsWith('Готово:')||ui.summaryRows<1||!ui.csvEnabled||!ui.xlsxEnabled)
    throw Error('Statistics modal failed: '+JSON.stringify(ui));
  console.log('PASS: Draw polygon -> open statistics -> generate real intersections:',ui);
  const csvDownload=page.waitForEvent('download',{timeout:15000});
  await page.locator('#veStatsCSV').click();
  const csv=await csvDownload;
  if(!csv.suggestedFilename().endsWith('.csv'))
    throw Error('CSV export filename invalid: '+csv.suggestedFilename());
  console.log('PASS: CSV export:',csv.suggestedFilename());

  await page.locator('#veStatsClose').click();
  await page.evaluate(()=>{
    for (const selector of ['#veNatBirdsToggle','#veNatHabitatsToggle','#vePhysicalEnabled',
        '#mosvPanel input[type=checkbox]','#veProtectedPanelToggle','#soilPanel input[type=checkbox]']) {
      const box=document.querySelector(selector);
      if(box?.checked)box.click();
    }
    window.wxRulerSet([]);
  });
  await page.locator('#vePolygonStatsButton').click();
  if(await page.locator('#veStatsBoundary').inputValue()!=='natura')
    throw Error('Expected Natura 2000 boundary when no polygon is drawn');
  if(await page.locator('#veStatsGenerate').isEnabled())
    throw Error('Analysis should wait for a Natura 2000 site selection');
  for(const id of ['mosv','protected','soil','physical']){
    const box=page.locator('#veStatsSources input[value="'+id+'"]');
    if(!await box.isEnabled()||await box.isChecked())
      throw Error('Hidden layer should be available and unchecked: '+id);
  }
  await page.locator('#veStatsSources input[value="mosv"]').check();
  await page.locator('#veStatsSources input[value="protected"]').check();
  await page.locator('#veStatsSources .ve-stats-source-row:has(input[value="protected"]) select').selectOption('n');
  const search=page.locator('#veStatsZoneSearch'),sites=page.locator('#veStatsNaturaZone');
  await search.fill('витоша');
  if(!await sites.locator('option[value="BG0000113"]').count())
    throw Error('Searching by Natura 2000 name did not find Vitosha');
  await search.fill('BG0000113');
  if(await sites.locator('option').count()!==2)
    throw Error('Searching by Natura 2000 code should return the matching site');
  await sites.selectOption('BG0000113');
  const expectedArea=await page.evaluate(async ()=>{
    const data=await fetch(window.wxNatUrl||'natura.json').then(response=>response.json());
    const site=data.features.find(feature=>feature.properties.c==='BG0000113');
    if(site?.geometry.type!=='MultiPolygon')throw Error('Missing Natura 2000 multipart reference site');
    return window.turf.area(site).toLocaleString('bg-BG',{maximumFractionDigits:2});
  });
  await page.locator('#veStatsGenerate').click();
  await page.waitForFunction(()=>/^(Готово:|Анализът не успя:)/.test(
    document.querySelector('#veStatsStatus')?.textContent||''));
  const resultHeading=await page.locator('#veStatsResults > p').first().textContent();
  if(!resultHeading.includes('Витоша (BG0000113)')||!resultHeading.includes(expectedArea))
    throw Error('Wrong geographic boundary for the selected Natura 2000 site: '+resultHeading);
  const zoneRows=await page.locator('#veStatsResults tbody tr').evaluateAll(rows=>rows.map(row=>row.textContent));
  if(!zoneRows.some(row=>row.includes('Приоритетни зони за вятърна енергия')&&row.includes('Зона 18-90MW'))||
     !zoneRows.some(row=>row.includes('Защитени територии')&&row.includes('Бистришко бранище')))
    throw Error('Missing real priority or protected-area intersections for Vitosha: '+JSON.stringify(zoneRows));
  console.log('PASS: Select a real multipart Natura 2000 site and intersect its full boundary with other layers without drawing.');

  if (browserErrors.some(x=>/physical-blocks-statistics|polygon-statistics/.test(x))){
    throw Error('GIS client script error: '+browserErrors.join(' | '));
  }
} finally {
  await page.close();
  await browser.close();
}
