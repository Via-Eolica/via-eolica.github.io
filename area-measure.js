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
  menu.append(distance,area);
 // Relocate, rather than duplicate, the native ruler button and its icons.
 btn.parentNode.insertBefore(wrap,btn);wrap.append(btn,menu);
 btn.setAttribute("aria-haspopup","menu");
 btn.setAttribute("aria-expanded","false");
 const m=(typeof map!=="undefined"&&map&&map.addSource)?map:window.map;
 if(!m)return;
 let active=false,signature="",mode=null;
 window.wxAreaMode=false;
 let centerLabel=null,closingLabel=null;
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
 function hav(a,b){
   const R=6371008.8,k=Math.PI/180;
   const dLat=(b[1]-a[1])*k,dLon=(b[0]-a[0])*k;
   const x=Math.sin(dLat/2)**2+Math.cos(a[1]*k)*Math.cos(b[1]*k)*Math.sin(dLon/2)**2;
   return 2*R*Math.asin(Math.sqrt(Math.min(1,x)));
 }
 function lengthText(meters){return meters>=1000?(meters/1000).toLocaleString("bg-BG",{maximumFractionDigits:2})+" км":
    meters.toLocaleString("bg-BG",{maximumFractionDigits:1})+" м";}
 function inside(p,poly){
   let result=false;
   for(let i=0,j=poly.length-1;i<poly.length;j=i++){
     const a=poly[i],b=poly[j];
     if((a[1]>p[1])!==(b[1]>p[1]) &&
        p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])result=!result;
   }
   return result;
 }
 function polygonCenter(points){
   // Area-weighted centroid in Mercator screen coordinates.
   // If it falls outside a concave shape, locate an interior point instead.
   const projected=points.map(p=>m.project(p)),v=projected.map(p=>[p.x,p.y]);
   let twice=0,cx=0,cy=0;
   for(let i=0;i<v.length;i++){
     const a=v[i],b=v[(i+1)%v.length],cross=a[0]*b[1]-b[0]*a[1];
     twice+=cross;cx+=(a[0]+b[0])*cross;cy+=(a[1]+b[1])*cross;
   }
   const average=[v.reduce((x,p)=>x+p[0],0)/v.length,v.reduce((y,p)=>y+p[1],0)/v.length];
   let candidate=Math.abs(twice)>1e-6?[cx/(3*twice),cy/(3*twice)]:average;
   if(!inside(candidate,v)){
     // Search within bounds for a point well clear of the boundary.
     const xs=v.map(p=>p[0]),ys=v.map(p=>p[1]),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
     let best=null,score=-1;
     for(let iy=0;iy<=22;iy++)for(let ix=0;ix<=22;ix++){
       const p=[minX+(maxX-minX)*(ix+.5)/23,minY+(maxY-minY)*(iy+.5)/23];
       if(!inside(p,v))continue;
       let d2=Infinity;
       for(let j=0;j<v.length;j++){
         const a=v[j],b=v[(j+1)%v.length],dx=b[0]-a[0],dy=b[1]-a[1];
         const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
         d2=Math.min(d2,(p[0]-a[0]-t*dx)**2+(p[1]-a[1]-t*dy)**2);
       }
       if(d2>score){best=p;score=d2;}
     }
     candidate=best||average;
   }
   const result=m.unproject(candidate);return [result.lng,result.lat];
 }
 function clearLabels(){
   if(centerLabel){centerLabel.remove();centerLabel=null;}
   if(closingLabel){closingLabel.remove();closingLabel=null;}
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
     if(pts.length<3){clearLabels();return;}
     const value=sqMeters(pts),location=polygonCenter(pts);
     if(!centerLabel){
       const el=document.createElement("div");el.className="ve-area-center-label";
       centerLabel=new maplibregl.Marker({element:el,anchor:"center"}).setLngLat(location).addTo(m);
     }
     const el=centerLabel.getElement();el.replaceChildren();
     for(const line of [
       nf.format(value)+" m²",
       nf.format(value/1000)+" дка",
       nf.format(value/10000)+" ha"
     ]){
       const row=document.createElement("div");row.textContent=line;el.append(row);
     }
     centerLabel.setLngLat(location);
     if(!closingLabel){
       const label=document.createElement("div");label.className="rlbl ve-area-closing-label";
       closingLabel=new maplibregl.Marker({element:label,anchor:"bottom",offset:[0,-4]}).setLngLat(pts[0]).addTo(m);
     }
     closingLabel.getElement().textContent=lengthText(hav(pts[pts.length-1],pts[0]));
     closingLabel.setLngLat([(pts[pts.length-1][0]+pts[0][0])/2,(pts[pts.length-1][1]+pts[0][1])/2]);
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
     setRulerOn(false);mode=null;active=false;window.wxAreaMode=false;
   }else{
     // Start a fresh trace on mode changes. The upstream ruler owns draggable pins.
     window.wxAreaMode=next==="area";
     if(mode!==next&&window.wxRulerSet)window.wxRulerSet([]);
     mode=next;active=next==="area";setRulerOn(true);
   }
   signature="";
   btn.classList.toggle("on",Boolean(window.wxRulerOn));
   distance.setAttribute("aria-checked",String(mode==="distance"));
   area.setAttribute("aria-checked",String(mode==="area"));
   if(!active){clearLabels();if(m.getSource(sid))m.getSource(sid).setData(empty);}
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
     close();if(mode){mode=null;active=false;window.wxAreaMode=false;clearLabels();
       if(m.getSource(sid))m.getSource(sid).setData(empty);}
   }
 });
 // Keep state coherent if another native control turns the ruler off.
 m.on("click",()=>{if(mode&&!window.wxRulerOn){mode=null;active=false;window.wxAreaMode=false;clearLabels();}});
 m.on("render",sync);
 m.on("style.load",()=>{signature="";sync();});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init);else init();
})();
