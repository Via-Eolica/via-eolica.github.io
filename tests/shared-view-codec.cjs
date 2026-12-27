const assert=require("node:assert/strict"),C=require("../shared-view-codec.js");
const base=new URL("https://via-eolica.github.io/");
const sample={v:1,st:{mode:"3d",basemap:"sat",pitch:57.33,bearing:-32.125},ve:{v:1,camera:[28.43244444,43.42424444,15.123456,57.33,-32.125],region:{labels:false,themes:[{id:"purpose",on:true,p:"Добрич",m:"Каварна",l:"35064",included:["1","2"],opacity:31}]},scene:"night",controls:[["vePhysicalPanel/i:vePhysicalEnabled",1],["vePhysicalPanel/usagebul:Нива",0],["veChmPanel/r:0","33"]]}};
const url=C.makeLink(base,sample);assert(url.includes("?v=2."));assert(C.hasShare(new URL(url)));assert.deepEqual(C.read(new URL(url)).record,sample);
const legacy=base+"?v="+Buffer.from(JSON.stringify(sample)).toString("base64url")+"#43.4/28.45/17";
assert.deepEqual(C.read(new URL(legacy)).record,sample);
const large=JSON.parse(JSON.stringify(sample));large.ve.controls=Array.from({length:400},(_,i)=>["veWindProjectsPanel/project:ветропарк-"+i,i%2]);
const longUrl=C.makeLink(base,large);assert(longUrl.includes("#view=2."));assert.equal(new URL(longUrl).search,"");assert(C.hasShare(new URL(longUrl)));assert.deepEqual(C.read(new URL(longUrl)).record,large);
assert(longUrl.length<Buffer.byteLength(JSON.stringify(large))*.25);
const broken=longUrl.slice(0,-12);assert(C.read(new URL(broken)).error);assert(C.read(new URL(broken)).found);assert.equal(C.read(new URL(broken)).record,null);
assert.equal(C.hasShare(new URL(base+"#43.4/28.45/17")),false);assert.equal(C.read(base).found,false);
for(const str of ["","a","aaaa","a".repeat(6000),"😀🏞️ Нива / води / собственост","abcdef".repeat(4000),Array.from({length:12000},(_,i)=>String.fromCodePoint(0x20+((i*7919)%500))).join("")]){const value={v:1,st:{},ve:{value:str}};assert.deepEqual(C.unpack(C.pack(value)),value);}
assert.throws(()=>C.unpack("2.invalid!"));assert.throws(()=>C.pack({v:1,st:{},ve:{x:"x".repeat(600000)}}));
console.log("PASS portable UTF-8 links, compact state, original legacy links, long fragment fallback, damaged link detection. Example large link:",longUrl.length,"characters.");
