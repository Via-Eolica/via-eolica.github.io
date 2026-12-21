/* Sunny panorama beneath the transparent MapLibre horizon. */
(function(){
"use strict";
const map=window.map;
if(!map)return;
const ground="ve-sky-ground";

const backdrop=document.createElement("div");
backdrop.id="veSunnySky";
backdrop.hidden=true;
backdrop.setAttribute("aria-hidden","true");
Object.assign(backdrop.style,{
  position:"absolute",
  inset:"0",
  pointerEvents:"none",
  background:"#a7cbe3 url('assets/sky-sunny.webp') center top / max(100%, 110vh) auto no-repeat"
});
map.getContainer().prepend(backdrop);

function syncSky(){
  const enabled=window.wxMode==="3d"&&Boolean(map.getTerrain());
  backdrop.hidden=!enabled;
  const groundExists=Boolean(map.getLayer(ground));
  if(enabled&&!groundExists){
    // Keep terrain opaque while aerial or street-map tiles are being fetched.
    map.addLayer({id:ground,type:"background",paint:{"background-color":"#c3d0c7"}},
      map.getLayersOrder()[0]);
  }else if(!enabled&&groundExists){
    map.removeLayer(ground);
  }
}
map.on("terrain",syncSky);
map.on("style.load",syncSky);
map.once("load",syncSky);
syncSky();
})();
