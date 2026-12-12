// Deploy only with provider permission.
const origins = new Set(["https://ladenspark-beep.github.io","https://via-eolica.github.io"]);
const layers = new Set("BGtopoVJ-raster-v3.00 ETK-1-5000 ETK-5k-10k BGtopo-1933 BGtopo-126k BGtopo-210k GkME-200k BGtopo-100k Landsat-8 Sentinel-2 orthophoto-BG-2021 orthophoto-BG-2022 orthophoto-BG-2023 orthophoto-BG-2024 SEEtopo".split(" "));
export default { async fetch(request) {
 const origin = request.headers.get("Origin");
 const headers = {"Access-Control-Allow-Origin":origin,"Vary":"Origin","Access-Control-Allow-Methods":"GET, OPTIONS"};
 if(!origins.has(origin)) return new Response("Forbidden",{status:403});
 if(request.method==="OPTIONS") return new Response(null,{status:204,headers});
 if(request.method!=="GET") return new Response("Method not allowed",{status:405,headers});
 const p=new URL(request.url).searchParams;
 const layer=p.get("LAYERS"), bbox=p.get("BBOX")||"";
 const nums=bbox.split(",").map(Number);
 if(!layers.has(layer)||nums.length!==4||!nums.every(Number.isFinite)||nums.some(n=>Math.abs(n)>20037509)||nums[0]>=nums[2]||nums[1]>=nums[3]) return new Response("Invalid layer or bounds",{status:400,headers});
 const q=new URLSearchParams({SERVICE:"WMS",VERSION:"1.3.0",REQUEST:"GetMap",CRS:"EPSG:3857",BBOX:nums.join(","),WIDTH:"256",HEIGHT:"256",FORMAT:"image/png",STYLES:"",LAYERS:layer});
 try {
 const r=await fetch("https://www.kade.si/cgi-bin/mapserv?"+q,{redirect:"manual",cf:{cacheEverything:true,cacheTtl:3600}});
 if(!r.ok||!(r.headers.get("Content-Type")||"").startsWith("image/")) return new Response("WMS upstream error",{status:502,headers});
 return new Response(r.body,{headers:{...headers,"Content-Type":r.headers.get("Content-Type"),"Cache-Control":"public, max-age=3600"}});
 } catch (err) {console.error("WMS fetch failed:",err.message);return new Response("WMS unavailable",{status:502,headers});}
}};