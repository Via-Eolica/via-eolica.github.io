/* Via Eolica — publicly visible, owner-edited wind-development parcel layer.
 * Original verified geometry only. The private source is edited by its owner;
 * public visitors read an independently synchronized mirror. Credentials stay in page memory. */
(function(root){
"use strict";
const REPO="ladenspark-beep/Via-Eolica",PUBLIC_REPO="Via-Eolica/via-eolica.github.io",BRANCH="wind-parcels-data",FILE="wind-development-parcels.geojson";
const OWNER="ladenspark-beep",API="https://api.github.com",SOURCE="ve-wind-parcels",FILL=SOURCE+"-fill",LINE=SOURCE+"-line",MAX_BYTES=15*1024*1024,SELECTION=SOURCE+"-selection",SELECT_FILL=SELECTION+"-fill",SELECT_LINE=SELECTION+"-line",MAX_BOX=5000,PUBLIC_REFRESH_MS=90000;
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
// All selected IDs are compared against the latest canonical file and replaced in
// one operation. A conflict on ANY selected ID prevents the entire batch.
function replaceMany(c,changes){
 if(!Array.isArray(changes)||!changes.length)throw new ParcelError("invalid");
 const current=new Map(c.features.map(f=>[f.properties.cadnum,f])),seen=new Set();
 for(const {id,expected,record} of changes){
  if(!validID(id)||seen.has(id)||typeof expected!=="string"||(record!==null&&(!validRecord(record)||record.properties.cadnum!==id)))throw new ParcelError("invalid");
  seen.add(id);if(signature(current.get(id))!==expected)throw new ParcelError("changed");
 }
 for(const {id,record} of changes){if(record)current.set(id,record);else current.delete(id);}
 return {type:"FeatureCollection",features:[...current.values()].sort((a,b)=>a.properties.cadnum.localeCompare(b.properties.cadnum,"en"))};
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
  if(!r.ok){
   if(r.status===429||r.status===403&&r.headers.get("x-ratelimit-remaining")==="0")throw new ParcelError("rate",r.status,stage);
   throw new ParcelError(r.status===409?"conflict":r.status===401||r.status===403||r.status===404?"permission":"network",r.status,stage);
  }return r;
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
  // Check private Contents:write with an already-existing,
  // content-addressed empty GeoJSON blob; no file, branch or commit changes.
  const probe=await (await request(API+"/repos/"+REPO+"/git/blobs",token,{stage:"authorize",method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({content:'{"type":"FeatureCollection","features":[]}\n',encoding:"utf-8"})})).json();
  if(probe.sha!=="66b7952b5620e1b78e0b4962e73e13f1151f6918")throw new ParcelError("network",0,"authorize");
  const result=await read(token);return result;
 }
 async function saveMany(token,changes){
  if(!token)throw new ParcelError("permission");
  for(let attempt=0;attempt<2;attempt++){
   const latest=await read(token),collection=replaceMany(latest.collection,changes);
   const content=encode(JSON.stringify(collection)+"\n");
   if(JSON.stringify(collection)===JSON.stringify(latest.collection))return latest;
   try{
    const r=await request(path,token,{stage:"write",method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({branch:BRANCH,sha:latest.sha,message:changes.length===1?(changes[0].record?"Classify parcel ":"Remove classification for ")+changes[0].id:"Update "+changes.length+" selected parcel classifications",content})});
    const result=await r.json();if(!/^[a-f0-9]{40}$/.test(result.content?.sha||""))throw new ParcelError("network");
    return {sha:result.content.sha,collection};
   }catch(e){if(e.code!=="conflict"||attempt)throw e;}
  }
 }
 return {read,unlock,save:(token,id,expected,record)=>saveMany(token,[{id,expected,record}]),saveMany};
}
// Public reads use no credential, and resolve the current branch commit first.
 // Immutable commit URLs avoid stale branch-CDN content and unnecessary
 // multi-megabyte downloads when no edits have occurred.
function publicReader(fetcher){
 const raw=ref=>"https://raw.githubusercontent.com/"+PUBLIC_REPO+"/"+ref+"/"+FILE;
 const options={cache:"no-store",credentials:"omit",redirect:"error"};
 async function download(ref){
  const r=await fetcher(raw(ref),options);
  if(!r.ok)throw new ParcelError("network",r.status);
  const text=await r.text();if(new TextEncoder().encode(text).length>MAX_BYTES)throw new ParcelError("size");
  return validateCollection(JSON.parse(text));
 }
 async function read(knownCommit=null,hasSnapshot=false){
  let commit;
  try{
   const r=await fetcher(API+"/repos/"+PUBLIC_REPO+"/git/ref/heads/"+BRANCH,{...options,headers:{Accept:"application/vnd.github+json"}});
   if(!r.ok)throw new ParcelError("network",r.status);
   commit=(await r.json()).object?.sha;
   if(!/^[a-f0-9]{40}$/.test(commit||""))throw new ParcelError("invalid");
  }catch(e){
   // First-load fallback during anonymous API rate limits. Never replace a
   // already-verified snapshot with a potentially cached branch URL.
   if(hasSnapshot)throw e;
   return {commit:null,collection:await download(BRANCH),fallback:true};
  }
  if(commit===knownCommit)return null;
  return {commit,collection:await download(commit),fallback:false};
 }
 return {read};
}
if(typeof module==="object"&&module.exports){module.exports={CATEGORIES,validGeometry,makeRecord,validateCollection,replace,replaceMany,at,signature,remote,publicReader,encode,decode,BRANCH,FILE,OWNER,REPO,PUBLIC_REPO,MAX_BYTES};return;}
const MSG={
 invalid:"Невалидни данни в слоя. Записването е спряно.",
 geometry:"Липсва проверена оригинална геометрия на имота.",
 network:"Слоят временно не е достъпен. Опитайте отново.",
 permission:"Няма разрешение за достъп или ключът е изтекъл.",
 token:"Използвайте ограничен GitHub ключ (fine-grained token).",
 classic:"Classic ключът не се приема, защото може да даде достъп до други хранилища. Използвайте fine-grained ключ.",
 expired:"GitHub отхвърли ключа (HTTP 401). Проверете дали е копиран целият и дали е валиден.",
 identityDenied:"GitHub отказа проверката на профила (HTTP 403). Проверете ключа и акаунта си.",
 missingRepo:"GitHub не намира слоя (HTTP 404). Изберете Resource owner: ladenspark-beep и хранилище Via-Eolica.",
 readDenied:"GitHub отказа четене (HTTP 403). Проверете дали ключът е за ladenspark-beep/Via-Eolica с Contents: Read and write.",
 writeDenied:"GitHub отказа запис. Ключът трябва да е за ladenspark-beep/Via-Eolica с Contents: Read and write. Избраните имоти не са записани.",
 authorizeDenied:"Ключът няма право за запис в ladenspark-beep/Via-Eolica. Проверете разрешението Contents: Read and write.",
 rate:"Достигнат е временен лимит на GitHub. Изчакайте и опитайте отново.",
 unconfirmed:"Записът не е потвърден. Проверете слоя и опитайте отново.",
 owner:"Ключът не е на собственика на Via Eolica.",
 changed:"Имотът е променен от друго устройство. Последните данни са заредени; изберете отново.",
 conflict:"Едновременен запис. Опитайте отново.",
 size:"Достигнат е лимитът на файла. Не е записано нищо.",
 boxInactive:"Включете кадастралния слой и изберете видимите класове.",
 boxZoom:"Приближете до оригиналните кадастрални граници за правоъгълна селекция.",
 boxLoading:"Изчакайте зареждането на оригиналните кадастрални имоти.",
 boxEmpty:"В правоъгълника няма видими кадастрални имоти.",
 boxTooMany:"Прекалено много имоти за един запис. Начертайте по-малък правоъгълник.",
 boxChanged:"Кадастралният изглед е променен. Направете нова селекция."

};
const node=(tag,text)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;};
// Public UI has no password field, editor controls, selection or write path.
function mountPublic(m,host){
 if(root.veWindParcels)return root.veWindParcels;
 let collection=blank(),commit=null,loaded=false,loading=false,lastAttempt=0;
 const reader=publicReader((...args)=>root.fetch(...args));
 const section=node("section");section.className="psec";section.id="veWindParcelsPanel";
 const details=node("details");details.append(node("summary",TITLE));section.append(details);
 const toggle=node("input");toggle.type="checkbox";toggle.id="veWindParcelsToggle";toggle.checked=true;
 const label=node("label");label.style.cssText="display:flex;align-items:center;gap:6px;margin:6px 0";label.append(toggle,node("span","Покажи класифицираните имоти"));details.append(label);
 const legend=node("div");legend.style.cssText="display:grid;gap:5px;margin:8px 0";
 for(const info of Object.values(CATEGORIES)){const row=node("div"),sw=node("span");row.style.cssText="display:flex;align-items:center;gap:6px";sw.style.cssText="display:inline-block;width:15px;height:12px;flex-shrink:0;border:1px solid "+info.color+";background:"+info.color;sw.setAttribute("aria-hidden","true");row.append(sw,node("span",info.bg));legend.append(row);}
 const status=node("small");status.setAttribute("role","status");status.style.display="block";
 const note=node("small","Ръчно въведен статус във Via Eolica — не е официален атрибут на кадастъра.");note.style.display="block";details.append(legend,status,note);host.append(section);
 function applyVisibility(){
  for(const id of [FILL,LINE])if(m.getLayer(id))m.setLayoutProperty(id,"visibility",loaded&&toggle.checked?"visible":"none");
  root.veRefreshMapLegend?.();
 }
 function ensure(){
  if(!loaded)return;
  if(!m.getSource(SOURCE))m.addSource(SOURCE,{type:"geojson",data:collection,tolerance:0,maxzoom:18,attribution:"Via Eolica · АГКК / КАИС"});
  const paint=["match",["get","wind_status"],...Object.entries(CATEGORIES).flatMap(([k,v])=>[k,v.color]),"#808080"];
  const before=m.getStyle()?.layers?.find(l=>l.id.startsWith("wxnat-")||l.id.startsWith("ve-wind-")&&!l.id.startsWith(SOURCE)||l.type==="symbol")?.id;
  if(!m.getLayer(FILL))m.addLayer({id:FILL,type:"fill",source:SOURCE,layout:{visibility:"none"},paint:{"fill-color":paint,"fill-opacity":0.55}},before);
  if(!m.getLayer(LINE))m.addLayer({id:LINE,type:"line",source:SOURCE,layout:{visibility:"none"},paint:{"line-color":paint,"line-width":["interpolate",["linear"],["zoom"],0,0.5,12,1.3,18,2.2]}},before);
  applyVisibility();
 }
 async function reload(force=false){
  if(!toggle.checked||loading||(!force&&Date.now()-lastAttempt<30000))return;
  loading=true;lastAttempt=Date.now();if(!loaded)status.textContent="Зареждане на публичния слой…";
  try{
   const result=await reader.read(commit,loaded);
   if(result){collection=result.collection;commit=result.commit;loaded=true;try{ensure();m.getSource(SOURCE)?.setData(collection);}catch(_){}
    for(const popup of document.querySelectorAll(".ve-wind-parcels-public-popup")){const record=at(collection,popup.dataset.cadnum);if(record)popup.lastElementChild.textContent=CATEGORIES[record.properties.wind_status].bg;else popup.remove();}}
   status.textContent=result?.fallback?"Показани са последните достъпни данни.":"";
   root.veRefreshMapLegend?.();
  }catch(e){status.textContent=loaded?"Обновяването е временно недостъпно. Показани са последните заредени данни.":"Публичният слой временно не е достъпен.";}
  finally{loading=false;}
 }
 toggle.onchange=()=>{try{ensure();applyVisibility();}catch(_){}if(toggle.checked)reload(true);};
 const safeEnsure=()=>{try{ensure();}catch(_){}};
 m.on("style.load",safeEnsure);m.on("idle",()=>{if(!m.getLayer(FILL))safeEnsure();});
 root.veWindParcels={
  editor:false,
  hit(point){if(!loaded||!toggle.checked||!m.getLayer(FILL))return null;try{return m.queryRenderedFeatures(point,{layers:[FILL]})[0]||null;}catch(_){return null;}},
  isHit:f=>loaded&&toggle.checked&&(f?.layer?.id===FILL||f?.source===SOURCE),
  popupContent(id){if(!loaded||!toggle.checked)return null;const f=at(collection,id);if(!f)return null;const box=node("div");box.className="ve-wind-parcels-public-popup";box.dataset.cadnum=id;box.style.cssText="display:grid;gap:6px;border-top:1px solid #8885;margin:8px 0;padding-top:8px";box.append(node("strong","Статус във Via Eolica"),node("span",CATEGORIES[f.properties.wind_status].bg));return box;},
  reset(){toggle.checked=false;applyVisibility();},
  legend:()=>loaded&&toggle.checked?{id:"wind-parcels",title:TITLE,entries:Object.values(CATEGORIES).map(x=>({label:x.bg,background:x.color}))}:null
 };
 root.addEventListener("focus",()=>{if(!document.hidden)reload();});
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)reload();});
 root.setInterval(()=>{if(!document.hidden)reload();},PUBLIC_REFRESH_MS);
 reload(true);return root.veWindParcels;
}
function mount(m,host){
 // The private route opens the owner editor; public visitors have read-only access.
 if(new URLSearchParams(root.location.search).get("private")!=="1")return mountPublic(m,host);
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
 const syncStatus=node("small");syncStatus.setAttribute("role","status");syncStatus.style.cssText="display:block;margin:5px 0";details.append(syncStatus);
 const note=node("small","Ръчно въведен статус във Via Eolica — не е официален атрибут на кадастъра.");note.style.display="block";details.append(note);
 const buttons=node("div");buttons.style.cssText="display:flex;flex-wrap:wrap;gap:5px;margin:8px 0";
 const lockButton=node("button","Заключи редактирането");lockButton.type="button";
 const boxButton=node("button","Селекция с правоъгълник");boxButton.type="button";boxButton.id="veWindBoxSelect";buttons.append(boxButton,lockButton);
 details.append(buttons);
 // Login lives outside the layer panel: even a visitor who discovers the private
 // link sees neither the private layer nor its legend, count or cadastral status.
 const modal=node("div");modal.id="vePrivateParcelLogin";modal.style.cssText="position:fixed;inset:0;z-index:2200;background:#0007;display:grid;place-items:center;padding:12px;box-sizing:border-box";
 const auth=node("section");auth.setAttribute("role","dialog");auth.setAttribute("aria-modal","true");auth.setAttribute("aria-label","Личен достъп");auth.style.cssText="background:var(--glass-bg,#fff);color:var(--fg,#17252d);border:1px solid var(--border,#bbb);border-radius:16px;box-shadow:0 6px 26px #0004;width:min(420px,100%);box-sizing:border-box;padding:16px;display:grid;gap:10px";
 const help=node("small","В GitHub изберете Resource owner: ladenspark-beep → Only select repositories → Via-Eolica. Разрешение Contents: Read and write. Ключът остава само в паметта на страницата.");
 const warning=node("small","Използвайте кратък срок и не споделяйте ключа.");warning.style.display="block";
 const href=node("a","Създай ограничен GitHub ключ");href.href="https://github.com/settings/personal-access-tokens/new?name=Via-Eolica+parcel+editor&target_name=ladenspark-beep&expires_in=30&contents=write";href.target="_blank";href.rel="noopener noreferrer";
 const password=node("input");password.type="password";password.autocomplete="off";password.spellcheck=false;password.placeholder="Ограничен GitHub ключ";password.setAttribute("aria-label","Ограничен GitHub ключ");password.style.cssText="width:100%;box-sizing:border-box";
 const unlockButton=node("button","Отключи редактирането"),cancelButton=node("button","Към публичната карта");unlockButton.type=cancelButton.type="button";
 const loginStatus=node("div");loginStatus.setAttribute("role","status");loginStatus.setAttribute("aria-live","assertive");loginStatus.style.cssText="font-size:13px;font-weight:600;overflow-wrap:anywhere";
 auth.append(node("strong","Личен достъп"),help,warning,href,password,loginStatus,unlockButton,cancelButton);modal.append(auth);document.body.append(modal);
 function showLogin(){modal.hidden=false;modal.style.display="grid";password.focus();}
 function renderAuth(){unlockButton.disabled=authBusy;cancelButton.disabled=authBusy;lockButton.disabled=saving;boxButton.disabled=!token||!loaded||saving||authBusy;}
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
   if(e.stage==="authorize")return MSG.authorizeDenied;
   if(e.stage==="write")return MSG.writeDenied;
   if(e.status===404)return MSG.missingRepo;
   if(e.status===403)return MSG.readDenied;
  }
  if(e?.code==="network"&&e?.stage==="write")return MSG.unconfirmed;
  return MSG[e?.code]||MSG.network;
 }
 const expired=e=>e?.code==="permission"&&e.status===401;
 function clearSession(message){
  ++generation;token="";password.value="";collection=blank();sha=null;loaded=false;toggle.checked=false;
  cancelBox();
  // Do not retain classified geometries in the map or any popup after logout.
  try{for(const id of [LINE,FILL])if(m.getLayer(id))m.removeLayer(id);if(m.getSource(SOURCE))m.removeSource(SOURCE);}catch(_){try{m.getSource(SOURCE)?.setData(blank());for(const id of [FILL,LINE])if(m.getLayer(id))m.setLayoutProperty(id,"visibility","none");}catch(__){}}
  section.remove();listeners.clear();root.dispatchEvent(new Event("ve-private-layer-locked"));
  document.querySelectorAll(".ve-wind-parcels-popup").forEach(el=>el.remove());
  root.veRefreshMapLegend?.();loginStatus.textContent=message||"Редактирането е заключено.";loginStatus.style.borderLeft=message?"3px solid #e35d55":"";loginStatus.style.padding=message?"6px 8px":"";showLogin();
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
 let syncBusy=false,lastSyncCheck=0;
 async function checkPublication(force=false){
  if(!token||!sha||syncBusy||(!force&&Date.now()-lastSyncCheck<30000))return;
  const expected=sha;syncBusy=true;lastSyncCheck=Date.now();
  try{const response=await root.fetch(API+"/repos/"+PUBLIC_REPO+"/contents/"+FILE+"?ref="+BRANCH,{cache:"no-store",credentials:"omit",redirect:"error",headers:{Accept:"application/vnd.github.object+json"}});
   if(!response.ok)throw new Error();const published=(await response.json()).sha;if(token&&sha===expected)syncStatus.textContent=published===expected?"Публичното копие е обновено.":"Промените очакват публично обновяване.";
  }catch(_){if(token&&sha===expected)syncStatus.textContent="Публичното обновяване не е потвърдено.";}
  finally{syncBusy=false;}
 }
 function setData(result){
  if(!token)return;
  const changed=sha!==result.sha;collection=result.collection;sha=result.sha||null;loaded=true;
  if(changed){syncStatus.textContent="Публичното обновяване не е потвърдено.";checkPublication(true);}
  try{ensure();m.getSource(SOURCE)?.setData(collection);}catch(_){/* style load will restore */}
  emit();
 }
 async function reload(){
  if(!token||loading||saving||authBusy)return;loading=true;const gen=++generation,authToken=token;
  try{
   const result=await service.read(authToken);
   if(gen===generation&&token===authToken){setData(result);say("Личният слой е обновен.");}
  }catch(e){if(gen===generation&&token===authToken){if(expired(e))clearSession(errorText(e));else say(errorText(e));}}
  finally{loading=false;}
 }
 toggle.onchange=()=>{if(!token||!loaded)return;try{ensure();}catch(_){}applyVisibility();if(toggle.checked)reload();};
 unlockButton.onclick=async()=>{
  if(authBusy||saving)return;const candidate=password.value.trim();password.value="";authBusy=true;++generation;renderAuth();loginStatus.style.borderLeft="";loginStatus.style.padding="";loginStatus.textContent="Проверка на правото за запис…";
  try{
   const result=await service.unlock(candidate);token=candidate;setData(result);
   toggle.checked=true;applyVisibility();section.hidden=false;section.style.display="";host.append(section);
   modal.hidden=true;modal.style.display="none";loginStatus.textContent="";say("Правото за запис в личния слой е потвърдено.");
   setTimeout(openLayerMenu,0);
  }catch(e){clearSession(errorText(e));}
  finally{authBusy=false;renderAuth();emit();}
 };
 password.addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();unlockButton.click();}});
 lockButton.onclick=()=>{if(!saving)clearSession();};
 // One-shot drag on the map canvas, not on menus or other controls. Selected
 // rendered IDs are highlighted until the user confirms a common status.
 let boxSelector=null,drag=null,boxItems=[],boxExpected=new Map(),boxResult=null;
 function clearPreview(){
  try{for(const id of [SELECT_LINE,SELECT_FILL])if(m.getLayer(id))m.removeLayer(id);if(m.getSource(SELECTION))m.removeSource(SELECTION);}catch(_){try{m.getSource(SELECTION)?.setData(blank());}catch(__){}}
 }
 function stopDrag(){
  if(!drag)return;
  const overlay=drag.overlay;drag=null;overlay.remove();boxButton.textContent="Селекция с правоъгълник";
 }
 function cancelBox(message){
  stopDrag();boxItems=[];boxExpected.clear();boxResult?.remove();boxResult=null;clearPreview();
  if(message&&token)say(message);
 }
 function invalidateBoxSelection(){
  if(drag||boxItems.length)cancelBox(MSG.boxChanged);
 }
 function highlight(items){
  const features=items.map(({exact})=>({type:"Feature",geometry:exact.geometry,properties:{}}));
  m.addSource(SELECTION,{type:"geojson",data:{type:"FeatureCollection",features},tolerance:0,maxzoom:18});
  m.addLayer({id:SELECT_FILL,type:"fill",source:SELECTION,paint:{"fill-color":"#ffdb42","fill-opacity":0.22}});
  m.addLayer({id:SELECT_LINE,type:"line",source:SELECTION,paint:{"line-color":"#ffdb42","line-width":3}});
 }
 function showBoxResult(items){
  if(!items.length){say(MSG.boxEmpty);return;}
  if(items.length>MAX_BOX){say(MSG.boxTooMany);return;}
  // Validate every exact original BEFORE showing a batch confirmation.
  const current=new Map(collection.features.map(f=>[f.properties.cadnum,f]));const seen=new Set();
  for(const item of items){
   if(seen.has(item.id)||item.exact?.properties?.cadnum!==item.id||!validGeometry(item.exact.geometry)||!validID(item.id)||!/^[a-f0-9]{40}$/.test(item.revision))throw new ParcelError("geometry");
   seen.add(item.id);boxExpected.set(item.id,current.get(item.id)||null);
  }
  boxItems=items;highlight(items);
  const panel=node("section");boxResult=panel;panel.id="veWindBoxResult";panel.setAttribute("role","dialog");panel.setAttribute("aria-label","Избрани кадастрални имоти");
  panel.style.cssText="position:fixed;z-index:2100;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%);width:min(360px,calc(100% - 32px));background:var(--glass-bg,#fff);color:var(--fg,#17252d);border:1px solid var(--border,#bbb);border-radius:12px;padding:12px;box-sizing:border-box;box-shadow:0 3px 20px #0005;display:grid;gap:8px";
  const count=node("strong",String(items.length)+" · Избрани кадастрални имоти");
  const select=node("select");select.id="veWindBoxStatus";select.setAttribute("aria-label","Статус във Via Eolica");select.style.width="100%";
  const prompt=node("option","Изберете общ статус");prompt.value="";prompt.disabled=true;select.append(prompt);
  for(const [key,info] of Object.entries(CATEGORIES)){const opt=node("option",info.bg);opt.value=key;select.append(opt);}
  const unset=node("option","Без класификация");unset.value="remove";select.append(unset);select.value="";
  const actions=node("div");actions.style.cssText="display:flex;gap:6px;flex-wrap:wrap";
  const saveButton=node("button","Запази в личния слой"),cancel=node("button","Отказ");saveButton.type=cancel.type="button";saveButton.disabled=true;actions.append(saveButton,cancel);
  const feedback=node("small");feedback.setAttribute("role","status");panel.append(count,select,actions,feedback);document.body.append(panel);
  select.onchange=()=>{saveButton.disabled=!select.value||saving;};
  cancel.onclick=()=>cancelBox();
  saveButton.onclick=async()=>{
   if(!token||!loaded||saving||!boxItems.length||!select.value)return;
   const code=boxSelector?.ready();if(code){cancelBox(MSG[code]);return;}
   const category=select.value;
   if(category==="remove"&&!root.confirm(root.veI18n?.translate("Да се премахне класификацията на избраните имоти?")||"Да се премахне класификацията на избраните имоти?"))return;
   const authToken=token,now=new Date().toISOString(),changes=[];
   try{
    for(const {id,exact,admin,revision} of boxItems){
     const prior=boxExpected.get(id)||null;
     const record=category==="remove"?null:prior?.properties.wind_status===category&&prior.properties.source_revision===revision&&JSON.stringify(prior.geometry)===JSON.stringify(exact.geometry)?prior:makeRecord(exact,category,admin,revision,now);
     changes.push({id,expected:signature(prior),record});
    }
   }catch(e){cancelBox(errorText(e));return;}
   saving=true;++generation;renderAuth();emit();select.disabled=saveButton.disabled=cancel.disabled=true;feedback.textContent="Записване в личния слой…";say("Записване в личния слой…");
   try{
    const result=await service.saveMany(authToken,changes);if(token!==authToken)return;
    setData(result);cancelBox();toggle.checked=true;applyVisibility();say("Избраните имоти са записани в личния слой.");
   }catch(e){
    if(token!==authToken)return;
    if(expired(e))clearSession(errorText(e));
    else{
     if(e.code==="changed"||e.code==="conflict"){try{setData(await service.read(authToken));}catch(err){if(expired(err))clearSession(errorText(err));}cancelBox(errorText(e));}
     if(token){say(errorText(e));feedback.textContent=errorText(e);}
    }
   }finally{saving=false;renderAuth();emit();if(panel.isConnected){select.disabled=cancel.disabled=false;saveButton.disabled=!select.value;}}
  };
 }
 function startBox(){
  if(!token||!loaded||saving||authBusy)return;
  if(drag){cancelBox();return;}
  cancelBox();
  const code=boxSelector?.ready()||(!boxSelector?"boxLoading":null);
  if(code){say(MSG[code]);return;}
  if(root.wxRulerOn||root.wxAreaMode){say("Изключете инструмента за измерване преди селекцията.");return;}
  const canvas=m.getCanvas?.()||m.getCanvasContainer?.(),container=m.getContainer?.()||m.getCanvasContainer?.();
  if(!canvas||!container){say(MSG.boxLoading);return;}
  boxSelector.closePopup?.();
  const overlay=node("div"),rect=node("div");overlay.id="veWindBoxOverlay";
  const cb=canvas.getBoundingClientRect(),mb=container.getBoundingClientRect();
  if(!cb.width||!cb.height){say(MSG.boxLoading);return;}
  overlay.style.cssText="position:absolute;left:"+(cb.left-mb.left)+"px;top:"+(cb.top-mb.top)+"px;width:"+cb.width+"px;height:"+cb.height+"px;z-index:1;cursor:crosshair;touch-action:none;user-select:none";
  rect.style.cssText="position:absolute;display:none;border:2px solid #ffdb42;background:#ffdb4233;box-sizing:border-box;pointer-events:none";
  overlay.append(rect);container.append(overlay);drag={overlay,start:null,pointer:null};boxButton.textContent="Отказ от селекцията";
  say("Начертайте правоъгълник с натиснат ляв бутон на мишката.");
  const pos=e=>{const b=canvas.getBoundingClientRect();return [Math.max(0,Math.min(b.width,e.clientX-b.left)),Math.max(0,Math.min(b.height,e.clientY-b.top))];};
  const bounds=(a,b)=>[[Math.min(a[0],b[0]),Math.min(a[1],b[1])],[Math.max(a[0],b[0]),Math.max(a[1],b[1])]];
  const stop=e=>{e.preventDefault();e.stopPropagation();};
  overlay.addEventListener("pointerdown",e=>{stop(e);if(!drag||e.button!==0||drag.start)return;drag.start=pos(e);drag.pointer=e.pointerId;overlay.setPointerCapture(e.pointerId);});
  overlay.addEventListener("pointermove",e=>{stop(e);if(!drag?.start||drag.pointer!==e.pointerId)return;const [a,b]=bounds(drag.start,pos(e));rect.style.display="block";rect.style.left=a[0]+"px";rect.style.top=a[1]+"px";rect.style.width=(b[0]-a[0])+"px";rect.style.height=(b[1]-a[1])+"px";});
  overlay.addEventListener("pointerup",e=>{
   stop(e);if(!drag?.start||drag.pointer!==e.pointerId)return;
   const [a,b]=bounds(drag.start,pos(e));
   if(b[0]-a[0]<4||b[1]-a[1]<4){drag.start=null;rect.style.display="none";return;}
   try{
    const selected=boxSelector.select([a,b]);
    // Keep the overlay until the synthesized click has been swallowed.
    const active=drag;drag.start=null;setTimeout(()=>{if(drag!==active)return;stopDrag();try{showBoxResult(selected);}catch(err){cancelBox(errorText(err));}},0);
   }catch(err){cancelBox(errorText(err));}
  });
  for(const name of ["click","dblclick","mousedown","mouseup","touchstart","touchmove","touchend","contextmenu","wheel"])overlay.addEventListener(name,stop,{passive:false});
  overlay.addEventListener("pointercancel",()=>cancelBox());
 }
 boxButton.onclick=startBox;
 root.addEventListener("keydown",e=>{if(e.key==="Escape"&&(drag||boxItems.length)){e.preventDefault();cancelBox();}});
 m.on("movestart",invalidateBoxSelection);m.on("resize",invalidateBoxSelection);m.on("style.load",invalidateBoxSelection);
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
   else if(!loaded)feedback.textContent="Слоят още не е зареден.";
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
    if(expired(e))clearSession(errorText(e));
    else{if(e.code==="changed"||e.code==="conflict"){try{setData(await service.read(authToken));}catch(err){if(expired(err))clearSession(errorText(err));}}
    say(errorText(e));feedback.textContent=errorText(e);}
   }finally{saving=false;renderAuth();emit();}
  };
  listeners.add(refreshPopup);queueMicrotask(refreshPopup);return box;
 }
 const safeEnsure=()=>{try{ensure();}catch(_){}};
 m.on("style.load",safeEnsure);m.on("idle",()=>{if(!m.getLayer(FILL))safeEnsure();});
 root.veWindParcels={editor:true,hit,isHit,popupContent,setBoxSelector(selector){boxSelector=selector;},invalidateBoxSelection,isBoxSelecting:()=>!!drag,reset(){cancelBox();toggle.checked=false;applyVisibility();},legend:()=>token&&loaded&&toggle.checked?{id:"wind-parcels",title:TITLE,entries:Object.values(CATEGORIES).map(x=>({label:x.bg,background:x.color}))}:null};
 root.addEventListener("focus",()=>{if(token&&!document.hidden)reload();});
 // A back/forward-cached page must never resurrect an unlocked private session.
 root.addEventListener("pagehide",()=>{if(token)clearSession();});
 root.setInterval(()=>{if(token&&!document.hidden)reload();},180000);
 root.setInterval(()=>{if(token&&!document.hidden)checkPublication();},30000);
 renderAuth();showLogin();return root.veWindParcels;
}
root.veWindParcelsMount=mount;
})(typeof window!=="undefined"?window:globalThis);
