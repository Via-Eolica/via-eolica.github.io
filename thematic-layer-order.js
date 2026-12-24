/* Via Eolica thematic layering and consistent left-menu order.
   Boundary strokes of Natura 2000 and protected territories always topmost;
   wind parks and ESO follow, then the remaining thematic fills.
   No layers/sources are deleted; existing visibility and filters are retained. */
(function(){
"use strict";
const BOUNDARIES=["wxnat-line","wxnat-t-line","wxnat-t-part","wxnat-t-ban"];
function topLayers(ids){
 const high=[...ids.filter(id=>/^ve-eso-/.test(id)),...ids.filter(id=>/^ve-wind-(?:existing|ghost|demolished)-turbines(?:-styled)?$/.test(id)),...ids.filter(id=>/^ve-wind-projects-turbines(?:-styled)?$/.test(id))];
 if(ids.includes("ve-wind-turbines-3d"))high.push("ve-wind-turbines-3d");
 // Draw the existing native line layers, not a second copy: retain
 // independent SPA/SCI filters, dashed restrictions and visibility.
 return [...high,...BOUNDARIES.filter(id=>ids.includes(id))];
}
if(typeof module==="object"&&module.exports){module.exports={topLayers};return;}
function getMap(){
 try{if(typeof map!=="undefined"&&map&&map.getStyle)return map;}catch(_){}
 return window.map?.getStyle?window.map:null;
}
function panelSections(){
 const panel=document.getElementById("panel");
 if(!panel)return null;
 const existingWind=panel.querySelector(":scope > #veWindExistingPanel");
 const inactiveWind=panel.querySelector(":scope > #veWindInactivePanel");
 const windParks=panel.querySelector(":scope > #veWindProjectsPanel");
 const eso=panel.querySelector(":scope > #veEsoPanel");
 const theme=panel.querySelector(":scope > #veThemePanel");
 const grid=panel.querySelector(":scope > #veGridPanel");
 const natura=panel.querySelector(":scope > #veNaturaPanel");
 const protectedAreas=panel.querySelector(":scope > #veProtectedPanel");
 const priority=panel.querySelector(":scope > #mosvPanel");
 const water=panel.querySelector(":scope > #veJicaPanel");
 const physical=panel.querySelector(":scope > #vePhysicalPanel");
 return {panel,nodes:[existingWind,inactiveWind,windParks,eso,theme,grid,natura,protectedAreas,priority,water,physical]};
}
function alignMenu(){
 const found=panelSections();if(!found)return;
 const {panel,nodes}=found;
 const header=panel.querySelector(":scope > .phead");
 if(!header)return;
 let cursor=header;
 for(const node of nodes){
   if(!node)continue;
   if(cursor.nextElementSibling!==node)panel.insertBefore(node,cursor.nextElementSibling);
   cursor=node;
 }
}
let map=null, scheduled=false, busy=false;
function layerIds(){
 return map.getLayersOrder?.()??map.getStyle().layers.map(layer=>layer.id);
}
function orderMap(){
 if(!map?.getStyle?.()||busy)return;
 const ids=layerIds();
 if(!ids.length)return;
 const isExistingWind=id=>/^ve-wind-(?:existing|ghost|demolished)-turbines(?:-styled)?$/.test(id);
 const isProjectWind=id=>/^ve-wind-projects-turbines(?:-styled)?$/.test(id);
 const modelId="ve-wind-turbines-3d";
 const isWind=id=>isExistingWind(id)||isProjectWind(id)||id===modelId;
 const isEso=id=>/^ve-eso-/.test(id);
 // Place the physical and JICA overlays BELOW the priority zones and
 // below the native Natura/Protected-area layers. Do not disturb electrical
 // grid 3D meshes, symbol layers or base maps.
 const physical=ids.filter(id=>/^ve-physical-2025-(fill|line)$/.test(id));
 const jica=ids.filter(id=>/^ve-jica-/.test(id));
 const priority=ids.filter(id=>/^mosv-priority-(fill|line)$/.test(id));
 const nature=ids.filter(id=>/^wxnat-(?:t-|birdhatch|fill|hatch|line)/.test(id));
 const power=ids.filter(id=>/^(?:obs-|via-power-mesh)/.test(id));
 // When Nature is off its layers may not yet exist. Use the nearest
 // available higher-priority group as the anchor, so priority always
 // stays above JICA and JICA above physical blocks even in that case.
 const firstNature=nature.find(id=>map.getLayer(id));
 const firstPriority=priority.find(id=>map.getLayer(id));
 const firstWater=jica.find(id=>map.getLayer(id));
 const anchor=firstNature||firstPriority||firstWater;
 if(!anchor&&!topLayers(ids).length)return;
 const overlays=firstNature?[...physical,...jica,...priority]:
   firstPriority?[...physical,...jica]:[...physical];
 busy=true;
 try{
   // map.moveLayer changes the display order, so only move when necessary.
   // Preserve original relative ordering inside each thematic group.
   if(anchor){
     let next=anchor;
     for(let i=overlays.length-1;i>=0;i--){
       const id=overlays[i];
       if(!map.getLayer(id))continue;
       const current=layerIds();
       if(current[current.indexOf(id)+1]!==next)map.moveLayer(id,next);
       next=id;
     }
   }
   // The style array is bottom-to-top. Keep wind/ESO and native protected
   // strokes in a single stable suffix, with the strokes after all rasters,
   // fills, symbols and the 3D models. Avoid repeated conflicting moves.
   const current=layerIds();
   const high=topLayers(current);
   if(high.length){
     const top=current.slice(-high.length);
     if(high.some((id,index)=>id!==top[index])){
       for(const id of high)map.moveLayer(id);
     }
   }
 }catch(e){console.warn("Via Eolica layer ordering:",e);}
 finally{busy=false;}
}
function schedule(){
 if(scheduled)return;
 scheduled=true;
 setTimeout(()=>{scheduled=false;alignMenu();orderMap();},80);
}
function init(){
 map=getMap();
 if(!document.getElementById("panel")||!map){setTimeout(init,300);return;}
 alignMenu();
 const panel=document.getElementById("panel");
 const observer=new MutationObserver(schedule);
 observer.observe(panel,{childList:true});
 map.on("styledata",schedule);
 map.on("style.load",schedule);
 map.on("load",schedule);
 schedule();
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);
else init();
})();

