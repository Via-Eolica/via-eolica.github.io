/* Solar position per NOAA GML fractional-year equations, UTC and longitude.
   https://gml.noaa.gov/grad/solcalc/solareqns.PDF
   Visual lighting, not a certified shadow-flicker assessment. */
(function(root){
"use strict";
const RAD=Math.PI/180,DAY=86400000;
function sunPosition(date,lng,lat){
 const year=date.getUTCFullYear(),start=Date.UTC(year,0,1),days=(Date.UTC(year+1,0,1)-start)/DAY;
 const gamma=2*Math.PI/days*((date.getTime()-start)/DAY-.5);
 const eq=229.18*(.000075+.001868*Math.cos(gamma)-.032077*Math.sin(gamma)-.014615*Math.cos(2*gamma)-.040849*Math.sin(2*gamma));
 const decl=.006918-.399912*Math.cos(gamma)+.070257*Math.sin(gamma)-.006758*Math.cos(2*gamma)+.000907*Math.sin(2*gamma)-.002697*Math.cos(3*gamma)+.00148*Math.sin(3*gamma);
 const utc=date.getUTCHours()*60+date.getUTCMinutes()+date.getUTCSeconds()/60;
 const hour=((utc+eq+4*lng)%1440+1440)%1440*RAD/4-Math.PI;
 const phi=lat*RAD,east=-Math.cos(decl)*Math.sin(hour);
 const north=Math.cos(phi)*Math.sin(decl)-Math.sin(phi)*Math.cos(decl)*Math.cos(hour);
 const up=Math.sin(phi)*Math.sin(decl)+Math.cos(phi)*Math.cos(decl)*Math.cos(hour);
 return {east,south:-north,up,azimuth:(Math.atan2(east,north)/RAD+360)%360,elevation:Math.asin(Math.max(-1,Math.min(1,up)))/RAD};
}
// Project a 3D point along sunlight onto the locally fitted terrain plane.
// Coordinates in the map's east/south/up axis convention.
function shadowProjection(sun,gx=0,gy=0){
 const {east:x,south:y,up:z}=sun,d=z-gx*x-gy*y;
 if(z<=0||d<.035)return null;
 return [1+x*gx/d,x*gy/d,-x/d,y*gx/d,1+y*gy/d,-y/d,z*gx/d,z*gy/d,1-z/d];
}
function theme(){
 try{return typeof ST!=="undefined"?ST.get("theme","system"):"system";}catch(e){return "system";}
}
function state(map,date=new Date()){
 const c=map.getCenter(),sun=sunPosition(date,c.lng,c.lat),mode=theme();
 return {sun,night:mode==="dark"||(mode!=="light"&&sun.elevation<-.833),mode,minute:Math.floor(date.getTime()/60000)};
}
const api={sunPosition,shadowProjection,state};
if(typeof module!=="undefined"&&module.exports)module.exports=api;
else root.veSolarScene=api;
})(typeof window!=="undefined"?window:globalThis);
