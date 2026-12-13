/* Via Eolica — independent kade.si topographic WMS overlays.
   Unlike mutually exclusive basemaps, these are persistent raster overlays
   above orthophoto and below thematic/vector layers. */
(function(){
"use strict";
const WMS="https://via-eolica-wms.ladenspark-efe.workers.dev/";
const CFG=[
 {id:"bgtopovj",title:"BGtopoVJ",name:"BGtopoVJ-raster-v3.00",opacity:55},
 {id:"etk5000",title:"ЕТК 1:5000",name:"ETK-1-5000",opacity:55}
];
const state=new Map(CFG.map(c=>[c.id,{enabled:false,opacity:c.opacity}]));
let map=null,observer=null,menuWrap=false;
function getMap(){
 try{if(typeof window.map!=="undefined"&&window.map?.addSource)return window.map;}catch(_){}
 try{if(typeof globalThis.map!=="undefined"&&globalThis.map?.addSource)return globalThis.map;}catch(_){}
 return null;
}
function layerId(c){return "ve-topo-overlay-"+c.id;}
function tilesFor(c){
 return WMS+"?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap"+
   "&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256"+
   "&FORMAT=image/png&STYLES=&LAYERS="+encodeURIComponent(c.name);
}
function insertBefore(){
 // Orthophoto and all basemaps live below the Bulgarian border.
 // Inserting here keeps overlay rasters above orthophoto while preserving
 // borders, buildings, and other thematic layers above these rasters.
 return map.getLayer("bg-danube")?"bg-danube":
        map.getLayer("bg-land")?"bg-land":undefined;
}
function ensureLayer(c){
 const id=layerId(c),s=state.get(c.id);
 if(!map.getSource(id)){
   map.addSource(id,{
     type:"raster",tileSize:256,tiles:[tilesFor(c)],
     attribution:'<a href="https://kade.si/" target="_blank" rel="noopener">kade.si WMS</a>'
   });
 }
 if(!map.getLayer(id)){
   map.addLayer({id,type:"raster",source:id,
     layout:{visibility:s.enabled?"visible":"none"},
     paint:{"raster-opacity":s.opacity/100}},insertBefore());
 }
 // Restore position after an ortho basemap is created or the style changes.
 if(insertBefore())map.moveLayer(id,insertBefore());
 map.setPaintProperty(id,"raster-opacity",s.opacity/100);
 map.setLayoutProperty(id,"visibility",s.enabled?"visible":"none");
}
function sync(){
 if(!map||!map.getStyle())return;
 for(const c of CFG){
   const s=state.get(c.id),id=layerId(c);
   if(s.enabled){
     try{ensureLayer(c);}catch(e){console.warn("Via Eolica topo overlay:",c.title,e);}
   }else if(map.getLayer(id)){
     map.setLayoutProperty(id,"visibility","none");
   }
 }
}
function createControls(menu){
 if(menu.querySelector("#veTopoOverlays"))return;
 // Retire these two from the mutually exclusive basemap picker, replacing
 // them with independent overlay switches in the same kade.si menu.
 for(const id of ["kade_0","kade_1"]){
   menu.querySelectorAll('.bmopt[data-bm="'+id+'"]').forEach(el=>el.remove());
 }
 const host=menu.querySelector("#kadesub")||menu;
 const root=document.createElement("section");root.id="veTopoOverlays";
 root.style.cssText="padding:8px 11px 9px;border-bottom:1px solid #9995;font:12px/1.45 system-ui,sans-serif";
 const heading=document.createElement("div");heading.textContent="Топографски слоеве над ортофото";
 heading.style.cssText="font-weight:700;margin-bottom:5px";
 root.append(heading);
 const note=document.createElement("div");note.textContent="Може да се включват заедно с всяко ортофото. Прозрачността е независима.";
 note.style.cssText="font-size:11px;opacity:.78;margin-bottom:6px";
 root.append(note);
 for(const c of CFG){
   const s=state.get(c.id);
   const item=document.createElement("div");
   item.style.cssText="margin:5px 0 9px;padding:4px 0";
   const row=document.createElement("label");
   row.style.cssText="display:flex;align-items:center;gap:6px;cursor:pointer;font-weight:600";
   const cb=document.createElement("input");cb.type="checkbox";cb.checked=s.enabled;cb.dataset.topo=c.id;
   const title=document.createElement("span");title.textContent=c.title;
   row.append(cb,title);item.append(row);
   const opacityRow=document.createElement("label");opacityRow.style.cssText="display:flex;gap:6px;align-items:center;margin:5px 0 0 18px;font-size:11px";
   const name=document.createElement("span");name.textContent="Непрозрачност";
   const slider=document.createElement("input");slider.type="range";slider.min="0";slider.max="100";slider.step="5";
   slider.value=String(s.opacity);slider.dataset.topoOpacity=c.id;
   slider.style.cssText="min-width:40px;width:95px;flex:1;cursor:pointer";
   const value=document.createElement("output");value.textContent=s.opacity+"%";value.style.cssText="min-width:36px;text-align:right";
   opacityRow.append(name,slider,value);item.append(opacityRow);
   cb.addEventListener("change",()=>{
     s.enabled=cb.checked;
     slider.disabled=false;
     sync();
   });
   slider.addEventListener("input",()=>{
     s.opacity=Number(slider.value);
     value.textContent=s.opacity+"%";
     if(map?.getLayer(layerId(c)))map.setPaintProperty(layerId(c),"raster-opacity",s.opacity/100);
   });
   root.append(item);
 }
 const first=host.querySelector(".bmopt");
 if(first)host.insertBefore(root,first);
 else host.append(root);
}
function attachMenu(){
 const menu=document.getElementById("bmpanel");
 if(!menu)return;
 createControls(menu);
 // Basemap menu is rebuilt on UI language changes; restore the controls
 // and their switch values after every reconstruction.
 if(!menuWrap && typeof window.wxBuildBasemapMenu==="function"){
   const original=window.wxBuildBasemapMenu;
   window.wxBuildBasemapMenu=function(){
     const result=original.apply(this,arguments);
     createControls(menu);
     return result;
   };
   menuWrap=true;
 }
 if(!observer){
   observer=new MutationObserver(()=>{
     if(menu.querySelector("#veTopoOverlays"))return;
     createControls(menu);
   });
   observer.observe(menu,{childList:true});
 }
}
function start(){
 map=getMap();
 if(!map){setTimeout(start,400);return;}
 attachMenu();
 // Keep overlays active if the base orthophoto is changed.
 // The existing basemap function does not include these overlays in BM_ALL.
 if(typeof window.wxApplyBasemap==="function"&&!window.wxApplyBasemap.__veTopoWrapped){
   const original=window.wxApplyBasemap;
   const wrapped=function(){
     const result=original.apply(this,arguments);
     if(map.isStyleLoaded())sync();
     return result;
   };
   wrapped.__veTopoWrapped=true;
   window.wxApplyBasemap=wrapped;
 }
 map.on("style.load",sync);
 map.on("load",sync);
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start);
else start();
})();