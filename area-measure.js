/* Polygon area mode using existing draggable ruler pins. */
(function(){
"use strict";
function init(){
 const btn=document.getElementById("rulerbtn");
 const right=document.getElementById("rightui");
 if(!btn||!right||!window.wxRulerGet){setTimeout(init,250);return;}
 if(document.getElementById("veAreaWrap"))return;
 const wrap=document.createElement("span");wrap.id="veAreaWrap";
 const menu=document.createElement("div");menu.id="veMeasureMenu";menu.hidden=true;
 menu.setAttribute("role","menu");menu.setAttribute("aria-label","Измерване");
 const distance=document.createElement("button");distance.type="button";distance.id="veDistanceChoice";
 distance.setAttribute("role","menuitemradio");distance.textContent="📏 Разстояние";
 const area=document.createElement("button");area.type="button";area.id="veAreaChoice";
 area.setAttribute("role","menuitemradio");area.textContent="▱ Площ";
 const info=document.createElement("div");info.id="veAreaReadout";info.hidden=true;info.setAttribute("role","status");
 menu.append(distance,area);
 // Relocate, rather than duplicate, the native ruler button and its icons.
 btn.parentNode.insertBefore(wrap,btn);wrap.append(btn,menu,info);
 btn.setAttribute("aria-haspopup","menu");
 btn.setAttribute("aria-expanded","false");
 const m=(typeof map!=="undefined"&&map&&map.addSource)?map:window.map;
 if(!m)return;
 let active=false,signature="",mode=null;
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
 // The original button click handler remains the authoritative activation path.
 const nativeClick=btn.onclick;
 function setRulerOn(on){
   if(Boolean(window.wxRulerOn)===on)return;
   if(typeof nativeClick==="function")nativeClick.call(btn,{stopPropagation(){}});
 }
 function close(){menu.hidden=true;btn.setAttribute("aria-expanded","false");}
 function switchMode(next){
   const same=mode===next&&Boolean(window.wxRulerOn);
   if(same){
     setRulerOn(false);mode=null;active=false;
   }else{
     // Start a fresh trace on mode changes. The upstream ruler owns draggable pins.
     if(mode!==next&&window.wxRulerSet)window.wxRulerSet([]);
     mode=next;active=next==="area";setRulerOn(true);
   }
   signature="";
   btn.classList.toggle("on",Boolean(window.wxRulerOn));
   distance.setAttribute("aria-checked",String(mode==="distance"));
   area.setAttribute("aria-checked",String(mode==="area"));
   info.hidden=!active;
   if(!active&&m.getSource(sid))m.getSource(sid).setData(empty);
   close();sync();
 }
 btn.onclick=function(e){
   if(e&&e.stopPropagation)e.stopPropagation();
   menu.hidden=!menu.hidden;
   btn.setAttribute("aria-expanded",String(!menu.hidden));
 };
 distance.addEventListener("click",e=>{e.stopPropagation();switchMode("distance");});
 area.addEventListener("click",e=>{e.stopPropagation();switchMode("area");});
 document.addEventListener("pointerdown",e=>{if(!wrap.contains(e.target))close();});
 document.addEventListener("keydown",e=>{
   if(e.key==="Escape"){
     close();if(mode){mode=null;active=false;info.hidden=true;
       if(m.getSource(sid))m.getSource(sid).setData(empty);}
   }
 });
 // Keep state coherent if another native control turns the ruler off.
 m.on("click",()=>{if(mode&&!window.wxRulerOn){mode=null;active=false;info.hidden=true;}});
 m.on("render",sync);
 m.on("style.load",()=>{signature="";sync();});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
