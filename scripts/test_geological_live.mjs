import { chromium } from "playwright-core";
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"/usr/bin/google-chrome",headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try {
 const page=await browser.newPage({viewport:{width:1420,height:900}});
 page.on("pageerror",e=>console.log("PAGE:",e.message));
 page.on("console",m=>{if(/geolog|match|branch labels|GeoJSON/i.test(m.text()))console.log("CONSOLE:",m.text().slice(0,800));});
 await page.goto("https://via-eolica.github.io/?geology-test="+Date.now(),{waitUntil:"domcontentloaded",timeout:90000});
 await page.waitForFunction(()=>document.querySelector("#veGeologicalPanel")&&window.veGeologicalStatsSources?.().length===9,undefined,{timeout:90000});
 const esoColors=await page.evaluate(()=>{
  const root=document.documentElement,previous=root.getAttribute("data-theme"),box=document.createElement("div");
  box.className="maplibregl-popup-content";
  box.innerHTML='<div class="ve-eso-popup"><h3>ЕСО</h3><small>Capacity</small><div><strong>Напрежение</strong> 110 kV</div><details open><summary>Параметри</summary><div>Стойност</div></details><p class="ve-eso-note">Бележка</p><a href="#">Източник</a></div><div class="ve-eso-hover"><strong>ВЕЛ</strong></div>';
  document.body.append(box);
  const elements=[...box.querySelectorAll(".ve-eso-popup,.ve-eso-popup *,.ve-eso-hover,.ve-eso-hover *")];
  const colors=()=>elements.map(e=>getComputedStyle(e).color);
  try{root.dataset.theme="light";const light=colors();root.dataset.theme="dark";const dark=colors();return {light,dark};}
  finally{box.remove();if(previous===null)root.removeAttribute("data-theme");else root.setAttribute("data-theme",previous);}
 });
 if(!esoColors.dark.every(c=>c==="rgb(255, 255, 255)")||esoColors.light[0]!=="rgb(23, 33, 43)"||esoColors.light[2]!=="rgb(82, 92, 105)")throw Error("ESO popup theme mismatch "+JSON.stringify(esoColors));
 console.log("PASS ESO popup and hover text white in dark theme, light colors preserved");
 const state=await page.evaluate(()=>({placed:document.getElementById("soilPanel").nextElementSibling?.id==="veGeologicalPanel",count:document.querySelectorAll("#veGeologicalPanel input[type=checkbox]").length}));
 if(!state.placed||state.count!==10)throw Error("Wrong layer controls: "+JSON.stringify(state));
 const configs=await page.evaluate(async ()=>(await (await fetch("data/geological/manifest.json")).json()).layers.map(c=>({id:c.id,bounds:c.bounds,count:c.spatialCount})));
 for(let i=0;i<configs.length;i++){
  const c=configs[i],layer="ve-geology-"+c.id;
  const data=await page.evaluate(async (index)=>{
   const src=window.veGeologicalStatsSources()[index],geo=await src.fetchData();
   const coords=geo.features[0].geometry.coordinates;
   let p=coords;while(Array.isArray(p[0]))p=p[0];return {count:geo.features.length,point:p};
  },i);
  if(data.count!==c.count)throw Error("GeoJSON count mismatch "+c.id);
  await page.evaluate(({index,point})=>{
   const m=typeof map!=="undefined"?map:window.map;
   m.jumpTo({center:point,zoom:9,pitch:0,bearing:0});
   const cb=document.querySelectorAll("#veGeologicalPanel input[type=checkbox]")[index];cb.checked=true;cb.dispatchEvent(new Event("change"));
  },{index:i,point:data.point});
  try{await page.waitForFunction(id=>{const m=typeof map!=="undefined"?map:window.map;return !!m.getLayer(id)&&m.queryRenderedFeatures({layers:[id]}).length>0;},layer,{timeout:45000});}catch(e){console.error("RENDER FAIL",c.id,await page.evaluate(id=>{const m=typeof map!=="undefined"?map:window.map;return {layer:!!m.getLayer(id),source:!!m.getSource(id),center:m.getCenter(),zoom:m.getZoom(),status:[...document.querySelectorAll("#veGeologicalPanel [role=status]")].map(x=>x.textContent),sourceFeatures:m.getSource(id)?m.querySourceFeatures(id).length:0};},layer));throw e;}
  const source=await page.evaluate(id=>{const m=typeof map!=="undefined"?map:window.map;return {type:m.getStyle().sources[id].type,rendered:m.queryRenderedFeatures({layers:[id]}).length};},layer);
  if(source.type!=="geojson")throw Error("Expected direct GeoJSON source: "+c.id);
  console.log("PASS",c.id,data.count,source);
  await page.evaluate(index=>{const cb=document.querySelectorAll("#veGeologicalPanel input[type=checkbox]")[index];cb.checked=false;cb.dispatchEvent(new Event("change"));},i);
 }
 await page.evaluate(()=>{const m=typeof map!=="undefined"?map:window.map;m.jumpTo({center:[25.3,42.7],zoom:7,pitch:0,bearing:0});const cb=document.querySelectorAll("#veGeologicalPanel input[type=checkbox]")[9];cb.checked=true;cb.dispatchEvent(new Event("change"));});
 try{
  await page.waitForFunction(()=>{const m=typeof map!=="undefined"?map:window.map,s=m.getSource("ve-geology-risk");return !!m.getLayer("ve-geology-risk")&&m.isSourceLoaded("ve-geology-risk")&&!!s?.image&&!!s?.texture&&Object.values(s?.tiles||{}).some(t=>t.state==="loaded");},undefined,{timeout:45000});
 }catch(e){
  console.error("RISK RENDER FAIL",await page.evaluate(()=>{const m=typeof map!=="undefined"?map:window.map,id="ve-geology-risk",s=m.getSource(id);return {layer:!!m.getLayer(id),source:!!s,image:!!s?.image,texture:!!s?.texture,tiles:s?Object.values(s.tiles||{}).map(x=>x.state):[],status:[...document.querySelectorAll("#veGeologicalPanel [role=status]")].map(x=>x.textContent)};}));throw e;
 }
 const raster=await page.evaluate(async()=>{const m=typeof map!=="undefined"?map:window.map,id="ve-geology-risk",s=m.getStyle().sources[id],r=(await (await fetch("data/geological/manifest.json")).json()).raster;
  const image=await createImageBitmap(await (await fetch(s.url)).blob());const canvas=document.createElement("canvas");canvas.width=image.width;canvas.height=image.height;const ctx=canvas.getContext("2d");ctx.drawImage(image,0,0);
  return {type:s.type,clipped:r.clippedToNationalBoundary,filename:r.image,alphaOutside:ctx.getImageData(0,0,1,1).data[3],alphaInside:ctx.getImageData(Math.floor(image.width/2),Math.floor(image.height/2),1,1).data[3],visibility:m.getLayoutProperty(id,"visibility")};
 });
 if(raster.type!=="image"||raster.clipped!==true||raster.filename!=="geological-risk-bg.png"||raster.alphaOutside!==0||raster.alphaInside!==255||raster.visibility!=="visible")throw Error("Wrong clipped risk image: "+JSON.stringify(raster));
 console.log("PASS clipped risk raster and all nine vector layers",raster);
 const labels=await page.evaluate(()=>document.querySelector("#veGeologicalPanel").textContent);
 if(/оригинална QGIS|работна неофициална/i.test(labels))throw Error("Unwanted legend notes remain");
 await page.evaluate(()=>{const panel=document.querySelector("#veGeologicalPanel"),buttons=panel.querySelectorAll(".ve-bulk-actions button");if(buttons.length!==2||buttons[0].textContent!=="Всички"||buttons[1].textContent!=="Нито един")throw Error("Bulk controls missing");buttons[0].click();});
 await page.waitForFunction(()=>{const m=typeof map!=="undefined"?map:window.map,inputs=[...document.querySelectorAll("#veGeologicalPanel input[type=checkbox]")];const ids=[...window.veGeologicalStatsSources().map(x=>x.id),"ve-geology-risk"];return inputs.length===10&&inputs.every(x=>x.checked)&&ids.every(id=>m.getLayer(id)&&m.getLayoutProperty(id,"visibility")==="visible")&&window.veGeologicalStatsSources().every(x=>x.selected);},undefined,{timeout:45000});
 await page.evaluate(()=>document.querySelectorAll("#veGeologicalPanel .ve-bulk-actions button")[1].click());
 await page.waitForFunction(()=>{const m=typeof map!=="undefined"?map:window.map,inputs=[...document.querySelectorAll("#veGeologicalPanel input[type=checkbox]")];const ids=[...window.veGeologicalStatsSources().map(x=>x.id),"ve-geology-risk"];return inputs.length===10&&inputs.every(x=>!x.checked)&&ids.every(id=>m.getLayoutProperty(id,"visibility")==="none")&&window.veGeologicalStatsSources().every(x=>!x.selected);},undefined,{timeout:15000});
 console.log("PASS all/none controls toggle all nine vector layers and the overview raster");
} finally{await browser.close();}
