import { chromium } from 'playwright-core';

const browser=await chromium.launch({
  headless:true,executablePath:process.env.CHROME_PATH||'/usr/bin/google-chrome',
  args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu'],
});
const page=await browser.newPage({viewport:{width:1420,height:940},acceptDownloads:true});
page.on('pageerror',e=>console.log('PAGE ERROR:',e.message.slice(0,200)));
try{
  await page.goto('https://via-eolica.github.io/',{waitUntil:'domcontentloaded',timeout:90000});
  await page.waitForSelector('#veYurukovCadastrePanel',{state:'attached',timeout:45000});
  const state=await page.evaluate(async()=>{
    const r=await fetch('data/cadastre/yurukov-manifest.json',{cache:'no-store'});
    if(!r.ok)throw Error('Missing cadastre manifest: '+r.status);
    const manifest=await r.json();
    return {
      enabled:!document.querySelector('#veYurukovCadastreEnabled').disabled,
      formPresent:!!document.querySelector('#veYurukovCadnum')&&
        !!document.querySelector('#veYurukovCadastrePanel button'),
      text:document.querySelector('#veYurukovStatus')?.textContent,
      manifest
    };
  });
  if(!state.formPresent)throw Error('Missing cadastral identifier search controls');
  console.log('PASS: Cadastral panel, search controls, activation manifest present');
  if(!state.manifest.ready){
    if(state.enabled)throw Error('Incomplete national dataset should not be activated');
    console.log('SAFE PENDING: National archive not yet published; switch disabled:',state.text);
  }else{
    await page.waitForFunction(
      ()=>!document.querySelector('#veYurukovCadastreEnabled')?.disabled,
      undefined,{timeout:45000});
    const result=await page.evaluate(async activation=>{
      const r=await fetch(activation.index_url);
      if(!r.ok)throw Error('Spatial index unavailable');
      const index=await r.json();
      if(index.parcel_locality_files!==5123||index.parcel_features!==activation.parcel_features)
        throw Error('Index mismatch');
      const sample=[...index.files].sort((a,b)=>a.bytes-b.bytes)
        .find(x=>x.count>0&&x.count<2500);
      if(!sample)throw Error('No eligible sample parcel source');
      const resp=await fetch(new URL(sample.name,activation.index_url));
      if(!resp.ok)throw Error('Shard unavailable: '+resp.status);
      const data=await resp.arrayBuffer();
      if(data.byteLength!==sample.bytes)throw Error('Shard truncated');
      const digest=await crypto.subtle.digest('SHA-256',data);
      const hex=[...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');
      if(hex!==sample.sha256)throw Error('SHA256 mismatch');
      const geojsonl=await new Response(new Blob([data]).stream().pipeThrough(
        new DecompressionStream('gzip'))).text();
      const lines=geojsonl.trimEnd().split('\n');
      if(lines.length!==sample.count)throw Error('Unexpected feature count');
      const parcel=JSON.parse(lines[0]);
      const number=String(parcel.properties?.cadnum||'');
      if(!/^\d{5}\./.test(number))throw Error('Invalid cadastral identifier: '+number);
      return {number,files:index.shard_count,parcels:index.parcel_features,
        sample:sample.name};
    },state.manifest);
    await page.locator('#veYurukovCadnum').fill(result.number);
    await page.locator('#veYurukovCadastrePanel button').click();
    await page.waitForFunction(
      ()=>/Намерен имот|Неуспешно търсене|не е намерен/.test(
        document.querySelector('#veYurukovStatus')?.textContent||''),
      undefined,{timeout:60000});
    const message=await page.locator('#veYurukovStatus').textContent();
    if(!message.includes('Намерен имот'))throw Error('Cadnum lookup failed: '+message);
    console.log('PASS: Live Yurukov parcel SHA256 and cadnum search:',JSON.stringify(result));
  }
}finally{await page.close();await browser.close();}
