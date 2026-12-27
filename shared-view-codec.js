/* Portable shared view links. Version 2 compresses UTF-8 data with bounded
 * literal runs and back-references. No network storage, cookies or account
 * are needed to decode a link. Legacy v=base64url links remain readable. */
(function(root){
"use strict";
const MAX_RAW=512*1024,MAX_TOKEN=800000,QUERY_LIMIT=1800;
const utf8=new TextEncoder(),decoder=new TextDecoder("utf-8",{fatal:true});
function checksum(bytes){let h=2166136261;for(const b of bytes)h=Math.imul(h^b,16777619)>>>0;return h;}
function base64(bytes){let s="";for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");}
function unbase64(s){if(typeof s!=="string"||!s.length||s.length>MAX_TOKEN||!/^[-_A-Za-z0-9]+$/.test(s)||s.length%4===1)throw Error("Invalid link encoding");const b=atob(s.replace(/-/g,"+").replace(/_/g,"/"));return Uint8Array.from(b,c=>c.charCodeAt(0));}
function compress(bytes){
 const out=[],last=new Map();let start=0,i=0;
 const flush=end=>{while(start<end){const n=Math.min(128,end-start);out.push(n-1);for(let j=0;j<n;j++)out.push(bytes[start++]);}};
 const key=p=>((bytes[p]<<24)|(bytes[p+1]<<16)|(bytes[p+2]<<8)|bytes[p+3])>>>0;
 const remember=p=>{if(p+3<bytes.length)last.set(key(p),p);};
 while(i<bytes.length){
   let n=0,d=0;
   if(i+3<bytes.length){
     const prev=last.get(key(i));if(prev!==undefined&&(d=i-prev)<=65535){const lim=Math.min(130,bytes.length-i);while(n<lim&&bytes[prev+n]===bytes[i+n])n++;}
   }
   if(n>=4){flush(i);out.push(128+(n-3),d>>>8,d&255);for(let j=0;j<n;j++)remember(i+j);i+=n;start=i;}
   else{remember(i);i++;if(i-start===128)flush(i);}
 }
 flush(i);return Uint8Array.from(out);
}
function decompress(bytes,length){
 if(!Number.isInteger(length)||length<1||length>MAX_RAW)throw Error("Invalid link size");
 const out=new Uint8Array(length);let i=0,p=0;
 while(i<bytes.length){
   const t=bytes[i++];
   if(t<128){const n=t+1;if(i+n>bytes.length||p+n>length)throw Error("Truncated shared link");out.set(bytes.subarray(i,i+n),p);i+=n;p+=n;}
   else{const n=(t&127)+3;if(i+2>bytes.length||p+n>length)throw Error("Truncated shared link");const d=(bytes[i++]<<8)|bytes[i++];if(!d||d>p)throw Error("Invalid shared link");for(let j=0;j<n;j++){out[p]=out[p-d];p++;}}
 }
 if(p!==length)throw Error("Incomplete shared link");return out;
}
function validate(o){if(!o||o.v!==1||!o.st||typeof o.st!=="object"||Array.isArray(o.st))throw Error("Invalid shared view");return o;}
function pack(o){validate(o);const raw=utf8.encode(JSON.stringify(o));if(raw.length>MAX_RAW)throw Error("Shared view too large");const data=compress(raw),usePacked=data.length<raw.length;const payload=usePacked?data:raw,buf=new Uint8Array(9+payload.length),head=new DataView(buf.buffer);buf[0]=usePacked?1:0;head.setUint32(1,raw.length);head.setUint32(5,checksum(raw));buf.set(payload,9);return "2."+base64(buf);}
function unpack(token){
 if(typeof token!=="string")throw Error("Missing shared view");
 if(!token.startsWith("2.")){const raw=unbase64(token);if(raw.length>MAX_RAW)throw Error("Shared view too large");return validate(JSON.parse(decoder.decode(raw)));}
 const bytes=unbase64(token.slice(2));if(bytes.length<10)throw Error("Incomplete shared link");const h=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),n=h.getUint32(1);if(n<1||n>MAX_RAW)throw Error("Invalid shared link size");
 const raw=bytes[0]===1?decompress(bytes.subarray(9),n):bytes[0]===0?bytes.subarray(9):null;
 if(!raw||raw.length!==n||checksum(raw)!==h.getUint32(5))throw Error("Damaged shared link");
 return validate(JSON.parse(decoder.decode(raw)));
}
function tokenOf(loc){
 const q=new URLSearchParams(loc.search||"");if(q.has("v"))return q.get("v");
 const h=String(loc.hash||"");return h.startsWith("#view=")?h.slice(6):null;
}
function hasShare(loc){return tokenOf(loc)!==null;}
function read(loc){const t=tokenOf(loc);if(t===null)return {record:null,found:false};try{return {record:unpack(t),found:true};}catch(e){return {record:null,found:true,error:String(e.message||e)};}}
function validCamera(c){return Array.isArray(c)&&c.length===5&&c.every(Number.isFinite)&&Math.abs(c[0])<=180&&Math.abs(c[1])<=85&&c[2]>=0&&c[2]<=24&&c[3]>=0&&c[3]<=85&&Math.abs(c[4])<=360;}
function makeLink(loc,o){const token=pack(o),base=loc.origin+loc.pathname;return base.length+3+token.length<=QUERY_LIMIT?base+"?v="+token:base+"#view="+token;}
const api={pack,unpack,hasShare,read,validCamera,makeLink};
if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.VeShareCodec=api;
})(typeof window!=="undefined"?window:globalThis);
