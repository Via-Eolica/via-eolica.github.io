/* Authentic species recordings: see about.html#nature-audio for sources and CC BY-SA 4.0. */
(function(){
"use strict";
const tracks={
 day:{id:"alauda-arvensis",bg:"Полска чучулига",en:"Eurasian skylark",latin:"Alauda arvensis",remote:"https://upload.wikimedia.org/wikipedia/commons/9/96/Eurasian_Skylark_%28Alauda_arvensis%29_%28W1CDR0001421_BD2%29.ogg"},
 night:{id:"gryllus-campestris",bg:"Полски щурец",en:"Common field cricket",latin:"Gryllus campestris",remote:"https://upload.wikimedia.org/wikipedia/commons/9/9c/Gryllus_campestris_-_sound.ogg"}
};
function modeOf(root){
 if(root.wxMode!=="3d"||!root.map||!root.veSolarScene)return null;
 try{return root.veSolarScene.state(root.map).night?"night":"day";}catch(_){return null;}
}
function mount(){
 const seg=document.getElementById("veSceneOverride"),mode2d=document.getElementById("to2d"),mode3d=document.getElementById("to3d");
 if(!seg){setTimeout(mount,250);return;}
 if(document.getElementById("veNatureAudio"))return;
 const wrap=document.createElement("div");wrap.id="veNatureAudio";
 wrap.style.cssText="display:flex;align-items:center;justify-content:flex-end;gap:4px;align-self:flex-end";
 const btn=document.createElement("button");btn.id="veNatureAudioButton";btn.type="button";btn.className="pill";
 const info=document.createElement("a");info.id="veNatureAudioCredits";info.className="pill";info.href="about.html#nature-audio";info.target="_blank";info.rel="noopener noreferrer";info.textContent="ⓘ";info.style.cssText="text-decoration:none;display:inline-flex;align-items:center;justify-content:center;min-width:30px";
 wrap.append(btn,info);seg.after(wrap);
 const audio=document.createElement("audio");audio.id="veNatureAudioMedia";audio.preload="none";audio.loop=true;audio.volume=.55;audio.playsInline=true;audio.hidden=true;document.body.append(audio);
 let muted=false;try{muted=localStorage.getItem("veNatureAudioMuted")==="1";}catch(_){}
 let activated=false,selected=null,playing=false,attempt=0,trying=false,failed=false;
 function paint(){
   const mode=modeOf(window),en=(document.documentElement.lang||"").toLowerCase().startsWith("en"),t=tracks[mode];
   wrap.hidden=!mode;wrap.style.display=mode?"flex":"none";
   wrap.dataset.mode=mode||"off";wrap.dataset.playing=String(playing);
   const label=playing?(en?"Mute nature sounds":"Изключи природните звуци"):(en?"Enable nature sounds":"Включи природните звуци");
   const species=t?` · ${en?t.en:t.bg} (${t.latin})`:"";
   const error=failed?(en?" · Audio unavailable; tap to retry":" · Звукът не е достъпен; натисни за повторен опит"):"";
   btn.textContent=playing?"🔊":"🔇";btn.title=label+species+error;btn.setAttribute("aria-label",label+species+error);btn.setAttribute("aria-pressed",String(playing));
   const credit=en?"Nature sound recordings — sources and licenses":"Природни звуци — източници и лицензи";
   info.title=credit;info.setAttribute("aria-label",credit);
 }
 function stop(){attempt++;trying=false;playing=false;audio.pause();}
 function select(mode){
   stop();selected=mode;failed=false;
   const t=tracks[mode];
   // Local, quiet MP3 is the primary resource (including mobile Safari).
   // Unmodified Ogg and the original source are explicit fallbacks.
   const candidates=[{url:`assets/nature-audio/${t.id}.mp3`,type:"audio/mpeg"},{url:`assets/nature-audio/${t.id}.ogg`,type:"audio/ogg"},{url:t.remote,type:"audio/ogg"}];
   const raw=t.remote.split("/"),name=raw.pop(),path=raw.slice(-2).join("/");
   candidates.push({url:`https://upload.wikimedia.org/wikipedia/commons/transcoded/${path}/${name}/${name}.mp3`,type:"audio/mpeg"});
   audio.removeAttribute("src");audio.replaceChildren(...candidates.map((c,i)=>{const el=document.createElement("source");el.src=c.url;el.type=c.type;if(i===candidates.length-1)el.addEventListener("error",()=>{if(el.parentNode===audio&&!playing){stop();failed=true;activated=false;paint();}});return el;}));audio.load();
 }
 function sync(gesture=false){
   const mode=modeOf(window);
   if(gesture&&!muted){activated=true;if(failed)selected=null;failed=false;}
   if(!mode||muted||!activated||document.hidden){if(playing||trying)stop();paint();return;}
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
   if(playing||trying){muted=true;activated=false;stop();}
   else{muted=false;activated=true;if(failed)selected=null;failed=false;}
   try{localStorage.setItem("veNatureAudioMuted",muted?"1":"0");}catch(_){}
   sync(true);
 });
 audio.addEventListener("error",()=>{if(!trying&&!playing)return;stop();failed=true;activated=false;paint();});
 audio.addEventListener("pause",()=>{if(audio.paused&&!trying&&playing){playing=false;paint();}});
 window.addEventListener("veSceneModeChanged",()=>sync(true));
 // The native controls update window.wxMode synchronously; preserve their own handlers.
 mode3d?.addEventListener("click",()=>sync(true));mode2d?.addEventListener("click",()=>sync());
 const sceneObserver=new MutationObserver(()=>sync());for(const b of [mode2d,mode3d])if(b)sceneObserver.observe(b,{attributes:true,attributeFilter:["class"]});
 const languageObserver=new MutationObserver(paint);languageObserver.observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
 document.addEventListener("visibilitychange",()=>sync());
 window.addEventListener("pagehide",stop);
 window.addEventListener("pageshow",()=>sync());
 window.map?.on?.("moveend",()=>sync());
 window.map?.on?.("load",()=>sync());
 const timer=setInterval(()=>sync(),30000);
 window.map?.once?.("remove",()=>{clearInterval(timer);sceneObserver.disconnect();languageObserver.disconnect();stop();});
 paint();
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",mount,{once:true});else mount();
})();
