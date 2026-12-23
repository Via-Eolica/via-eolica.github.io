/* Standard MapLibre navigation. This file only finalizes 2D/3D mode switches.
   Never intercept pointer, wheel, keyboard or touch input; never override zoomTo. */
(function(){
"use strict";
const NORMAL_MAX=80;
function finalizeMode(map,mode,fitRegion){
 // Terrain mode can retain a pending transform until moveend. Commit the
 // native pitch cap once on a mode change, not during any user gesture.
 map.setCenterClampedToGround?.(true);
 if(mode==="3d")map.setMaxBounds(null);
 if(typeof fitRegion==="function")fitRegion();
 map.setMaxPitch(mode==="2d"?0:NORMAL_MAX);
 map.jumpTo({pitch:mode==="2d"?0:Math.min(NORMAL_MAX,map.getPitch())});
}
if(typeof module==="object"&&module.exports){module.exports={NORMAL_MAX,finalizeMode};return;}
const map=window.map,oldMode=window.wxSetMode;
if(!map||typeof oldMode!=="function")return;
window.wxSetMode=function(mode){
 const previous=window.wxMode;
 const result=oldMode.apply(this,arguments);
 if(previous!==mode&&window.wxMode===mode)finalizeMode(map,mode,window.wxFitRegion);
 return result;
};
})();
