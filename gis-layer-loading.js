/* Real, independent loading progress for the currently requested GIS data.
 * MapLibre 4.7.1 emits sourcedataloading/sourcedata/sourcedataabort with tile
 * coordinates; completed requests are counted, never time-estimated. */
(function(root){
"use strict";
const tileKey=e=>{const t=e.coord||e.tile?.tileID;return t?.key!=null?String(t.key):null;};
const percent=(done,total)=>total>0?Math.max(0,Math.min(99,Math.floor(done/total*100))):0;
if(typeof module==="object"&&module.exports){module.exports={tileKey,percent};return;}
let host=null;
function getHost(){
 if(host?.isConnected)return host;
 host=document.createElement("div");host.id="veGISLoadNotices";host.setAttribute("aria-label","Зареждане на картографски слоеве");
 document.body.append(host);return host;
}
function el(tag,cls){const n=document.createElement(tag);if(cls)n.className=cls;return n;}
function create(spec){
 const {id,map,active,tileSource,labels}=spec;
 const row=el("div","ve-gis-load-row");row.id="veGISLoad-"+id;row.hidden=true;
 const rotor=el("span","ve-gis-rotor");rotor.setAttribute("aria-hidden","true");for(let i=0;i<3;i++)rotor.append(el("i","ve-gis-blade"));
 const body=el("div","ve-gis-load-body"),line=el("div","ve-gis-load-line"),label=el("span","ve-gis-load-title"),number=el("strong","ve-gis-load-percent");
 line.append(label,number);
 const note=el("div","ve-gis-load-note"),bar=el("div","ve-gis-load-track"),fill=el("span","ve-gis-load-fill");
 bar.setAttribute("role","progressbar");bar.setAttribute("aria-valuemin","0");bar.setAttribute("aria-valuemax","100");bar.append(fill);body.append(line,note,bar);
 const retry=el("button","ve-gis-load-retry");retry.type="button";retry.hidden=true;row.append(rotor,body,retry);getHost().append(row);
 row.setAttribute("role","status");row.setAttribute("aria-live","polite");row.dataset.state="idle";
 let state="idle",source=null,tiles=new Map(),partsTotal=0,partsDone=0,partsToken=null,finishing=false,errorMessage="",retryAction=null,hideTimer=null,checkTimer=null,lastPercent=0,lastText="",workDone=0,workTotal=0;
 const english=()=>document.documentElement.lang?.toLowerCase().startsWith("en");
 const tr=(bg,en)=>english()?en:bg;
 function stopTimers(){if(hideTimer!==null){clearTimeout(hideTimer);hideTimer=null;}if(checkTimer!==null){clearTimeout(checkTimer);checkTimer=null;}}
 function sourceLoaded(id){try{return !!id&&!!map.getSource(id)&&map.isSourceLoaded(id);}catch(_){return false;}}
 function counts(){let done=0;for(const value of tiles.values())if(value==="done")done++;return {done,total:tiles.size};}
 function render(){
   const name=labels[english()?1:0],running=state==="tiles"||state==="parts"||state==="work",finished=state==="complete",isError=state==="error";
   row.hidden=!(running||finished||isError);row.dataset.state=state;
   label.textContent=name;retry.textContent=tr("Опитай отново","Retry");retry.hidden=!isError||!retryAction;
   if(isError){note.textContent=(Array.isArray(errorMessage)?errorMessage[english()?1:0]:String(errorMessage||""))||tr("Грешка при зареждане","Loading error");number.textContent="";bar.hidden=true;lastText=note.textContent;return;}
   bar.hidden=false;
   let pct=0,subtitle="";
   if(finished){pct=100;subtitle=tr("Текущият изглед е зареден","Current view loaded");}
   else if(state==="parts"){pct=percent(partsDone,partsTotal);subtitle=finishing?tr("Обработка на геометрията…","Processing geometry…"):(id==="physical"?tr("Проверени физически блокове","Verified physical-block files"):tr("Проверени кадастрални файлове","Verified cadastral files"));}
   else if(state==="work"){pct=percent(workDone,workTotal);subtitle=tr(workDone+" / "+workTotal+" 3D участъка",workDone+" / "+workTotal+" 3D tiles");}
   else if(state==="tiles"){const {done,total}=counts();pct=percent(done,total);subtitle=total?tr(done+" / "+total+" плочки",done+" / "+total+" tiles"):tr("Подготовка на плочките…","Preparing tiles…");}
   number.textContent=pct+"%";bar.setAttribute("aria-label",name);bar.setAttribute("aria-valuenow",String(pct));fill.style.width=pct+"%";note.textContent=subtitle;
   lastPercent=pct;lastText=tr("Зареждане на ","Loading ")+name+" · "+pct+"%";
 }
 function cancel(){stopTimers();state="idle";source=null;tiles.clear();partsTotal=partsDone=workDone=workTotal=0;partsToken=null;finishing=false;errorMessage="";retryAction=null;render();}
 function complete(){
   if(!active()||state==="error"||state==="idle"||state==="complete")return;
   stopTimers();state="complete";render();
   hideTimer=setTimeout(()=>{if(state==="complete"){state="idle";render();}},1400);
 }
 function check(){
   if(!active()){cancel();return;}
   if(state==="tiles"&&sourceLoaded(source))complete();
   else if(state==="parts"&&finishing&&sourceLoaded(source))complete();
 }
 function checkSoon(){
   if(checkTimer!==null)return;
   // Let visibility/style changes reach the source cache before consulting
   // MapLibre's authoritative loaded state (including cache hits).
   checkTimer=setTimeout(()=>{checkTimer=null;check();},160);
 }
 function beginTiles(force=false){
   if(!active()){cancel();return;}
   const next=tileSource();
   if(!next){return;}
   if(state==="tiles"&&source===next&&!force){checkSoon();return;}
   if(state==="error"&&!force&&source===next)return;
   stopTimers();state="tiles";source=next;tiles.clear();finishing=false;partsToken=null;errorMessage="";retryAction=null;render();checkSoon();
 }
 function beginParts(totalBytes,token){
   if(!active()){cancel();return;}
   stopTimers();state="parts";partsTotal=Math.max(0,Number(totalBytes)||0);partsDone=0;partsToken=token;source=null;finishing=false;errorMessage="";retryAction=null;render();
 }
 function advanceParts(token,bytes){
   if(state!=="parts"||partsToken!==token)return;
   partsDone=Math.min(partsTotal,partsDone+(Number(bytes)||0));render();
 }
 function finishParts(token,id){
   if(state!=="parts"||partsToken!==token)return;
   source=id;finishing=true;render();checkSoon();
 }
 function fail(message,retryFn){
   if(!active()){cancel();return;}
   stopTimers();state="error";errorMessage=message||"";retryAction=typeof retryFn==="function"?retryFn:null;render();
 }
 // 3D workers report completed render-ready tiles directly; no timer estimates.
 function reportWork({busy,total,completed,errors=0}){
   if(!active()||!total){cancel();return;}
   workTotal=Math.max(0,Number(total)||0);
   workDone=Math.max(0,Math.min(workTotal,(Number(completed)||0)-(Number(errors)||0)));
   if(busy){if(state!=="work"){stopTimers();state="work";errorMessage="";retryAction=null;}render();return;}
   if(errors||workDone<workTotal){
     fail(["Неуспешно заредени 3D участъци: "+Math.max(errors,workTotal-workDone)+".","3D tiles unavailable: "+Math.max(errors,workTotal-workDone)+"."],spec.retry);
     return;
   }
   if(state!=="work"&&state!=="complete"){stopTimers();state="work";}
   complete();
 }
 retry.addEventListener("click",()=>retryAction?.());
 map.on("sourcedataloading",e=>{
   const k=tileKey(e),next=tileSource();
   if(!active()||!next||e.sourceId!==next||k==null||state==="parts"||state==="error")return;
   if(state!=="tiles"||source!==next)beginTiles(true);
   tiles.set(k,"pending");render();
 });
 map.on("sourcedata",e=>{
   if(!active())return;
   if(state==="tiles"&&e.sourceId===source){
     const key=tileKey(e);
     if(key!=null&&tiles.has(key)&&!e.tile?.aborted&&e.tile?.state!=="errored"){tiles.set(key,"done");render();}
     checkSoon();
   }else if(state==="parts"&&finishing&&e.sourceId===source)checkSoon();
 });
 map.on("sourcedataabort",e=>{
   if(state!=="tiles"||e.sourceId!==source)return;
   const key=tileKey(e);if(key!=null&&tiles.delete(key))render();checkSoon();
 });
 map.on("idle",check);
 map.on("error",e=>{
   if(!active()||state!=="tiles"||e.sourceId!==source)return;
   fail(tr("Неуспешно зареждане на плочките.","Could not load map tiles."),spec.retry);
 });
 new MutationObserver(render).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
 render();
 return {beginTiles,beginParts,advanceParts,finishParts,reportWork,fail,cancel,check:checkSoon,
   snapshot:()=>({state,percent:lastPercent,text:lastText,tiles:counts()})};
}
root.veLayerLoading={create};
})(typeof window!=="undefined"?window:globalThis);
