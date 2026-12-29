/* Via Eolica — one shared, manually classified wind-development parcel layer.
 * Only original verified parcel geometry is accepted from regional-cadastre.js.
 * Public reads; authenticated writes to a dedicated Git branch with optimistic
 * concurrency. Credentials remain in this page's memory, never storage or URLs. */
(function(root){
"use strict";
const REPO="Via-Eolica/via-eolica.github.io",BRANCH="wind-parcels-data",FILE="wind-development-parcels.geojson";
const OWNER="ladenspark-beep",API="https://api.github.com",SOURCE="ve-wind-parcels",FILL=SOURCE+"-fill",LINE=SOURCE+"-line",MAX_BYTES=15*1024*1024;
const TITLE="Имоти за вятърна енергия";
const CATEGORIES=Object.freeze({
 turbine:Object.freeze({bg:"Устроен за ветрогенератор",en:"Designated for a wind turbine",color:"#e93c93"}),
 substation:Object.freeze({bg:"Устроен за подстанция",en:"Designated for a substation",color:"#f59e0b"}),
 prepared:Object.freeze({bg:"Подготвен за устройване за ВГ",en:"Prepared for wind turbine designation",color:"#12b9da"})
});
const ALLOWED=["cadnum","oldident","ekatte","AREA","PERIM","purpcode","purptype","usecode","usetype","propcode","proptype","cattype","scope_ekatte","province","municipality","land"];
const blank=()=>({type:"FeatureCollection",features:[]});
const hasCategory=k=>Object.prototype.hasOwnProperty.call(CATEGORIES,k);
const validID=id=>typeof id==="string"&&/^\d{5}\.\d+(?:\.\d+)+$/.test(id);
function validGeometry(g){
 if(!g||!["Polygon","MultiPolygon"].includes(g.type)||!Array.isArray(g.coordinates))return false;
 const polygons=g.type==="Polygon"?[g.coordinates]:g.coordinates;
 return polygons.length>0&&polygons.every(p=>Array.isArray(p)&&p.length>0&&p.every(r=>Array.isArray(r)&&r.length>=4&&r.every(v=>Array.isArray(v)&&v.length>=2&&v.every(Number.isFinite)&&v[0]>=19&&v[0]<=30&&v[1]>=40&&v[1]<=45)&&r[0][0]===r.at(-1)[0]&&r[0][1]===r.at(-1)[1]));
}
class ParcelError extends Error{constructor(code,status=0){super(code);this.code=code;this.status=status;}}
function validRecord(f){
 const p=f?.properties;
 return f?.type==="Feature"&&validID(p?.cadnum)&&hasCategory(p.wind_status)&&validGeometry(f.geometry)&&
  typeof p.source_revision==="string"&&/^[a-f0-9]{40}$/.test(p.source_revision)&&p.wind_status_bg===CATEGORIES[p.wind_status].bg&&p.wind_status_en===CATEGORIES[p.wind_status].en&&
  typeof p.classified_at==="string"&&Number.isFinite(Date.parse(p.classified_at))&&
  Object.keys(p).every(k=>ALLOWED.includes(k)||["wind_status","wind_status_bg","wind_status_en","source_revision","classified_at"].includes(k));
}
function validateCollection(c){
 if(c?.type!=="FeatureCollection"||!Array.isArray(c.features))throw new ParcelError("invalid");
 const seen=new Set();for(const f of c.features){if(!validRecord(f)||seen.has(f.properties.cadnum))throw new ParcelError("invalid");seen.add(f.properties.cadnum);}
 return c;
}
function makeRecord(f,category,admin,revision,now=new Date().toISOString()){
 const id=f?.properties?.cadnum;
 if(!validID(id)||!validGeometry(f.geometry)||!hasCategory(category)||!/^[a-f0-9]{40}$/.test(revision))throw new ParcelError("geometry");
 const p={};for(const k of ALLOWED)if(["string","number","boolean"].includes(typeof f.properties[k]))p[k]=f.properties[k];
 for(const k of ["province","municipality","land"])if(typeof admin?.[k]==="string")p[k]=admin[k];
 p.wind_status=category;p.wind_status_bg=CATEGORIES[category].bg;p.wind_status_en=CATEGORIES[category].en;p.source_revision=revision;p.classified_at=now;
 return {type:"Feature",geometry:JSON.parse(JSON.stringify(f.geometry)),properties:p};
}
function at(c,id){return c.features.find(f=>f.properties.cadnum===id)||null;}
const signature=f=>JSON.stringify(f||null);
function replace(c,id,record){
 if(!validID(id)||(record&&(!validRecord(record)||record.properties.cadnum!==id)))throw new ParcelError("invalid");
 return {type:"FeatureCollection",features:[...c.features.filter(f=>f.properties.cadnum!==id),...(record?[record]:[])].sort((a,b)=>a.properties.cadnum.localeCompare(b.properties.cadnum,"en"))};
}
function encode(text){
 const bytes=new TextEncoder().encode(text);if(bytes.length>MAX_BYTES)throw new ParcelError("size");
 let s="";for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(s);
}
function decode(content){return new TextDecoder("utf-8",{fatal:true}).decode(Uint8Array.from(atob(content.replace(/\s/g,"")),c=>c.charCodeAt(0)));}
function remote(fetcher){
 const path=API+"/repos/"+REPO+"/contents/"+FILE,headers=(token,accept="application/vnd.github+json")=>({Accept:accept,...(token?{Authorization:"Bearer "+token}:{})});
 async function request(url,token,options={}){
  const r=await fetcher(url,{cache:"no-store",...options,headers:{...headers(token,options.accept),...options.headers}});
  if(!r.ok)throw new ParcelError(r.status===409?"conflict":r.status===401||r.status===403?"permission":"network",r.status);return r;
 }
 async function read(token){
  const r=await request(path+"?ref="+BRANCH,token,{accept:"application/vnd.github.object+json"});
  const meta=await r.json();if(!/^[a-f0-9]{40}$/.test(meta.sha)||meta.type!=="file"||!Number.isFinite(meta.size)||meta.size>MAX_BYTES)throw new ParcelError("invalid");
  const content=meta.encoding==="base64"&&typeof meta.content==="string"?decode(meta.content):await (await request(API+"/repos/"+REPO+"/git/blobs/"+meta.sha,token,{accept:"application/vnd.github.raw+json"})).text();
  return {sha:meta.sha,collection:validateCollection(JSON.parse(content))};
 }
 async function publicFallback(){
  const url="https://raw.githubusercontent.com/"+REPO+"/"+BRANCH+"/"+FILE+"?ve="+Date.now();
  const r=await fetcher(url,{cache:"no-store"});if(!r.ok)throw new ParcelError("network",r.status);
  return {collection:validateCollection(await r.json())};
 }
 async function unlock(token){
  if(typeof token!=="string"||!token.startsWith("github_pat_"))throw new ParcelError("token");
  const user=await (await request(API+"/user",token)).json();
  if(String(user.login).toLowerCase()!==OWNER)throw new ParcelError("owner");
  const result=await read(token);return result;
 }
 async function save(token,id,expected,record){
  if(!token)throw new ParcelError("permission");
  for(let attempt=0;attempt<2;attempt++){
   const latest=await read(token);if(signature(at(latest.collection,id))!==expected)throw new ParcelError("changed");
   const collection=replace(latest.collection,id,record),content=encode(JSON.stringify(collection)+"\n");
   try{
    const r=await request(path,token,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({branch:BRANCH,sha:latest.sha,message:(record?"Classify parcel ":"Remove classification for ")+id,content})});
    const result=await r.json();if(!/^[a-f0-9]{40}$/.test(result.content?.sha||""))throw new ParcelError("network");
    return {sha:result.content.sha,collection};
   }catch(e){if(e.code!=="conflict"||attempt)throw e;}
  }
 }
 return {read,publicFallback,unlock,save};
}
if(typeof module==="object"&&module.exports){module.exports={CATEGORIES,validGeometry,makeRecord,validateCollection,replace,at,signature,remote,encode,decode,BRANCH,FILE,OWNER,MAX_BYTES};return;}
const MSG={
 invalid:"Невалидни данни в общия слой. Записването е спряно.",
 geometry:"Липсва проверена оригинална геометрия на имота.",
 network:"Общият слой временно не е достъпен. Опитайте отново.",
 permission:"Няма разрешение за запис или ключът е изтекъл.",
 token:"Използвайте ограничен GitHub ключ (fine-grained token).",
 owner:"Ключът не е на собственика на Via Eolica.",
 changed:"Имотът е променен от друго устройство. Последните данни са заредени; изберете отново.",
 conflict:"Едновременен запис. Опитайте отново.",
 size:"Достигнат е лимитът на файла. Не е записано нищо."
};
const node=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;};
function mount(m,host){
 if(root.veWindParcels)return root.veWindParcels;
 let collection=blank(),sha=null,loaded=false,token="",saving=false,loading=false,authBusy=false,generation=0;
 const service=remote((...args)=>root.fetch(...args)),listeners=new Set();
 const emit=()=>{for(const fn of [...listeners])fn();};
 const section=node("section");section.className="psec";section.id="veWindParcelsPanel";
 const details=node("details");details.append(node("summary",TITLE));section.append(details);host.append(section);
 const toggle=node("input");toggle.type="checkbox";toggle.id="veWindParcelsToggle";
 const toggleLabel=node("label");toggleLabel.style.cssText="display:flex;align-items:center;gap:6px;margin:6px 0";toggleLabel.append(toggle,node("span","Покажи класифицираните имоти"));details.append(toggleLabel);
 const legend=node("div");legend.style.cssText="display:grid;gap:5px;margin:8px 0";
 for(const info of Object.values(CATEGORIES)){const row=node("div"),sw=node("span");row.style.cssText="display:flex;align-items:center;gap:6px";sw.style.cssText="display:inline-block;width:15px;height:12px;flex-shrink:0;border:1px solid "+info.color+";background:"+info.color;sw.setAttribute("aria-hidden","true");row.append(sw,node("span",info.bg));legend.append(row);}
 details.append(legend);
 const labelCount=node("div"),count=node("strong","—");labelCount.append(node("span","Класифицирани имоти: "),count);details.append(labelCount);
 const status=node("div","Зареждане на общия слой…");status.setAttribute("role","status");status.style.cssText="font-size:12px;overflow-wrap:anywhere;margin:5px 0";details.append(status);
 const note=node("small","Ръчно въведен статус във Via Eolica — не е официален атрибут на кадастъра.");note.style.display="block";details.append(note);
 const buttons=node("div");buttons.style.cssText="display:flex;flex-wrap:wrap;gap:5px;margin:8px 0";
 const refreshButton=node("button","Обнови"),exportButton=node("button","Експорт GeoJSON"),editButton=node("button","Редактор (само собственик)");
 for(const b of [refreshButton,exportButton,editButton]){b.type="button";buttons.append(b);}
 details.append(buttons);
 const auth=node("div");auth.hidden=true;auth.style.cssText="border-top:1px solid #8885;padding-top:8px;display:grid;gap:6px";auth.style.display="none";
 const help=node("small","Въведете ограничен ключ само за хранилището Via-Eolica/via-eolica.github.io (Contents: Read and write). Ключът остава единствено в паметта на текущата страница.");
 const warning=node("small","Ключът има права за цялото избрано хранилище, не само за слоя. Използвайте кратък срок и не го споделяйте.");warning.style.display="block";
 const href=node("a","Създай ограничен GitHub ключ");href.href="https://github.com/settings/personal-access-tokens/new";href.target="_blank";href.rel="noopener noreferrer";
 const password=node("input");password.type="password";password.autocomplete="off";password.spellcheck=false;password.placeholder="Ограничен GitHub ключ";password.setAttribute("aria-label","Ограничен GitHub ключ");password.style.cssText="width:100%;box-sizing:border-box";
 const unlockButton=node("button","Отключи редактирането"),lockButton=node("button","Заключи редактирането");unlockButton.type=lockButton.type="button";
 auth.append(help,warning,href,password,unlockButton,lockButton);details.append(auth);
 function renderAuth(){password.hidden=!!token;unlockButton.hidden=!!token;lockButton.hidden=!token;help.hidden=!!token;warning.hidden=!!token;href.hidden=!!token;unlockButton.disabled=authBusy;lockButton.disabled=saving;editButton.textContent=token?"Редакторът е отключен":"Редактор (само собственик)";}
 function openAuth(){
  const drawer=document.getElementById("leftui");if(drawer&&!drawer.classList.contains("panelopen"))document.getElementById("menubtn")?.click();
  const group=document.getElementById("veThemeAccordion-cadastre");if(group?.getAttribute("aria-expanded")==="false")group.click();
  details.open=true;auth.hidden=false;auth.style.display="grid";renderAuth();if(!token)password.focus();
 }
 editButton.onclick=()=>{if(auth.hidden)openAuth();else{auth.hidden=true;auth.style.display="none";}};
 function say(s){status.textContent=s;}
 function errorText(e){return MSG[e?.code]||MSG.network;}
 function applyVisibility(){
  for(const id of [FILL,LINE])if(m.getLayer(id))m.setLayoutProperty(id,"visibility",toggle.checked?"visible":"none");
  root.veRefreshMapLegend?.();
 }
 function ensure(){
  if(!m.getSource(SOURCE))m.addSource(SOURCE,{type:"geojson",data:collection,tolerance:0,maxzoom:18,attribution:"Via Eolica · АГКК / КАИС"});
  const paint=["match",["get","wind_status"],...Object.entries(CATEGORIES).flatMap(([k,v])=>[k,v.color]),"#808080"];
  const before=m.getStyle()?.layers?.find(l=>l.id.startsWith("wxnat-")||l.id.startsWith("ve-wind-")&&!l.id.startsWith(SOURCE)||l.type==="symbol")?.id;
  if(!m.getLayer(FILL))m.addLayer({id:FILL,type:"fill",source:SOURCE,layout:{visibility:"none"},paint:{"fill-color":paint,"fill-opacity":0.55}},before);
  if(!m.getLayer(LINE))m.addLayer({id:LINE,type:"line",source:SOURCE,layout:{visibility:"none"},paint:{"line-color":paint,"line-width":["interpolate",["linear"],["zoom"],0,0.5,12,1.3,18,2.2]}},before);
  applyVisibility();
 }
 function setData(result){
  collection=result.collection;sha=result.sha||null;loaded=true;count.textContent=String(collection.features.length);exportButton.disabled=false;
  try{ensure();m.getSource(SOURCE)?.setData(collection);}catch(_){/* style load will restore */}
  emit();
 }
 async function reload(){
  if(loading||saving||authBusy)return;loading=true;refreshButton.disabled=true;const gen=++generation;
  try{
   let result;try{result=await service.read(token);}catch(e){if(loaded||token)throw e;result=await service.publicFallback();}
   if(gen===generation){setData(result);say("Общият слой е обновен.");}
  }catch(e){if(gen===generation)say(errorText(e));}
  finally{loading=false;refreshButton.disabled=false;}
 }
 refreshButton.onclick=reload;exportButton.disabled=true;
 exportButton.onclick=()=>{if(!loaded)return;const url=URL.createObjectURL(new Blob([JSON.stringify(collection,null,2)],{type:"application/geo+json"}));const a=node("a");a.href=url;a.download=FILE;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);};
 toggle.onchange=()=>{try{ensure();}catch(_){}applyVisibility();if(toggle.checked)reload();};
 unlockButton.onclick=async()=>{
  if(authBusy||saving)return;const candidate=password.value.trim();password.value="";authBusy=true;++generation;renderAuth();say("Проверка на редакторския достъп…");
  try{const result=await service.unlock(candidate);token=candidate;setData(result);say("Редакторският достъп е потвърден.");}
  catch(e){token="";say(errorText(e));}
  finally{authBusy=false;renderAuth();emit();}
 };
 password.addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();unlockButton.click();}});
 lockButton.onclick=()=>{if(saving)return;token="";password.value="";renderAuth();say("Редактирането е заключено.");emit();};
 function hit(point){
  if(!toggle.checked||!m.getLayer(FILL))return null;
  try{return m.queryRenderedFeatures(point,{layers:[FILL]})[0]||null;}catch(_){return null;}
 }
 function isHit(f){return f?.layer?.id===FILL||f?.source===SOURCE;}
 function popupContent(id,exact,admin,revision){
  if(!validID(id))return null;
  const box=node("div");box.className="ve-wind-parcels-popup";box.style.cssText="display:grid;gap:6px;border-top:1px solid #8885;margin:8px 0;padding-top:8px";
  box.append(node("strong","Статус във Via Eolica"));
  const value=node("div"),select=node("select");select.setAttribute("aria-label","Статус във Via Eolica");select.style.cssText="width:100%;max-width:100%";
  const unset=node("option","Без класификация");unset.value="";select.append(unset);
  for(const [key,info] of Object.entries(CATEGORIES)){const opt=node("option",info.bg);opt.value=key;select.append(opt);}
  const saveButton=node("button","Запази в общия слой"),unlock=node("button","Отключи редактирането");
  saveButton.type=unlock.type="button";unlock.onclick=openAuth;
  const feedback=node("small");feedback.setAttribute("role","status");box.append(value,select,saveButton,unlock,feedback);
  let current=at(collection,id),expected=signature(current),dirty=false;
  const geometry=()=>exact||at(collection,id);
  function refreshPopup(){
   if(!box.isConnected){listeners.delete(refreshPopup);return;}
   const next=at(collection,id);if(signature(next)!==expected){current=next;expected=signature(next);dirty=false;}
   const prior=current?.properties.wind_status||"";
   value.textContent=prior?CATEGORIES[prior].bg:"Без класификация";
   if(!dirty)select.value=prior;
   const allowed=!!token&&loaded&&!!geometry()&&!saving&&!authBusy;
   select.disabled=!allowed;saveButton.disabled=!allowed||select.value===prior;unlock.hidden=!!token;
   if(!geometry())feedback.textContent="Приближете до оригиналните граници, за да класифицирате имота.";
   else if(!token)feedback.textContent="Редактирането е достъпно след отключване с ключ на собственика.";
   else if(!loaded)feedback.textContent="Общият слой още не е зареден.";
  }
  select.onchange=()=>{dirty=true;refreshPopup();};
  saveButton.onclick=async()=>{
   if(!token||!loaded||!geometry()||saving||select.value===(current?.properties.wind_status||""))return;
   const category=select.value;
   if(!category&&!current)return;
   if(!category&&!root.confirm(root.veI18n?.translate("Да се премахне класификацията на този имот?")||"Да се премахне класификацията на този имот?"))return;
   const authToken=token,old=expected;let record=null;
   try{if(category)record=makeRecord(geometry(),category,admin,exact?revision:geometry().properties.source_revision);}
   catch(e){feedback.textContent=errorText(e);return;}
   saving=true;++generation;renderAuth();emit();feedback.textContent="Записване в общия слой…";
   try{
    const result=await service.save(authToken,id,old,record);setData(result);dirty=false;toggle.checked=true;applyVisibility();say("Промяната е записана в общия слой.");feedback.textContent="Промяната е записана в общия слой.";
   }catch(e){
    if(e.code==="changed"||e.code==="conflict"){try{setData(await service.read(authToken));}catch(_){}}
    say(errorText(e));feedback.textContent=errorText(e);
   }finally{saving=false;renderAuth();emit();}
  };
  listeners.add(refreshPopup);queueMicrotask(refreshPopup);return box;
 }
 const safeEnsure=()=>{try{ensure();}catch(_){}};
 m.on("style.load",safeEnsure);m.on("idle",()=>{if(!m.getLayer(FILL))safeEnsure();});
 root.veWindParcels={hit,isHit,popupContent,reset(){toggle.checked=false;applyVisibility();},legend:()=>toggle.checked?{id:"wind-parcels",title:TITLE,entries:Object.values(CATEGORIES).map(x=>({label:x.bg,background:x.color}))}:null};
 root.addEventListener("focus",()=>{if(toggle.checked&&!document.hidden)reload();});
 root.setInterval(()=>{if(toggle.checked&&!document.hidden)reload();},180000);
 renderAuth();safeEnsure();reload();return root.veWindParcels;
}
root.veWindParcelsMount=mount;
})(typeof window!=="undefined"?window:globalThis);
