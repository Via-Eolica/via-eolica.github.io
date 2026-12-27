/* Exercise the full browser panel, actual Worker + PNG decoding, and layer lifecycle with synthetic data. */
'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright-core');
const root=path.resolve(__dirname,'..');
const tile=Buffer.from(fs.readFileSync(path.join(__dirname,'viewshed-tile.png.b64'),'utf8'),'base64');
const feature=(id,lon,properties)=>({type:'Feature',id,geometry:{type:'Point',coordinates:[lon,43.5]},properties});
const datasets={existing:{type:'FeatureCollection',features:[feature('a',28,{farm_code:'kaliakra',farm_name:'Test existing'}),feature('b',28.005,{farm_code:'kaliakra',farm_name:'Test existing'})]},projects:{type:'FeatureCollection',projects:[{id:'p',name:'Test project'}],features:[feature('c',28.01,{project_id:'p'})]}};
const audit=require('../data/wind-osm-audit.json');
for(const [id,row] of Object.entries(audit.records))datasets.existing.features.push({type:'Feature',id,geometry:{type:'Point',coordinates:row[0]},properties:{audit_status:row[1]}});
const html=`<!DOCTYPE html><html lang="bg"><head><meta charset="utf-8"></head><body><div id="veToolsMenu"><div class="prow"></div></div><button id="veToolsButton">Tools</button><script>
var protocols={};window.maplibregl={addProtocol:(name,fn)=>protocols[name]=fn};
var listeners={},sources={dem:{type:'raster-dem',encoding:'terrarium',tileSize:256,maxzoom:13,tiles:['https://dem.example.test/{z}/{x}/{y}.png']}},layers=[{id:'wxnat-line',type:'line'}];
var map={getStyle:()=>({sources,layers}),getSource:id=>sources[id],getLayer:id=>layers.find(l=>l.id===id),addSource:(id,s)=>{sources[id]=s},addLayer:(l,before)=>{const i=layers.findIndex(x=>x.id===before);if(i<0)layers.push(l);else layers.splice(i,0,l)},removeLayer:id=>{layers=layers.filter(l=>l.id!==id)},removeSource:id=>{delete sources[id]},fitBounds:()=>{},setPaintProperty:(id,k,v)=>{map.getLayer(id).paint[k]=v},on:(name,fn)=>{listeners[name]=fn}};
</script><script src="viewshed-core.js" defer></script><script src="viewshed.js" defer></script></body></html>`;
(async()=>{
 const server=http.createServer((req,res)=>{const p=new URL(req.url,'http://localhost').pathname;
   if(p==='/'){res.setHeader('content-type','text/html; charset=utf-8');res.end(html);return;}
   if(p.startsWith('/data/wind-')){res.setHeader('content-type','application/json');res.end(JSON.stringify(p.includes('existing')?datasets.existing:datasets.projects));return;}
   if(['/viewshed-core.js','/viewshed-worker.js','/viewshed.js'].includes(p)){res.setHeader('content-type','application/javascript; charset=utf-8');res.end(fs.readFileSync(path.join(root,p)));return;}
   res.writeHead(404);res.end();
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
   browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
   const context=await browser.newContext({viewport:{width:390,height:844},acceptDownloads:true});
   await context.route('https://dem.example.test/**',route=>route.fulfill({status:200,contentType:'image/png',headers:{'Access-Control-Allow-Origin':'*'},body:tile}));
   const page=await context.newPage();const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error('Page error:',e.message);});page.on('console',m=>{if(m.type()==='error'||m.type()==='warning')console.log(m.type()+': '+m.text());});
   await page.goto('http://127.0.0.1:'+server.address().port);
   await page.locator('#veViewshedMenuButton').click();
   assert.match(await page.locator('#veViewshedPanel').innerText(),/Теоретична видимост/);
   assert.doesNotMatch(await page.locator('#veViewshedPanel').innerText(),/Не е окончателна оценка по ОВОС/);
   await page.locator('#veViewshedPark option[value="existing:kaliakra"]').waitFor({state:'attached'});
   await page.locator('#veViewshedPark').selectOption('existing:vetrokom');
   const vetrokom=page.locator('.ve-vs-park').filter({hasText:'Ветроком'});
   assert.match(await vetrokom.innerText(),/29 ВГ/);
   assert.match(await vetrokom.innerText(),/FL 2500-90.*HH ~85 м.*RD 90 м.*След подмяна - непотвърдени параметри/);
   await vetrokom.getByRole('checkbox').check();
   assert.equal(await vetrokom.getByLabel('HH - главина (м)',{exact:true}).inputValue(),'85');
   assert.equal(await vetrokom.getByLabel('RD - ротор (м)',{exact:true}).inputValue(),'90');
   await vetrokom.getByRole('button',{name:/Премахни Ветроком/}).click();
   await page.locator('#veViewshedPark').selectOption('existing:kaliakra');await page.locator('#veViewshedPark').selectOption('project:p');
   console.log('Selection UI:',await page.locator('#veViewshedPanel').innerText());
   assert.match(await page.locator('#veViewshedPanel').innerText(),/Vestas V172-7.2 MW/);
   const projectCard=page.locator('.ve-vs-park').filter({hasText:'Test project'});
   await projectCard.getByRole('checkbox').check();
   await page.getByLabel('HH - главина (м)',{exact:true}).fill('');
   await page.locator('#veViewshedRun').click();
   console.log('Validation status:',await page.locator('#veViewshedStatus').innerText());
   assert.match(await page.locator('#veViewshedStatus').innerText(),/HH\/RD.*Test project/);
   await page.getByLabel('HH - главина (м)',{exact:true}).fill('100');await page.getByLabel('RD - ротор (м)',{exact:true}).fill('90');
   await page.getByLabel('Радиус (км)',{exact:true}).selectOption('5');
   assert.equal(await page.locator('#veViewshedCanopy').isChecked(),true);
   await page.locator('#veViewshedCanopy').uncheck();
   await page.locator('#veViewshedRun').click();
   try{await page.getByText('Анализът е готов.',{exact:true}).waitFor({timeout:60000});}catch(e){console.error('Analysis status:',await page.locator('#veViewshedStatus').innerText());throw e;}
   assert.equal(await page.evaluate(()=>map.getSource('ve-viewshed-source').type),'raster');
   assert.equal(await page.evaluate(()=>map.getSource('ve-viewshed-source').tiles[0].startsWith('veviewshed://')),true);
   const tileBytes=await page.evaluate(async()=>{const r=window.veViewshedZonalResult(),g=r.extent,s=map.getSource('ve-viewshed-source'),z=s.maxzoom,n=2**z,unit=VeViewshedCore.WORLD/n,x=Math.floor((g.minX+g.maxX)/2/unit),y=Math.floor((g.minY+g.maxY)/2/unit);const url=s.tiles[0].replace('{z}',z).replace('{x}',x).replace('{y}',y);const t=await protocols.veviewshed({url},new AbortController());return Array.from(new Uint8Array(t.data).slice(0,8));});
   assert.deepEqual(tileBytes,[137,80,78,71,13,10,26,10]);
   await page.locator('#veViewshedOpacity').evaluate(e=>{e.value=0;e.dispatchEvent(new Event('input'))});assert.equal(await page.evaluate(()=>map.getLayer('ve-viewshed-raster').paint['raster-opacity']),0);
   await page.locator('#veViewshedOpacity').evaluate(e=>{e.value=100;e.dispatchEvent(new Event('input'))});assert.equal(await page.evaluate(()=>map.getLayer('ve-viewshed-raster').paint['raster-opacity']),1);
   assert.equal(await page.evaluate(()=>layers.map(l=>l.id).join(',')),'ve-viewshed-raster,wxnat-line');
   const legend=page.locator('.ve-vs-legend');
   assert.deepEqual(await legend.locator('.ve-vs-legend-row').allTextContents(),['3 ВГ','2 ВГ','1 ВГ','0 ВГ - без видимост','Несигурно']);
   assert.equal(await legend.locator('.ve-vs-zero .ve-vs-swatch').evaluate(e=>getComputedStyle(e).backgroundColor),'rgba(0, 0, 0, 0)');
   assert.equal(await legend.locator('.ve-vs-legend-row').nth(0).locator('.ve-vs-swatch').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(215, 25, 28)');
   assert.equal(await legend.locator('.ve-vs-legend-row').nth(2).locator('.ve-vs-swatch').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(43, 131, 186)');
   const legendRows=await legend.locator('.ve-vs-legend-row').evaluateAll(rows=>rows.map(r=>r.getBoundingClientRect().top));
   assert.ok(legendRows.every((y,i)=>!i||y>legendRows[i-1]),'legend is in a single vertical column');
   await page.getByLabel('Показване на',{exact:true}).selectOption('parks');
   await page.getByText('2 парка',{exact:true}).waitFor();
   assert.deepEqual(await legend.locator('.ve-vs-legend-row').allTextContents(),['2 парка','1 парк','0 парка - без видимост','Несигурно']);
   await page.evaluate(()=>{layers=layers.filter(l=>l.id!=='ve-viewshed-raster');delete sources['ve-viewshed-source'];listeners['style.load']()});
   assert.equal(await page.evaluate(()=>!!map.getLayer('ve-viewshed-raster')),true);
   await page.evaluate(()=>{document.documentElement.lang='en'});await page.locator('#veViewshedPanel').getByText('Visibility analysis',{exact:true}).waitFor();
   assert.match(await page.locator('#veViewshedPanel').innerText(),/Theoretical visibility/);
   assert.doesNotMatch(await page.locator('#veViewshedPanel').innerText(),/not a final EIA/);
   const downloadPromise=page.waitForEvent('download');await page.getByRole('button',{name:'Export CSV'}).click();const file=await downloadPromise;assert.match(file.suggestedFilename(),/Via-Eolica-visibility-tip-5km\.csv/);
   await page.getByRole('button',{name:'Clear',exact:true}).click();assert.equal(await page.evaluate(()=>!!map.getLayer('ve-viewshed-raster')),false);
   assert.deepEqual(errors,[]);console.log('PASS: mobile panel, multi-park selection, HH/RD validation, actual worker DEM tile decoding, cumulative raster, legend modes, ordering/restoration, locale, CSV, clearing');
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(err=>{console.error(err);process.exitCode=1;});
