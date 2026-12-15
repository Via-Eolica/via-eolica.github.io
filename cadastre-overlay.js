/* Original AGKK parcels; visual tiles are loaded only for the current view. */
(function(){
"use strict";
function mapRef(){try{return typeof map!=="undefined"?map:window.map;}catch(_){return window.map;}}
function init(){
 const m=mapRef(),panel=document.getElementById("panel"),data=window.veCadastreData;
 if(!m||!panel||!data){setTimeout(init,300);return;}
 if(document.getElementById("veCadastreEnabled"))return;
 const old=document.getElementById("cadPanel");if(old)old.remove();
 const root=document.createElement("section");root.id="cadPanel";root.className="psec";
 root.innerHTML='<details open><summary>КАДАСТЪР · АГКК</summary><label><input type="checkbox" id="veCadastreEnabled" disabled> Поземлени имоти</label>'+
  '<div class="flnote">Граници и кадастрални идентификатори. Приближи картата, за да видиш имотите.</div>'+
  '<label>Непрозрачност <input id="veCadastreOpacity" type="range" min="10" max="100" value="90"></label>'+
  '<div id="veCadastreStatus" role="status" aria-live="polite">Проверка на кадастралните данни…</div>'+
  '<button type="button" id="veCadastreRetry" hidden>Провери отново</button>'+
  '<a href="https://kais.cadastre.bg/bg/OpenData" target="_blank" rel="noopener">Източник: АГКК · Отворени данни</a></details>';
 panel.append(root);
 const cb=document.getElementById("veCadastreEnabled"),status=document.getElementById("veCadastreStatus"),
       opacity=document.getElementById("veCadastreOpacity"),retry=document.getElementById("veCadastreRetry");
 let manifest=null,protocol=null,active=new Set(),loadFailure=false;
 function note(){
   if(!cb.checked){status.textContent="Кадастралните данни са готови.";return;}
   if(loadFailure)return;
   if(m.getZoom()<11){status.textContent="Приближи картата за границите на имотите.";return;}
   const waiting=[...active].some(i=>m.getSource("ve-kais-"+i)&&!m.isSourceLoaded("ve-kais-"+i));
   status.textContent=waiting?"Зареждане на кадастралните имоти…":active.size?"Кадастралните имоти са заредени.":"В този изглед няма кадастрални имоти.";
 }
 function popup(e){
   const feature=e.features?.[0];if(!feature)return;
   const div=document.createElement("div"),heading=document.createElement("strong");
   heading.textContent="Поземлен имот";div.append(heading);
   for(const [key,title] of [["cadnum","Идентификатор"],["oldident","Стар идентификатор"],["ekatte","ЕКАТТЕ"],["AREA","Площ по източника (m²)"],["purptype","Предназначение"],["usetype","Начин на ползване"]]){
     const value=feature.properties?.[key];if(value===undefined||value===null||value==="")continue;
     const row=document.createElement("div");row.textContent=title+": "+String(value);div.append(row);
   }
   new maplibregl.Popup({maxWidth:"340px"}).setLngLat(e.lngLat).setDOMContent(div).addTo(m);
 }
 function remove(i){
   m.off("click","ve-kais-"+i+"-fill",popup);
   for(const suffix of ["-line","-fill"]){const id="ve-kais-"+i+suffix;if(m.getLayer(id))m.removeLayer(id);}
   if(m.getSource("ve-kais-"+i))m.removeSource("ve-kais-"+i);
   active.delete(i);
 }
 function sync(){
   if(!manifest||!m.getStyle()?.layers)return;
   const b=m.getBounds(),box=[b.getWest(),b.getSouth(),b.getEast(),b.getNorth()];
   const wanted=new Set();
   if(cb.checked&&m.getZoom()>=11)manifest.tiles.forEach((f,i)=>{if(data.overlap(box,f.bbox))wanted.add(i);});
   for(const i of [...active])if(!wanted.has(i))remove(i);
   try{
     if(wanted.size&&!protocol){
       if(!window.pmtiles)throw Error("Картата още зарежда. Опитай отново.");
       protocol=window.veSharedPMTilesProtocol||(window.veSharedPMTilesProtocol=new pmtiles.Protocol());
       maplibregl.addProtocol("pmtiles",protocol.tile);
     }
     for(const i of wanted){
       const id="ve-kais-"+i,f=manifest.tiles[i];
       if(!m.getSource(id)){
         protocol.add(new pmtiles.PMTiles(f.url));
         m.addSource(id,{type:"vector",url:"pmtiles://"+f.url,attribution:"АГКК / КАИС — Отворени данни · Via Eolica"});
         m.addLayer({id:id+"-fill",type:"fill",source:id,"source-layer":"cadastral_parcels",minzoom:11,
           paint:{"fill-color":"#d68b53","fill-opacity":0.05*Number(opacity.value)/100}});
         m.addLayer({id:id+"-line",type:"line",source:id,"source-layer":"cadastral_parcels",minzoom:11,
           paint:{"line-color":"#9a4e26","line-opacity":Number(opacity.value)/100,
             "line-width":["interpolate",["linear"],["zoom"],11,0.3,15,1.1]}});
         m.on("click",id+"-fill",popup);
       }
       active.add(i);
     }
     note();
   }catch(e){status.textContent="Кадастърът не се зареди: "+e.message;retry.hidden=false;}
 }
 async function prepare(){
   status.textContent="Проверка на кадастралните данни…";retry.hidden=true;loadFailure=false;
   try{manifest=await data.manifest();cb.disabled=false;cb.dispatchEvent(new Event("change",{bubbles:true}));note();if(cb.checked)sync();}
   catch(e){status.textContent=e.message;retry.hidden=false;}
 }
 cb.addEventListener("change",()=>{loadFailure=false;status.textContent="Зареждане на кадастралните имоти…";sync();});
 opacity.oninput=()=>{for(const i of active){
   if(m.getLayer("ve-kais-"+i+"-line"))m.setPaintProperty("ve-kais-"+i+"-line","line-opacity",Number(opacity.value)/100);
   if(m.getLayer("ve-kais-"+i+"-fill"))m.setPaintProperty("ve-kais-"+i+"-fill","fill-opacity",0.05*Number(opacity.value)/100);
 }};
 retry.onclick=()=>{for(const i of [...active])remove(i);prepare();};
 m.on("moveend",sync);m.on("idle",()=>{if(manifest){sync();note();}});
 m.on("style.load",()=>{for(const i of active)m.off("click","ve-kais-"+i+"-fill",popup);active.clear();sync();});
 m.on("error",e=>{if(cb.checked&&e.sourceId?.startsWith("ve-kais-")){loadFailure=true;status.textContent="Имотите не се заредиха. Провери връзката и опитай отново.";retry.hidden=false;}});
 prepare();
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
