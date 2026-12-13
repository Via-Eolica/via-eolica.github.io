/* Polygon area mode using existing draggable ruler pins. */
(function(){
"use strict";
function init(){
 const btn=document.getElementById("rulerbtn");
 const right=document.getElementById("rightui");
 if(!btn||!right||!window.wxRulerGet){setTimeout(init,250);return;}
 if(document.getElementById("veAreaWrap"))return;
 const wrap=document.createElement("span");wrap.id="veAreaWrap";
 const toggle=document.createElement("button");toggle.id="veAreaButton";toggle.type="button";toggle.className="pill";
 toggle.textContent="▱ m²";toggle.title="Измерване на площ / Measure area";
 toggle.setAttribute("aria-label","Измерване на площ");
 const info=document.createElement("div");info.id="veAreaReadout";info.hidden=true;info.setAttribute("role","status");
 wrap.append(toggle,info);btn.insertAdjacentElement("afterend",wrap);
 const m=(typeof map!=="undefined"&&map&&map.addSource)?map:window.map;
 if(!m)return;
 let active=false,signature="";
 const ids=["ve-area-fill","ve-area-edge"],sid="ve-area-polygon";
 const empty={type:"FeatureCollection",features:[]};
 function ensure(){
   if(!m.getSource(sid))m.addSource(sid,{type:"geojson",data:empty});
   if(!m.getLayer(ids[0]))m.addLayer({id:ids[0],type:"fill",source:sid,
     paint:{"fill-color":"#06b6d4","fill-opacity":0.2}});
   if(!m.getLayer(ids[1]))m.addLayer({id:ids[1],type:"line",source:sid,
     paint:{"line-color":"#0891b2","line-width":2}});
 }
 // Chamberlain-Duquette spherical polygon area (WGS84 mean Earth radius).
 function sqMeters(c){
   const R=6371008.8,k=Math.PI/180;let sum=0;
   for(let i=0;i<c.length;i++){
     const a=c[i],b=c[(i+1)%c.length];
     let dl=(b[0]-a[0])*k;
     if(dl>Math.PI)dl-=2*Math.PI;if(dl<-Math.PI)dl+=2*Math.PI;
     sum+=dl*(2+Math.sin(a[1]*k)+Math.sin(b[1]*k));
   }
   const area=Math.abs(sum)*R*R/2;
   return Math.min(area,4*Math.PI*R*R-area);
 }
 const nf=new Intl.NumberFormat("bg-BG",{maximumFractionDigits:2});
 function sync(){
   if(!active)return;
   const pts=window.wxRulerGet()||[],key=JSON.stringify(pts);
   if(signature===key&&m.getSource(sid))return;
   signature=key;try{
     ensure();
     m.getSource(sid).setData(pts.length<3?empty:{type:"FeatureCollection",features:[{
       type:"Feature",properties:{},geometry:{type:"Polygon",coordinates:[[...pts,pts[0]]]}}]});
     info.textContent=pts.length<3?"Площ: поставете поне 3 точки":
       "Площ: "+nf.format(sqMeters(pts))+" m² · "+nf.format(sqMeters(pts)/1000)+" дка · "+nf.format(sqMeters(pts)/10000)+" ha";
   }catch(e){console.warn("Area measurement",e);}
 }
 toggle.addEventListener("click",e=>{
   e.stopPropagation();active=!active;signature="";
   toggle.classList.toggle("on",active);info.hidden=!active;
   if(active&&!window.wxRulerOn)btn.click();
   if(!active&&m.getSource(sid))m.getSource(sid).setData(empty);
   sync();
 });
 m.on("render",sync);
 m.on("style.load",()=>{signature="";sync();});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
