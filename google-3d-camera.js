/* Via Eolica – independent Google Maps 3D camera handoff. No Google API calls here. */
(function (root) {
  'use strict';
  // Match the native map's country view when opened without a camera handoff.
  const defaultView = Object.freeze({lat:42.75,lng:25.3,range:600000,tilt:55,heading:0});
  const clamp = (n,lo,hi) => Math.min(hi,Math.max(lo,n));
  const finite = value => value !== null && value !== '' && Number.isFinite(Number(value));
  const num = (value,fallback,lo,hi) => finite(value) ? clamp(Number(value),lo,hi) : fallback;
  const heading = value => finite(value) ? ((Number(value)%360)+360)%360 : 0;
  function fromMap(map) {
    const center=map.getCenter(), zoom=map.getZoom(), pitch=map.getPitch();
    const lat=num(center.lat,defaultView.lat,-85,85), lng=((Number(center.lng)+180)%360+360)%360-180;
    const height=map.getContainer().clientHeight || 720;
    // MapLibre uses 512 px world tiles. Calculate the approximate center-to-eye distance.
    const metersPerPixel=40075016.68557849*Math.cos(lat*Math.PI/180)/(512*Math.pow(2,zoom));
    const focal=map.transform?.cameraToCenterDistance || height*.5/Math.tan(36.87*Math.PI/360);
    const source3d=pitch>5;
    const view={lat,lng,range:num(metersPerPixel*focal,defaultView.range,60,20000000),
      tilt:source3d?num(pitch,defaultView.tilt,0,85):70, heading:heading(map.getBearing())};
    // A pitched source view may have a loaded elevation sample. Do not invent one.
    try { if(map.getTerrain?.()) {
      const elevation=map.queryTerrainElevation?.(center);
      if(finite(elevation))view.alt=num(elevation,0,-500,9000);
    }} catch (_) {}
    return view;
  }
  function fromSearch(search) {
    const p=new URLSearchParams(search);
    const out={lat:num(p.get('lat'),defaultView.lat,-85,85),lng:num(p.get('lng'),defaultView.lng,-180,180),
      range:num(p.get('range'),defaultView.range,60,20000000),tilt:num(p.get('tilt'),defaultView.tilt,0,85),heading:heading(p.get('heading'))};
    if(finite(p.get('alt')))out.alt=num(p.get('alt'),0,-500,9000);
    return out;
  }
  function toURL(view,base,lang) {
    const url=new URL('google-3d.html',base);
    for (const key of ['lat','lng','range','tilt','heading','alt']) {
      if(finite(view[key]))url.searchParams.set(key,Number(view[key]).toFixed(key==='lat'||key==='lng'?7:2));
    }
    if(lang==='en')url.searchParams.set('lang','en');
    return url;
  }
  function options(view) {
    const center={lat:view.lat,lng:view.lng};
    if(finite(view.alt)) center.altitude=view.alt;
    return {center,range:view.range,tilt:view.tilt,heading:view.heading,mode:'SATELLITE',maxTilt:85};
  }
  const api={defaultView,fromMap,fromSearch,toURL,options};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.veGoogle3dCamera=api;
  if(typeof document==='undefined')return;
  const link=document.getElementById('veGoogle3dLaunch');
  if(!link)return;
  const refresh=()=>{
    try {
      if(root.map)link.href=toURL(fromMap(root.map),root.location.href,document.documentElement.lang).href;
    } catch (_) { /* The national default view is still available. */ }
  };
  // Use native link navigation in a new tab; preserve all existing map/layer state.
  ['pointerdown','focus','click','auxclick','contextmenu'].forEach(event=>link.addEventListener(event,refresh));
  refresh();
})(typeof window==='undefined'?globalThis:window);
