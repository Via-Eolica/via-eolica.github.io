/* Move the existing information/sources link into the bottom-right ⓘ attribution panel. */
(function(){
"use strict";
function init(){
  const panel=document.getElementById("panel");
  if(!panel){setTimeout(init,250);return;}
  const footer=panel.querySelector(".pfoot");
  const link=footer&&footer.querySelector('a[data-i18n="moreinfo"]');
  if(!link)return;
  // Preserve the actual link, href, translation hooks and original click behaviour.
  const linkHolder=document.createElement("span");
  linkHolder.className="ve-attribution-moreinfo";
  linkHolder.append(link);
  footer.remove();
  function attach(){
    const inner=document.querySelector(".maplibregl-ctrl-attrib-inner");
    if(inner&&linkHolder.parentNode!==inner)inner.append(linkHolder);
  }
  attach();
  let attempts=0;
  const timer=setInterval(()=>{attach();if(++attempts>=30)clearInterval(timer);},500);
  // Controls can be reconstructed when the map style changes.
  try{
    if(typeof map!=="undefined"&&map&&map.on)map.on("style.load",attach);
  }catch(_){}
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);
else init();
})();
