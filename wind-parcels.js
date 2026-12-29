/* Via Eolica — private, manually classified wind-development parcel layer.
 * Only original verified parcel geometry is accepted from regional-cadastre.js.
 * Authenticated reads and writes to a PRIVATE repository branch with optimistic
 * concurrency. Credentials remain in this page's memory, never storage or URLs. */
(function(root){
"use strict";
const REPO="ladenspark-beep/Via-Eolica",BRANCH="wind-parcels-data",FILE="wind-development-parcels.geojson";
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
class ParcelError extends Error{constructor(code,status=0,stage=""){super(code);this.code=code;this.status=status;this.stage=stage;}}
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
  if(!token)throw new ParcelError("permission");
  const {stage="read",accept,...init}=options;
  const r=await fetcher(url,{cache:"no-store",redirect:"error",...init,headers:{...headers(token,accept),...init.headers}});
  if(!r.ok)throw new ParcelError(r.status===409?"conflict":r.status===401||r.status===403||r.status===404?"permission":"network",r.status,stage);return r;
 }
 async function read(token){
  const r=await request(path+"?ref="+BRANCH,token,{accept:"application/vnd.github.object+json"});
  const meta=await r.json();if(!/^[a-f0-9]{40}$/.test(meta.sha)||meta.type!=="file"||!Number.isFinite(meta.size)||meta.size>MAX_BYTES)throw new ParcelError("invalid");
  const content=meta.encoding==="base64"&&typeof meta.content==="string"?decode(meta.content):await (await request(API+"/repos/"+REPO+"/git/blobs/"+meta.sha,token,{accept:"application/vnd.github.raw+json"})).text();
  return {sha:meta.sha,collection:validateCollection(JSON.parse(content))};
 }
 async function unlock(token){
  if(typeof token==="string"&&token.startsWith("ghp_"))throw new ParcelError("classic");
  if(typeof token!=="string"||!token.startsWith("github_pat_"))throw new ParcelError("token");
  const user=await (await request(API+"/user",token,{stage:"identity"})).json();
  if(String(user.login).toLowerCase()!==OWNER)throw new ParcelError("owner");
  const result=await read(token);return result;
 }
 async function save(token,id,expected,record){
  if(!token)throw new ParcelError("permission");
  for(let attempt=0;attempt<2;attempt++){
   const latest=await read(token);if(signature(at(latest.collection,id))!==expected)throw new ParcelError("changed");
   const collection=replace(latest.collection,id,record),content=encode(JSON.stringify(collection)+"\n");
   try{
    const r=await request(path,token,{stage:"write",method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({branch:BRANCH,sha:latest.sha,message:(record?"Classify parcel ":"Remove classification for ")+id,content})});
    const result=await r.json();if(!/^[a-f0-9]{40}$/.test(result.content?.sha||""))throw new ParcelError("network");
    return {sha:result.content.sha,collection};
   }catch(e){if(e.code!=="conflict"||attempt)throw e;}
  }
 }
 return {read,unlock,save};
}
if(typeof module==="object"&&module.exports){module.exports={CATEGORIES,validGeometry,makeRecord,validateCollection,replace,at,signature,remote,encode,decode,BRANCH,FILE,OWNER,REPO,MAX_BYTES};return;}
const MSG={
 invalid:"Невалидни данни в личния слой. Записването е спряно.",
 geometry:"Липсва проверена оригинална геометрия на имота.",
 network:"Личният слой временно не е достъпен. Опитайте отново.",
 permission:"Няма разрешение за достъп или ключът е изтекъл.",
 token:"Използвайте ограничен GitHub ключ (fine-grained token).",
 classic:"Classic ключът не се приема, защото може да даде достъп до други хранилища. Използвайте fine-grained ключ.",
 expired:"GitHub отхвърли ключа (HTTP 401). Проверете дали е копиран целият и дали е валиден.",
 identityDenied:"GitHub отказа проверката на профила (HTTP 403). Проверете ключа и акаунта си.",
 missingRepo:"GitHub не намира личния слой с този ключ (HTTP 404). Изберете Resource owner: ladenspark-beep и само Via-Eolica от неговите хранилища.",
 readDenied:"GitHub отказа четене на личния слой (HTTP 403). Проверете дали ключът е за ladenspark-beep/Via-Eolica с Contents: Read and write.",
 writeDenied:"GitHub отказа запис. Проверете разрешението Contents: Read and write за личното хранилище.",
 owner:"Ключът не е на собственика на Via Eolica.",
 changed:"Имотът е променен от друго устройство. Последните данни са заредени; изберете отново.",
 conflict:"Едновременен запис. Опитайте отново.",
 size:"Достигнат е лимитът на файла. Не е записано нищо."
};
const node=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;};
function mount(m,host){
 // The route is just a shortcut to private sign-in, never an authorization check.
 // On normal public visits, do not create a panel, source, popup or network request.
 if(new URLSearchParams(root.location.search).get("private")!=="1")return null;
 if(root.veWindParcels)return root.veWindParcels;
 let collection=blank(),sha=null,loaded=false,token="",saving=false,loading=false,authBusy=false,generation=0;
 const service=remote((...args)=>root.fetch(...args)),listeners=new Set();
 const emit=()=>{for(const fn of [...listeners])fn();};
 const section=node("section");section.className="psec";section.id="veWindParcelsPanel";section.hidden=true;section.style.display="none";
 const details=node("details");details.open=true;details.append(node("summary",TITLE));section.append(details);
 const toggle=node("input");toggle.type="checkbox";toggle.id="veWindParcelsToggle";
 const toggleLabel=node("label");toggleLabel.style.cssText="display:flex;align-items:center;gap:6px;margin:6px 0";toggleLabel.append(toggle,node("span","Покажи класифицираните имоти"));details.append(toggleLabel);
 const legend=node("div");legend.style.cssText="display:grid;gap:5px;margin:8px 0";
 for(const info of Object.values(CATEGORIES)){const row=node("div"),sw=node("span");row.style.cssText="display:flex;align-items:center;gap:6px";sw.style.cssText="display:inline-block;width:15px;height:12px;flex-shrink:0;border:1px solid "+info.color+";background:"+info.color;sw.setAttribute("aria-hidden","true");row.append(sw,node("span",info.bg));legend.append(row);}
 details.append(legend);
 const status=node("div","Зареждане на личния слой…");status.setAttribute("role","status");status.style.cssText="font-size:12px;overflow-wrap:anywhere;margin:5px 0";details.append(status);
 const note=node("small","Ръчно въведен статус във Via Eolica — не е официален атрибут на кадастъра.");note.style.display="block";details.append(note);
 const buttons=node("div");buttons.style.cssText="display:flex;flex-wrap:wrap;gap:5px;margin:8px 0";
 const lockButton=node("button","Заключи личния слой");lockButton.type="button";buttons.append(lockButton);
 details.append(buttons);
 // Login lives outside the layer panel: even a visitor who discovers the private
 // link sees neither the private layer nor its legend, count or cadastral status.
 const modal=node("div");modal.id="vePrivateParcelLogin";modal.style.cssText="position:fixed;inset:0;z-index:2200;background:#0007;display:grid;place-items:center;padding:12px;box-sizing:border-box";
 const auth=node("section");auth.setAttribute("role","dialog");auth.setAttribute("aria-modal","true");auth.setAttribute("aria-label","Личен достъп");auth.style.cssText="background:var(--glass-bg,#fff);color:var(--fg,#17252d);border:1px solid var(--border,#bbb);border-radius:16px;box-shadow:0 6px 26px #0004;width:min(420px,100%);box-sizing:border-box;padding:16px;display:grid;gap:10px";
 const help=node("small","В GitHub изберете Resource owner: ladenspark-beep → Only select repositories → Via-Eolica. Разрешение Contents: Read and write. Ключът остава само в паметта на страницата.");
 const warning=node("small","Използвайте кратък срок и не споделяйте ключа.");warning.style.display="block";
 const href=node("a","Създай ограничен GitHub ключ");href.href="https://github.com/settings/personal-access-tokens/new?name=Via-Eolica+private+parcels&target_name=ladenspark-beep&expires_in=30&contents=write";href.target="_blank";href.rel="noopener noreferrer";
 const password=node("input");password.type="password";password.autocomplete="off";password.spellcheck=false;password.placeholder="Ограничен GitHub ключ";password.setAttribute("aria-label","Ограничен GitHub ключ");password.style.cssText="width:100%;box-sizing:border-box";
 const unlockButton=node("button","Отвори личния слой"),cancelButton=node("button","Към публичната карта");unlockButton.type=cancelButton.type="button";
 const loginStatus=node("div");loginStatus.setAttribute("role","status");loginStatus.style.cssText="font-size:12px;overflow-wrap:anywhere";
 auth.append(node("strong","Личен достъп"),help,warning,href,password,loginStatus,unlockButton,cancelButton);modal.append(auth);document.body.append(modal);
 function showLogin(){modal.hidden=false;modal.style.display="grid";password.focus();}
 function renderAuth(){unlockButton.disabled=authBusy;cancelButton.disabled=authBusy;lockButton.disabled=saving;}
 function openLayerMenu(){
  const drawer=document.getElementById("leftui");if(drawer&&!drawer.classList.contains("panelopen"))document.getElementById("menubtn")?.click();
  const group=document.getElementById("veThemeAccordion-cadastre");if(group?.getAttribute("aria-expanded")==="false")group.click();
  details.open=true;
 }
 function say(s){status.textContent=s;}
 function errorText(e){
  if(e?.code==="permission"){
   if(e.status===401)return MSG.expired;
   if(e.stage==="identity"&&e.status===403)return MSG.identityDenied;
   if(e.stage==="write")return MSG.writeDenied;
   if(e.status===404)return MSG.missingRepo;
   if(e.status===403)return MSG.readDenied;
  }
  return MSG[e?.code]||MSG.network;
 }
 function clearSession(message){
  ++generation;token="";password.value="";collection=blank();sha=null;loaded=false;toggle.checked=false;
  // Do not retain classified geometries in the map or any popup after logout.
  try{for(const id of [LINE,FILL])if(m.getLayer(id))m.removeLayer(id);if(m.getSource(SOURCE))m.removeSource(SOURCE);}catch(_){try{m.getSource(SOURCE)?.setData(blank());for(const id of [FILL,LINE])if(m.getLayer(id))m.setLayoutProperty(id,"visibility","none");}catch(__){}}
  section.remove();listeners.clear();root.dispatchEvent(new Event("ve-private-layer-locked"));
  document.querySelectorAll(".ve-wind-parcels-popup").forEach(el=>el.remove());
  root.veRefreshMapLegend?.();loginStatus.textContent=message||"Личният слой е заключен.";showLogin();
 }
 cancelButton.onclick=()=>{const url=new URL(root.location.href);url.searchParams.delete("private");root.location.replace(url.href);};
 function applyVisibility(){
  for(const id of [FILL,LINE])if(m.getLayer(id))m.setLayoutProperty(id,"visibility",token&&loaded&&toggle.checked?"visible":"none");
  root.veRefreshMapLegend?.();
 }
 function ensure(){
  if(!token||!loaded)return;
  if(!m.getSource(SOURCE))m.addSource(SOURCE,{type:"geojson",data:collection,tolerance:0,maxzoom:18,attribution:"Via Eolica · АГКК / КАИС"});
  const paint=["match",["get","wind_status"],...Object.entries(CATEGORIES).flatMap(([k,v])=>[k,v.color]),"#808080"];
  const before=m.getStyle()?.layers?.find(l=>l.id.startsWith("wxnat-")||l.id.startsWith("ve-wind-")&&!l.id.startsWith(SOURCE)||l.type==="symbol")?.id;
  if(!m.getLayer(FILL))m.addLayer({id:FILL,type:"fill",source:SOURCE,layout:{visibility:"none"},paint:{"fill-color":paint,"fill-opacity":0.55}},before);
  if(!m.getLayer(LINE))m.addLayer({id:LINE,type:"line",source:SOURCE,layout:{visibility:"none"},paint:{"line-color":paint,"line-width":["interpolate",["linear"],["zoom"],0,0.5,12,1.3,18,2.2]}},before);
  applyVisibility();
 }
 function setData(result){
  if(!token)return;
  collection=result.collection;sha=result.sha||null;loaded=true;
  try{ensure();m.getSource(SOURCE)?.setData(collection);}catch(_){/* style load will restore */}
  emit();
 }
 async function reload(){
  if(!token||loading||saving||authBusy)return;loading=true;const gen=++generation,authToken=token;
  try{
   const result=await service.read(authToken);
   if(gen===generation&&token===authToken){setData(result);say("Личният слой е обновен.");}
  }catch(e){if(gen===generation&&token===authToken){if(e.code==="permission")clearSession(errorText(e));else say(errorText(e));}}
  finally{loading=false;}
 }
 toggle.onchange=()=>{if(!token||!loaded)return;try{ensure();}catch(_){}applyVisibility();if(toggle.checked)reload();};
 unlockButton.onclick=async()=>{
  if(authBusy||saving)return;const candidate=password.value.trim();password.value="";authBusy=true;++generation;renderAuth();loginStatus.textContent="Проверка на личния достъп…";
  try{
   const result=await service.unlock(candidate);token=candidate;setData(result);
   toggle.checked=true;applyVisibility();section.hidden=false;section.style.display="";host.append(section);
   modal.hidden=true;modal.style.display="none";loginStatus.textContent="";say("Личният достъп е потвърден.");
   setTimeout(openLayerMenu,0);
  }catch(e){clearSession(errorText(e));}
  finally{authBusy=false;renderAuth();emit();}
 };
 password.addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();unlockButton.click();}});
 lockButton.onclick=()=>{if(!saving)clearSession();};
 function hit(point){
  if(!token||!loaded||!toggle.checked||!m.getLayer(FILL))return null;
  try{return m.queryRenderedFeatures(point,{layers:[FILL]})[0]||null;}catch(_){return null;}
 }
 function isHit(f){return !!token&&loaded&&(f?.layer?.id===FILL||f?.source===SOURCE);}
 function popupContent(id,exact,admin,revision){
  if(!token||!loaded||!validID(id))return null;
  const box=node("div");box.className="ve-wind-parcels-popup";box.style.cssText="display:grid;gap:6px;border-top:1px solid #8885;margin:8px 0;padding-top:8px";
  box.append(node("strong","Статус във Via Eolica"));
  const value=node("div"),select=node("select");select.setAttribute("aria-label","Статус във Via Eolica");select.style.cssText="width:100%;max-width:100%";
  const unset=node("option","Без класификация");unset.value="";select.append(unset);
  for(const [key,info] of Object.entries(CATEGORIES)){const opt=node("option",info.bg);opt.value=key;select.append(opt);}
  const saveButton=node("button","Запази в личния слой");
  saveButton.type="button";
  const feedback=node("small");feedback.setAttribute("role","status");box.append(value,select,saveButton,feedback);
  let current=at(collection,id),expected=signature(current),dirty=false;
  const geometry=()=>exact||at(collection,id);
  function refreshPopup(){
   if(!box.isConnected){listeners.delete(refreshPopup);return;}
   const next=at(collection,id);if(signature(next)!==expected){current=next;expected=signature(next);dirty=false;}
   const prior=current?.properties.wind_status||"";
   value.textContent=prior?CATEGORIES[prior].bg:"Без класификация";
   if(!dirty)select.value=prior;
   const allowed=!!token&&loaded&&!!geometry()&&!saving&&!authBusy;
   select.disabled=!allowed;saveButton.disabled=!allowed||select.value===prior;
   if(!geometry())feedback.textContent="Приближете до оригиналните граници, за да класифицирате имота.";
   else if(!loaded)feedback.textContent="Личният слой още не е зареден.";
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
   saving=true;++generation;renderAuth();emit();feedback.textContent="Записване в личния слой…";
   try{
    const result=await service.save(authToken,id,old,record);setData(result);dirty=false;toggle.checked=true;applyVisibility();say("Промяната е записана в личния слой.");feedback.textContent="Промяната е записана в личния слой.";
   }catch(e){
    if(e.code==="permission")clearSession(errorText(e));
    else{if(e.code==="changed"||e.code==="conflict"){try{setData(await service.read(authToken));}catch(err){if(err.code==="permission")clearSession(errorText(err));}}
    say(errorText(e));feedback.textContent=errorText(e);}
   }finally{saving=false;renderAuth();emit();}
  };
  listeners.add(refreshPopup);queueMicrotask(refreshPopup);return box;
 }
 const safeEnsure=()=>{try{ensure();}catch(_){}};
 m.on("style.load",safeEnsure);m.on("idle",()=>{if(!m.getLayer(FILL))safeEnsure();});
 root.veWindParcels={hit,isHit,popupContent,reset(){toggle.checked=false;applyVisibility();},legend:()=>token&&loaded&&toggle.checked?{id:"wind-parcels",title:TITLE,entries:Object.values(CATEGORIES).map(x=>({label:x.bg,background:x.color}))}:null};
 root.addEventListener("focus",()=>{if(token&&!document.hidden)reload();});
 // A back/forward-cached page must never resurrect an unlocked private session.
 root.addEventListener("pagehide",()=>{if(token)clearSession();});
 root.setInterval(()=>{if(token&&!document.hidden)reload();},180000);
 renderAuth();showLogin();return root.veWindParcels;
}
root.veWindParcelsMount=mount;
})(typeof window!=="undefined"?window:globalThis);
