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
 menu.append(section);wrap.append(btn,menu);lang.insertAdjacentElement("afterend",wrap);
 // Relocate the original theme selector and its bound handlers above Tools.
 const theme=panel.querySelector("#veThemePanel")||
   panel.querySelector('[data-i18n="secTheme"]')?.closest(".psec");
 if(theme){
   theme.id="veThemePanel";
   theme.classList.add("ve-top-theme");
   right.insertBefore(theme,wrap);
 }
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
