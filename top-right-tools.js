/* Move the actual Tools section next to the language switch. */
(function(){
"use strict";
function init(){
 const right=document.getElementById("rightui"),lang=document.getElementById("langbtn"),panel=document.getElementById("panel");
 if(!right||!lang||!panel){setTimeout(init,250);return;}
 if(document.getElementById("veToolsWrap"))return;
 const heading=panel.querySelector('[data-i18n="secTools"]'),section=heading&&heading.closest(".psec");
 if(!section){setTimeout(init,250);return;}
 const wrap=document.createElement("div");wrap.id="veToolsWrap";
 const btn=document.createElement("button");btn.type="button";btn.id="veToolsButton";btn.className="pill";
 btn.setAttribute("aria-haspopup","true");btn.setAttribute("aria-expanded","false");
 const menu=document.createElement("div");menu.id="veToolsMenu";menu.hidden=true;
 // Remove the obsolete drone-zone Google Earth/KML export from Tools.
 const kml=section.querySelector('a[download],a[href$=".kml"]');
 if(kml)kml.remove();
 menu.append(section);wrap.append(btn,menu);lang.insertAdjacentElement("afterend",wrap);
 // Reset uses the existing page navigation to rebuild a clean 2D OSM view,
 // rather than merely hiding currently loaded MapLibre layers.
 const reset=section.querySelector("#rst");
 if(reset)reset.onclick=function(e){
   if(e)e.stopPropagation();
   try{localStorage.removeItem("settings");localStorage.removeItem("lang");}catch(_){}
   try{sessionStorage.removeItem("settings");}catch(_){}
   // Hide physical blocks immediately, before the page reload.
   // Covers maps whose PMTiles layer is already present in MapLibre.
   try{if(window.veResetPhysicalBlocks)window.veResetPhysicalBlocks();}catch(err){console.warn(err);}
   const physical=document.getElementById("vePhysicalEnabled");
   if(physical)physical.checked=false;
   try{
     const m=window.map||(typeof map!=="undefined"?map:null);
     for(const id of ["ve-physical-2025-fill","ve-physical-2025-line"]){
       if(m&&m.getLayer&&m.getLayer(id))m.setLayoutProperty(id,"visibility","none");
     }
   }catch(err){console.warn("Physical reset:",err);}
   const clean=location.origin+location.pathname;
   if(location.href===clean)location.reload();else location.replace(clean);
 };
 // Reuse the native theme buttons without duplicating their handlers.
 // Right-side order: language, theme choices, 2D/3D, Tools, map controls.
 const theme=panel.querySelector("#veThemePanel")||
   panel.querySelector('[data-i18n="secTheme"]')?.closest(".psec");
 const mode=right.querySelector(":scope > .seg");
 if(theme){
   theme.id="veThemePanel";
   theme.classList.add("ve-top-theme");
   const title=theme.querySelector('[data-i18n="secTheme"]');
   if(title)title.hidden=true;
   right.insertBefore(theme,mode||wrap);
 }
 if(mode)mode.insertAdjacentElement("afterend",wrap);
 const localize=()=>{
   const en=(document.documentElement.lang||"").toLowerCase().startsWith("en")||
     (typeof window.LANG==="string"&&window.LANG==="en");
   btn.textContent=en?"Tools ▾":"Инструменти ▾";
   btn.setAttribute("aria-label",en?"Tools":"Инструменти");
 };
 const close=()=>{menu.hidden=true;btn.setAttribute("aria-expanded","false");};
 btn.addEventListener("click",e=>{e.stopPropagation();menu.hidden=!menu.hidden;btn.setAttribute("aria-expanded",String(!menu.hidden));});
 document.addEventListener("pointerdown",e=>{if(!wrap.contains(e.target))close();});
 document.addEventListener("keydown",e=>{if(e.key==="Escape")close();});
 lang.addEventListener("click",()=>setTimeout(localize,0));
 new MutationObserver(localize).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
 localize();
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
