/* Extend the native v= share record with Via Eolica's thematic layer state.
 * Only known map controls are serialized; never include private storage, URLs,
 * arbitrary map style/source definitions, user text fields or fetched data. */
(function(root){
'use strict';
const SECTIONS=['veWindExistingPanel','veWindInactivePanel','veWindProjectsPanel','gwaPanel','veFlhPanel','mosvPanel','veGridPanel','veEsoPanel','cadPanel','vePhysicalPanel','veNaturaPanel','veProtectedPanel','veChmPanel','veJicaPanel','soilPanel','veGeologicalPanel','veTopoOverlays'];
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
const api={controls,snapshotControls,restoreControl,captureCamera,validCamera};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return;}
root.veShareSnapshot=snapshot;
function init(){const record=root.ST?.shared?.ve;if(record)restore(record);}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(init,0),{once:true});else setTimeout(init,0);
})(typeof window!=='undefined'?window:globalThis);
