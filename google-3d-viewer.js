/* Isolated test viewer. The only external map script is Google's official API,
   loaded after user submission. No key is persisted or placed in the page URL. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const camera=window.veGoogle3dCamera;
  const view=camera.fromSearch(location.search);
  const en=new URLSearchParams(location.search).get('lang')==='en';
  const tr=(bg,english)=>en?english:bg;
  const strings={
    subtitle:'Aerial view · test',setupTitle:'Test Google 3D',
    setupText:'Google’s original satellite 3D view loads only after you enter your own API key. Via Eolica layers remain in the original map.',
    keyLabel:'Personal Maps Demo Key',start:'Load Google 3D',getKey:'Get a free demo key from Google ↗',
    keyNote:'Demo keys are for individual prototyping only. The key is never saved in the repository, page address or browser storage; it is sent only to Google on load. Do not use another person’s key or a billing-enabled key for this test.',
    flight:'Aerial view',overhead:'Overhead',reference:'Balgarevo',retry:'Reload test',
    serviceNote:'Separate test viewer · Via Eolica layers are not shown'
  };
  if(en){document.documentElement.lang='en';Object.entries(strings).forEach(([id,value])=>$(id).textContent=value);$('controls').setAttribute('aria-label','Camera');}
  $('coordinates').textContent=tr('Начална точка: ','Starting point: ')+view.lat.toFixed(7)+', '+view.lng.toFixed(7);
  let globe,library,failed=false,initialFlight=false,timeout;
  function status(message){$('status').hidden=!message;$('status').textContent=message||'';}
  function failure(message){
    failed=true;clearTimeout(timeout);status(message);$('retry').hidden=false;
    $('controls').hidden=true;$('start').disabled=true;$('apiKey').disabled=true;
  }
  const genericError=()=>tr('Google 3D не се зареди. Провери демо ключа, квотата, достъпа и интернет връзката.','Google 3D could not load. Check the demo key, quota, access and internet connection.');
  // Official loader: key goes directly to maps.googleapis.com. Never log the key.
  function loadGoogle(key){return new Promise((resolve,reject)=>{
    const url=new URL('https://maps.googleapis.com/maps/api/js');
    for(const [k,v] of Object.entries({key,v:'beta',loading:'async',libraries:'maps3d',language:en?'en':'bg',callback:'veGoogle3dReady'}))url.searchParams.set(k,v);
    window.veGoogle3dReady=()=>resolve();
    window.gm_authFailure=()=>{failure(tr('Google отказа достъп. Провери ключа и разрешенията му.','Google denied access. Check the key and its restrictions.'));reject(new Error('authentication'));};
    const script=document.createElement('script');script.async=true;script.src=url.href;
    script.onerror=()=>reject(new Error('API load failed'));
    document.head.appendChild(script);
  });}
  function relativeFlight(target,duration=700){
    if(!globe||failed)return;
    const {center,range,tilt,heading}=camera.options(target);
    const endCamera={center,range,tilt,heading};
    if(target.alt===undefined && library.AltitudeMode?.RELATIVE_TO_GROUND){
      endCamera.center={lat:target.lat,lng:target.lng,altitude:0};
      endCamera.altitudeMode=library.AltitudeMode.RELATIVE_TO_GROUND;
    }
    if(typeof globe.flyCameraTo==='function')globe.flyCameraTo({endCamera,durationMillis:duration});
    else {globe.center=center;globe.range=range;globe.tilt=tilt;globe.heading=heading;}
  }
  async function start(key){
    $('start').disabled=true;$('apiKey').disabled=true;$('apiKey').value='';
    status(tr('Зареждане на Google 3D…','Loading Google 3D…'));
    timeout=setTimeout(()=>failure(tr('Google 3D не отговори навреме. Опитай отново с демо ключа.','Google 3D did not respond in time. Retry with your demo key.')),45000);
    try{
      await loadGoogle(key);
      key='';
      if(failed)return;
      library=await google.maps.importLibrary('maps3d');
      if(failed)return;
      const {Map3DElement}=library;
      globe=new Map3DElement(camera.options(view));
      globe.addEventListener('gmp-error',()=>failure(genericError()));
      globe.addEventListener('gmp-steadychange',e=>{
        if(failed||!e.isSteady)return;
        if(!initialFlight){
          initialFlight=true;
          // In 2D the original map often has no DEM sample. Let Google position
          // its target on its own ground rather than assuming sea-level height.
          if(view.alt===undefined&&library.AltitudeMode?.RELATIVE_TO_GROUND)relativeFlight(view,0);
        }
        clearTimeout(timeout);status('');
      });
      $('googleMap').replaceChildren(globe);$('googleMap').hidden=false;$('setup').hidden=true;$('controls').hidden=false;
      // Loading can be slow on mobile; an explicit error/retry is shown rather
      // than falsely reporting a rendered map if no steady event ever arrives.
    }catch(_){if(!failed)failure(genericError());}
  }
  $('keyForm').addEventListener('submit',e=>{
    e.preventDefault();if($('start').disabled)return;
    const key=$('apiKey').value.trim();
    if(!/^[A-Za-z0-9_-]{20,160}$/.test(key)){status(tr('Въведи валиден API ключ от Google.','Enter a valid Google API key.'));return;}
    void start(key);
  });
  $('retry').addEventListener('click',()=>location.reload());
  $('flight').addEventListener('click',()=>{
    if(!globe||failed)return;
    const c=globe.center;
    if(c){relativeFlight({lat:c.lat,lng:c.lng,range:Math.min(8000,Math.max(300,globe.range||1100)),tilt:82,heading:globe.heading||0});}
  });
  $('overhead').addEventListener('click',()=>{if(globe&&!failed)globe.tilt=0;});
  $('reference').addEventListener('click',()=>relativeFlight(camera.reference));
})();
