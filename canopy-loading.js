 
(function(){
"use strict";
function init(){
 const panel=document.getElementById("panel");
 if(!panel){setTimeout(init,250);return;}
 const toast=document.createElement("div");
 toast.id="veChmLoadingNotice";toast.setAttribute("role","status");toast.setAttribute("aria-live","polite");
 toast.style.cssText="position:fixed;top:76px;left:50%;transform:translateX(-50%);z-index:9999;max-width:85vw;padding:9px 13px;border-radius:8px;background:#fff;color:#163d28;box-shadow:0 2px 12px #0004;font:13px system-ui;display:none;pointer-events:none";
 document.body.append(toast);
 function sync(){
   const status=document.getElementById("veChmStatus")?.textContent||"";
   const enabled=document.getElementById("veChmToggle")?.checked;
   const loading=enabled&&/зареждане|loading/i.test(status);
   toast.style.display=loading?"block":"none";
   if(loading){
     toast.textContent=/3D/.test(status)?"◌ Зареждане на 3D растителността…":"◌ Зареждане на растителността…";
     const stack=document.getElementById("veGISLoadNotices");
     if(stack&&toast.parentElement!==stack){stack.append(toast);Object.assign(toast.style,{position:"static",top:"auto",left:"auto",transform:"none",maxWidth:"100%",width:"100%",boxSizing:"border-box"});}
     if(!stack)toast.style.top="76px";
   }
 }
 new MutationObserver(sync).observe(panel,{childList:true,subtree:true,characterData:true});
 panel.addEventListener("change",sync);sync();
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();

