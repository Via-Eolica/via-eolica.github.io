const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
class Node{
 constructor(tag){this.tagName=tag;this.children=[];this.handlers={};this.dataset={};this.attrs={};this.style={};this.hidden=false;this.paused=true;}
 addEventListener(name,fn){(this.handlers[name]??=[]).push(fn);}
 fire(name){for(const fn of this.handlers[name]||[])fn({});}
 append(...nodes){for(const node of nodes){node.parentNode=this;this.children.push(node);}}
 after(node){node.parentNode=this.parentNode;const i=this.parentNode.children.indexOf(this);this.parentNode.children.splice(i+1,0,node);}
 replaceChildren(...nodes){for(const n of this.children)n.parentNode=null;this.children=[];this.append(...nodes);}
 setAttribute(k,v){this.attrs[k]=v;}
 removeAttribute(k){delete this.attrs[k];}
 pause(){this.paused=true;}
 load(){this.loads=(this.loads||0)+1;}
 play(){if(this.reject)return Promise.reject(Error('blocked'));this.paused=false;return Promise.resolve();}
}
const root=new Node('html');root.lang='bg';const body=new Node('body');root.append(body);const seg=new Node('div');seg.id='veSceneOverride';body.append(seg);for(const id of ['to2d','to3d']){let el=new Node('button');el.id=id;body.append(el);}
const scale=new Node('div');scale.id='wxscale';scale.dataset.meters='500';body.append(scale);
const find=(node,id)=>node.id===id?node:node.children.map(n=>find(n,id)).find(Boolean);
const document=new Node('document');document.readyState='complete';document.documentElement=root;document.body=body;document.getElementById=id=>find(root,id);document.createElement=tag=>new Node(tag);
const storage={};const localStorage={getItem:k=>storage[k],setItem:(k,v)=>storage[k]=v};
const window=new Node('window');window.wxMode='3d';let night=false;window.veSolarScene={state:()=>({night})};const mapEvents={};window.map={on(name,fn){(mapEvents[name]??=[]).push(fn);},once(){}};const move=()=>{for(const fn of mapEvents.move||[])fn();for(const fn of mapEvents.moveend||[])fn();};
const observers=[];class MutationObserver{constructor(fn){this.fn=fn;observers.push(this);}observe(){}disconnect(){}}
vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../scene-nature-audio.js'),'utf8'),{document,window,localStorage,MutationObserver,setInterval:()=>1,clearInterval(){},setTimeout(){},console});
(async()=>{
 const wrap=find(root,'veNatureAudio'),btn=find(root,'veNatureAudioButton'),audio=find(root,'veNatureAudioMedia');const tick=async()=>{await Promise.resolve();await Promise.resolve();};
 assert.equal(wrap.dataset.playing,'false');assert.equal(audio.children.length,0);
 window.fire('veSceneModeChanged');await tick();assert.equal(wrap.dataset.playing,'true');assert.match(audio.children[0].src,/alauda-arvensis-field\.mp3\?v=filtered-v2$/);
 scale.dataset.meters='1000';move();assert.equal(wrap.dataset.playing,'false');assert.equal(audio.paused,true);
 scale.dataset.meters='999';move();await tick();assert.equal(wrap.dataset.playing,'true');
 scale.dataset.meters='2000';move();assert.equal(wrap.dataset.playing,'false');
 scale.dataset.meters='500';move();await tick();assert.equal(wrap.dataset.playing,'true');
 night=true;window.fire('veSceneModeChanged');await tick();assert.equal(wrap.dataset.mode,'night');assert.equal(wrap.dataset.playing,'true');assert.match(audio.children[0].src,/gryllus-campestris-field\.mp3\?v=park-v1$/);
 root.lang='en';observers.forEach(o=>o.fn());await tick();assert.match(btn.attrs['aria-label'],/Quiet night with common field crickets/);assert.equal(wrap.dataset.playing,'true');root.lang='bg';observers.forEach(o=>o.fn());assert.match(btn.attrs['aria-label'],/Тиха нощ с полски щурци/);
 window.wxMode='2d';find(root,'to2d').fire('click');assert.equal(wrap.hidden,true);assert.equal(audio.paused,true);
 window.wxMode='3d';find(root,'to3d').fire('click');await tick();assert.equal(wrap.dataset.playing,'true');
 btn.fire('click');assert.equal(storage.veNatureAudioMuted,'1');assert.equal(audio.paused,true);night=false;window.fire('veSceneModeChanged');await tick();assert.equal(wrap.dataset.playing,'false');
 btn.fire('click');await tick();assert.equal(storage.veNatureAudioMuted,'0');assert.match(audio.children[0].src,/alauda-arvensis-field\.mp3\?v=filtered-v2$/);
 document.hidden=true;document.fire('visibilitychange');assert.equal(audio.paused,true);document.hidden=false;document.fire('visibilitychange');await tick();assert.equal(wrap.dataset.playing,'true');
 window.wxMode='2d';find(root,'to2d').fire('click');audio.reject=true;window.wxMode='3d';find(root,'to3d').fire('click');await tick();assert.equal(wrap.dataset.playing,'false');audio.reject=false;btn.fire('click');await tick();assert.equal(wrap.dataset.playing,'true');
 console.log('Passed: two species, mode switches, mute persistence, BG/EN/BG, background pause, autoplay rejection and retry, strict 1 km threshold and automatic resume.');
})().catch(e=>{console.error(e);process.exit(1);});
