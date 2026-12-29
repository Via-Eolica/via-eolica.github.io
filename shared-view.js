/* Extend the native v= share record with Via Eolica's thematic layer state.
 * Only known map controls are serialized; never include private storage, URLs,
 * arbitrary map style/source definitions, user text fields or fetched data. */
(function(root){
'use strict';
const SECTIONS=['veWindExistingPanel','veWindInactivePanel','veWindProjectsPanel','gwaPanel','veFlhPanel','mosvPanel','veGridPanel','veEsoPanel','cadPanel','veWindParcelsPanel','vePhysicalPanel','veNaturaPanel','veProtectedPanel','veChmPanel','veJicaPanel','soilPanel','veGeologicalPanel','veTopoOverlays'];
const TYPES='input[type="checkbox"],input[type="range"],select';
const ATTR=['veShare','project','usagebul','jica','topo','topoOpacity','esoSource','esoOpacity','esoOption'];
function controls(doc){
 const result=new Map();
 for(const id of SECTIONS){
   const panel=doc.getElementById(id);if(!panel)continue;
   const counters={};
   for(const el of panel.querySelectorAll(TYPES)){
     // Synthetic master checkboxes merely mirror their real child controls.
     if((el.classList?.contains('ve-flat-main-check')&&!el.id)||el.id==='veWindProjectsToggle')continue;
     const type=el.tagName==='SELECT'?'s':el.type==='checkbox'?'c':'r';
     let key=el.id?'i:'+el.id:null;
     for(const attr of ATTR)if(!key&&el.dataset?.[attr]!=null)key=attr+':'+el.dataset[attr];
     if(!key&&type==='c'&&el.hasAttribute('value'))key='v:'+el.value;
     if(!key){const i=counters[type]||0;counters[type]=i+1;key=type+':'+i;}
     key=id+'/'+key;
     if(!result.has(key))result.set(key,{el,type});
   }
 }
 return result;
}
function snapshotControls(doc){const out=[];for(const [key,{el,type}] of controls(doc))out.push([key,type==='c'?Number(el.checked):el.value]);return out;}
function restoreControl(entry,value,EventCtor){
 const {el,type}=entry;
 if(type==='c'){
   if(value!==0&&value!==1&&value!==true&&value!==false)return true;
   if(el.checked!==Boolean(value)){el.checked=Boolean(value);el.dispatchEvent(new EventCtor('change',{bubbles:true}));}
   return true;
 }
 if(typeof value!=='string'&&typeof value!=='number')return true;
 const str=String(value);if(str.length>180)return true;
 if(type==='s'&&![...el.options].some(o=>o.value===str))return false;
 if(type==='r'){
   const n=Number(str);if(!Number.isFinite(n)||n<Number(el.min||0)||n>Number(el.max||100))return true;
 }
 if(el.value!==str){el.value=str;el.dispatchEvent(new EventCtor(type==='r'?'input':'change',{bubbles:true}));if(type==='r')el.dispatchEvent(new EventCtor('change',{bubbles:true}));}
 return true;
}
function captureCamera(m){const c=m.getCenter();return [c.lng,c.lat,m.getZoom(),m.getPitch(),m.getBearing()];}
function validCamera(c){return Array.isArray(c)&&c.length===5&&c.every(Number.isFinite)&&Math.abs(c[0])<=180&&Math.abs(c[1])<=85&&c[2]>=0&&c[2]<=24&&c[3]>=0&&c[3]<=85&&Math.abs(c[4])<=360;}
function snapshot(){
 const m=root.map;return {v:1,camera:m?captureCamera(m):null,controls:snapshotControls(document),region:root.veShareCadastreGet?.()??null,scene:root.veSolarScene?.getMode?.()??null,viewshed:root.veShareViewshedGet?.()??null,area:root.veShareAreaGet?.()??null};
}
function restore(record){
 if(!record||record.v!==1)return;
 const m=root.map, pending=new Map(), E=root.Event;
 for(const item of Array.isArray(record.controls)?record.controls.slice(0,2000):[]){if(Array.isArray(item)&&typeof item[0]==='string'&&item[0].length<=300)pending.set(item[0],item[1]);}
 let region=record.region,scene=record.scene,viewshed=record.viewshed,area=record.area;
 let camera=validCamera(record.camera)?record.camera:null;
 const notice=document.createElement('div');notice.id='veSharedViewStatus';notice.setAttribute('role','status');notice.style.cssText='position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:1000;max-width:70vw;padding:8px 14px;border:1px solid var(--border,#bbb);border-radius:20px;background:var(--glass-bg,#fff);color:var(--fg,#17252d);font:13px system-ui;box-shadow:0 2px 8px #0002;pointer-events:none';
 const tr=(bg,en)=>document.documentElement.lang?.startsWith('en')?en:bg;
 notice.textContent=tr('Възстановяване на споделения изглед…','Restoring shared view…');document.body.append(notice);
 let ticks=0,stopped=false,ready=Boolean(root.wxLoaded||m?.loaded?.()||root.wxMode==='2d'||root.wxMode==='3d');
 function finish(){if(stopped)return;stopped=true;clearInterval(timer);const missing=pending.size+Number(!!region)+Number(!!scene)+Number(!!viewshed)+Number(!!area)+Number(!!camera);notice.textContent=missing?tr('Някои настройки на споделения изглед не бяха достъпни.','Some shared view settings were unavailable.'):tr('Настройките на изгледа са възстановени.','Shared view settings restored.');setTimeout(()=>notice.remove(),missing?8000:2500);}
 function step(){
   if(stopped)return;ticks++;if(!ready){if(ticks>=160)finish();return;}
   const available=controls(document);
   // Apply selections, opacity and filters before activating their parent layers.
   const entries=[...pending].filter(([key])=>available.has(key)).sort(([a],[b])=>{
     const rank=k=>{const type=available.get(k).type;if(type!=='c')return 0;return /usagebul:|project:|esoOption:/.test(k)?1:2;};return rank(a)-rank(b);
   });
   for(const [key,value] of entries){try{if(restoreControl(available.get(key),value,E))pending.delete(key);}catch(e){console.warn('Shared control restore',key,e);}}
   if(region&&root.veShareCadastreSet){try{root.veShareCadastreSet(region);region=null;}catch(e){console.warn('Shared cadastre restore',e);region=null;}}
   if(scene&&root.veSolarScene?.setMode){if(['auto','day','night'].includes(scene))root.veSolarScene.setMode(scene,false);scene=null;}
   if(area&&root.veShareAreaSet){try{root.veShareAreaSet(area);area=null;}catch(e){area=null;console.warn(e);}}
   if(ready&&camera&&m){const [lng,lat,zoom,pitch,bearing]=camera;try{m.jumpTo({center:[lng,lat],zoom,pitch:root.wxMode==='3d'?pitch:0,bearing});camera=null;}catch(e){console.warn('Shared camera',e);}}
   if(ready&&viewshed&&root.veShareViewshedSet){const data=viewshed;viewshed=null;Promise.resolve(root.veShareViewshedSet(data)).catch(e=>console.warn('Shared viewshed',e));}
   if((ready&&!pending.size&&!region&&!scene&&!viewshed&&!area&&!camera)||ticks>=160)finish();
 }
 // An interaction during late layer loading must not move the camera back.
 if(m){if(!ready)m.once?.('load',()=>{ready=true;setTimeout(step,0);});m.on?.('dragstart',()=>{camera=null;});}
 else ready=true;
 const timer=setInterval(step,500);step();
}
// The copied link is visible and self-contained. Do not silently drop it on
// clipboard denial or a cancelled system share.
function showShareDialog(url,error){
 document.getElementById('veShareDialog')?.remove();
 const doc=document,tr=(bg,en)=>doc.documentElement.lang?.toLowerCase().startsWith('en')?en:bg;
 const overlay=doc.createElement('div');overlay.id='veShareDialog';overlay.style.cssText='position:fixed;inset:0;z-index:2000;display:grid;place-items:center;background:#0006;padding:12px;box-sizing:border-box';
 const box=doc.createElement('section');box.setAttribute('role','dialog');box.setAttribute('aria-modal','true');box.setAttribute('aria-labelledby','veShareHeading');box.style.cssText='width:min(440px,100%);box-sizing:border-box;padding:16px;border:1px solid var(--border,#bbb);border-radius:16px;background:var(--glass-bg,#fff);color:var(--fg,#17252d);box-shadow:0 6px 26px #0004;display:grid;gap:12px';
 const head=doc.createElement('strong');head.id='veShareHeading';head.textContent=tr('Споделяне на изгледа','Share this view');
 const status=doc.createElement('div');status.id='veShareFeedback';status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.style.cssText='font-size:13px;overflow-wrap:anywhere';
 const buttons=doc.createElement('div');buttons.style.cssText='display:flex;flex-wrap:wrap;justify-content:flex-end;gap:6px';
 const control=(name,id)=>{const a=doc.createElement('button');a.type='button';a.id=id;a.className='pbtn';a.textContent=name;return a;};
 const close=control(tr('Затвори','Close'),'veShareClose');const previous=doc.activeElement;
 function dismiss(){doc.removeEventListener('keydown',key);overlay.remove();previous?.focus?.();}
 function key(e){if(e.key==='Escape'){e.preventDefault();dismiss();}}
 close.onclick=dismiss;overlay.addEventListener('click',e=>{if(e.target===overlay)dismiss();});
 doc.addEventListener('keydown',key);
 box.append(head);
 let copy;
 if(url){
   const text=doc.createElement('textarea');text.id='veShareUrl';text.readOnly=true;text.rows=3;text.value=url;text.setAttribute('aria-label',tr('Пълна връзка към изгледа','Full shared view link'));
   text.style.cssText='box-sizing:border-box;width:100%;resize:none;padding:8px;font:12px system-ui;overflow-wrap:anywhere;border:1px solid var(--border,#aaa);border-radius:9px;color:inherit;background:var(--glass-bg,#fff)';
   status.textContent=tr('Връзката съдържа активните слоеве и позицията на картата.','The link contains the active layers and map position.');
   copy=control(tr('Копирай връзка','Copy link'),'veShareCopy');
   async function copyLink(){
     let ok=false;
     try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);ok=true;}}catch(_){}
     if(!ok){text.focus();text.select();text.setSelectionRange?.(0,text.value.length);try{ok=doc.execCommand('copy');}catch(_){}}
     status.textContent=ok?tr('Връзката е копирана.','Link copied.'):tr('Маркирай и копирай пълната връзка от полето.','Select and copy the full link from the field.');
     return ok;
   }
   copy.onclick=copyLink;
   if(typeof navigator.share==='function'){
     const share=control(tr('Сподели','Share'),'veShareNative');
     share.onclick=async()=>{try{await navigator.share({url});status.textContent=tr('Споделянето приключи.','Share completed.');}catch(e){if(e.name!=='AbortError')await copyLink();}};
     buttons.append(share);
   }
   buttons.append(copy);box.append(text);
   // Desktop retains the previous one-click copy behavior. Touch devices
   // get explicit Copy / Share buttons; cancelled native sharing is harmless.
   overlay._copy=()=>{if(!root.matchMedia?.('(pointer: coarse)').matches)copyLink();};
 }else status.textContent=error||tr('Изгледът не може да се сподели.','This view could not be shared.');
 buttons.append(close);box.append(status,buttons);overlay.append(box);doc.body.append(overlay);
 (copy||close).focus();overlay._copy?.();
}
function shareCurrent(){
 const tr=(bg,en)=>document.documentElement.lang?.toLowerCase().startsWith('en')?en:bg;
 if(!root.wxLoaded||!root.map||typeof root.wxShareLink!=='function'){showShareDialog(null,tr('Картата още се зарежда. Опитай отново след зареждането.','The map is still loading. Try again when it has loaded.'));return;}
 try{
   const url=root.wxShareLink();
   // Only replace the address on explicit sharing. Its snapshot stays in
   // the address bar even after map movement or reload.
   try{root.history.replaceState(root.history.state,'',url);}catch(_){}
   const menu=document.getElementById('veToolsMenu');if(menu)menu.hidden=true;document.getElementById('veToolsButton')?.setAttribute('aria-expanded','false');
   showShareDialog(url);
 }catch(e){console.warn('Share view',e);showShareDialog(null,tr('Неуспешно създаване на връзката. Опитай отново.','Could not create the link. Please try again.'));}
}
function invalidShareNotice(){
 const tr=(bg,en)=>document.documentElement.lang?.toLowerCase().startsWith('en')?en:bg;
 showShareDialog(null,tr('Връзката към изгледа е прекъсната или невалидна. Поискай изпращане на нова пълна връзка.','The shared view link is incomplete or invalid. Ask the sender for a new full link.'));
}
const api={controls,snapshotControls,restoreControl,captureCamera,validCamera};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return;}
root.veShareSnapshot=snapshot;
root.veShareCurrent=shareCurrent;
function init(){if(root.veShareLinkError){invalidShareNotice();return;}const record=root.ST?.shared?.ve;if(record)restore(record);}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(init,0),{once:true});else setTimeout(init,0);
})(typeof window!=='undefined'?window:globalThis);

