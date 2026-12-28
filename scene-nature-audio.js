/* Field recordings and wind-farm ambience: see assets/nature-audio/sources.json for sources and licenses. */
(function(){
"use strict";
const tracks={
 day:{id:"alauda-arvensis-field",version:"filtered-v2",bg:"Поле с полски чучулиги и вятърен парк",en:"Field with Eurasian skylarks and wind farm",latin:"Alauda arvensis"},
 night:{id:"gryllus-campestris-field",version:"park-v1",bg:"Тиха нощ с полски щурци и вятърен парк",en:"Quiet night with common field crickets and wind farm",latin:"Gryllus campestris"}
};
function modeOf(root){
 if(root.wxMode!=="3d"||!root.map||!root.veSolarScene)return null;
 try{return root.veSolarScene.state(root.map).night?"night":"day";}catch(_){return null;}
}
// The same round distance shown by the map's own scale bar.
function scaleMeters(){
 const scale=document.getElementById("wxscale"),raw=scale?.dataset.meters;
 if(raw&&Number.isFinite(Number(raw)))return Number(raw);
 const label=scale?.querySelector(".lbl")?.textContent?.trim()||"";
 const match=label.match(/^([\d.,]+)\s*(km|км|m|м)$/iu);
 return match?Number(match[1].replace(",","."))*(/^(km|км)$/i.test(match[2])?1000:1):Infinity;
}
const closeScale=()=>scaleMeters()<1000;
function mount(){
 const seg=document.getElementById("veSceneOverride"),mode2d=document.getElementById("to2d"),mode3d=document.getElementById("to3d");
 if(!seg){setTimeout(mount,250);return;}
 if(document.getElementById("veNatureAudio"))return;
 const wrap=document.createElement("div");wrap.id="veNatureAudio";
 wrap.style.cssText="display:flex;align-items:center;justify-content:flex-end;gap:4px;align-self:flex-end";
 const btn=document.createElement("button");btn.id="veNatureAudioButton";btn.type="button";btn.className="pill";
 wrap.append(btn);
 const lang=document.getElementById("langbtn"),right=document.getElementById("rightui");
 if(lang&&right&&lang.parentNode===right){
   const row=document.createElement("div");row.id="veTopActions";row.style.cssText="display:flex;align-items:center;justify-content:flex-end;gap:6px;max-width:100%";
   right.insertBefore(row,lang);row.append(wrap,lang);
 }else seg.after(wrap);
 const audio=document.createElement("audio");audio.id="veNatureAudioMedia";audio.preload="none";audio.loop=true;audio.volume=.55;audio.playsInline=true;audio.hidden=true;document.body.append(audio);
 let muted=false;try{muted=localStorage.getItem("veNatureAudioMuted")==="1";}catch(_){}
 let activated=false,selected=null,playing=false,attempt=0,trying=false,failed=false,lastClose=closeScale();
 function paint(){
   const mode=modeOf(window),en=(document.documentElement.lang||"").toLowerCase().startsWith("en"),t=tracks[mode];
   wrap.hidden=!mode;wrap.style.display=mode?"flex":"none";
   wrap.dataset.mode=mode||"off";wrap.dataset.playing=String(playing);
   const label=(activated&&!muted&&!failed)?(en?"Mute nature sounds":"Изключи природните звуци"):(en?"Enable nature sounds":"Включи природните звуци");
   const species=t?` · ${en?t.en:t.bg} (${t.latin})`:"";
   const scaleNote=closeScale()?"":(en?" · Available only below a 1 km map scale":" · Звук само при мащаб под 1 км");
   const error=failed?(en?" · Audio unavailable; tap to retry":" · Звукът не е достъпен; натисни за повторен опит"):"";
   btn.textContent=playing?"🔊":"🔇";btn.title=label+species+scaleNote+error;btn.setAttribute("aria-label",label+species+scaleNote+error);btn.setAttribute("aria-pressed",String(playing));
   // Attribution stays in the public audio source manifest.
 }
 function stop(){attempt++;trying=false;playing=false;audio.pause();}
 function select(mode){
   stop();selected=mode;failed=false;
   const t=tracks[mode];
   // Both choices encode the same pre-rendered stereo field soundscape.
   const candidates=[{url:`assets/nature-audio/${t.id}.mp3?v=${t.version}`,type:"audio/mpeg"},{url:`assets/nature-audio/${t.id}.ogg?v=${t.version}`,type:"audio/ogg"}];
   audio.removeAttribute("src");audio.replaceChildren(...candidates.map((c,i)=>{const el=document.createElement("source");el.src=c.url;el.type=c.type;if(i===candidates.length-1)el.addEventListener("error",()=>{if(el.parentNode===audio&&!playing){stop();failed=true;activated=false;paint();}});return el;}));audio.load();
 }
 function sync(gesture=false){
   const mode=modeOf(window);
   if(gesture&&!muted){activated=true;if(failed)selected=null;failed=false;}
   if(!mode||!closeScale()||muted||!activated||document.hidden){if(playing||trying)stop();paint();return;}
   if(selected!==mode||failed)select(mode);
   if(trying||playing){paint();return;}
   const current=++attempt;trying=true;
   try{Promise.resolve(audio.play()).then(()=>{
     if(current!==attempt)return;trying=false;playing=true;failed=false;paint();
   },()=>{if(current!==attempt)return;trying=false;playing=false;activated=false;failed=true;paint();});}
   catch(_){if(current===attempt){trying=false;playing=false;activated=false;failed=true;paint();}}
   paint();
 }
 btn.addEventListener("click",()=>{
   if((activated&&!muted&&!failed)||playing||trying){muted=true;activated=false;stop();}
   else{muted=false;activated=true;if(failed)selected=null;failed=false;}
   try{localStorage.setItem("veNatureAudioMuted",muted?"1":"0");}catch(_){}
   sync(true);
 });
 audio.addEventListener("error",()=>{if(!trying&&!playing)return;stop();failed=true;activated=false;paint();});
 audio.addEventListener("pause",()=>{if(audio.paused&&!trying&&playing){playing=false;paint();}});
 window.addEventListener("veSceneModeChanged",e=>sync(!e.detail?.shared));
 // The native controls update window.wxMode synchronously; preserve their own handlers.
 mode3d?.addEventListener("click",()=>sync(true));mode2d?.addEventListener("click",()=>sync());
 const sceneObserver=new MutationObserver(()=>sync());for(const b of [mode2d,mode3d])if(b)sceneObserver.observe(b,{attributes:true,attributeFilter:["class"]});
 const languageObserver=new MutationObserver(paint);languageObserver.observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
 document.addEventListener("visibilitychange",()=>sync());
 window.addEventListener("pagehide",stop);
 window.addEventListener("pageshow",()=>sync());
 window.map?.on?.("move",()=>{const near=closeScale();if(near!==lastClose){lastClose=near;sync();}});
 window.map?.on?.("moveend",()=>{lastClose=closeScale();sync();});
 window.map?.on?.("load",()=>sync());
 const timer=setInterval(()=>sync(),30000);
 window.map?.once?.("remove",()=>{clearInterval(timer);sceneObserver.disconnect();languageObserver.disconnect();stop();});
 paint();
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mount,{once:true});else mount();
})();
