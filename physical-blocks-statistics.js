/* Area-by-USAGEBUL statistics from PMTiles.
 * Reads the relevant vector tiles on demand, not only currently displayed tiles.
 * Values are approximate: tippecanoe simplifies geometry at lower zoom levels.
 */
(function(){
"use strict";
window.vePhysicalStatsSource=function(){
 const enabled=document.getElementById("vePhysicalEnabled");
 if(!enabled?.checked)return null;
 const chosen=()=>new Set([...document.querySelectorAll('#vePhysicalPanel input[data-usagebul]:checked')].map(e=>e.dataset.usagebul));
 const address=new URL("data/physical_blocks_2025.pmtiles",document.baseURI).href;
 const latAt=(y,n)=>Math.atan(Math.sinh(Math.PI*(1-2*y/n)))*180/Math.PI;
 function range(bounds,z){
   const n=2**z,clamp=x=>Math.max(0,Math.min(n-1,x));
   const lonX=lon=>clamp(Math.floor((lon+180)/360*n));
   const latY=lat=>clamp(Math.floor((1-Math.asinh(Math.tan(Math.max(-85,Math.min(85,lat))*Math.PI/180))/Math.PI)/2*n));
   return {x1:lonX(bounds[0]),x2:lonX(bounds[2]),y1:latY(bounds[3]),y2:latY(bounds[1])};
 }
 function count(r){return (r.x2-r.x1+1)*(r.y2-r.y1+1);}
 async function processPolygon(polygon,t,consume,progress){
   if(!window.pmtiles?.PMTiles)throw Error("Библиотеката PMTiles не е налична.");
   const archive=new window.pmtiles.PMTiles(address);
   const header=await archive.getHeader();
   if(header.tileType!==1)throw Error("Физическите блокове не са MVT архив.");
   const bounds=t.bbox(polygon);
   let zoom=Math.min(14,header.maxZoom||14),tiles=range(bounds,zoom);
   while(count(tiles)>96&&zoom>11){zoom--;tiles=range(bounds,zoom);}
   if(count(tiles)>96)throw Error("Полигонът обхваща прекалено много плочки за безопасно изчисление в браузър. Раздели го на по-малки части.");
   const [{VectorTile},pbfModule]=await Promise.all([
     import("https://cdn.jsdelivr.net/npm/@mapbox/vector-tile@2.0.4/+esm"),
     import("https://cdn.jsdelivr.net/npm/pbf@4.0.1/+esm")
   ]);
   const Pbf=pbfModule.default||pbfModule.Pbf;
   if(!VectorTile||!Pbf)throw Error("Декодерът на векторни плочки не се зареди.");
   const selected=chosen();
   let scanned=0,intersections=0,totalTiles=count(tiles),tileIndex=0,invalid=0;
   for(let y=tiles.y1;y<=tiles.y2;y++)for(let x=tiles.x1;x<=tiles.x2;x++){
     tileIndex++;progress?.("Физически блокове: "+tileIndex+" / "+totalTiles+" плочки (z"+zoom+")");
     const n=2**zoom;
     const tileBox=t.bboxPolygon([x/n*360-180,latAt(y+1,n),(x+1)/n*360-180,latAt(y,n)]);
     let studyTile;
     try{studyTile=t.intersect(polygon,tileBox);}catch(e){invalid++;continue;}
     if(!studyTile)continue;
     const tile=await archive.getZxy(zoom,x,y);
     if(!tile?.data)continue;
     const vector=new VectorTile(new Pbf(new Uint8Array(tile.data)));
     const layer=vector.layers.physical_blocks;
     if(!layer)continue;
     for(let i=0;i<layer.length;i++){
       let feature;
       try{feature=layer.feature(i).toGeoJSON(x,y,zoom);}catch(_){invalid++;continue;}
       const usage=String(feature.properties?.USAGEBUL||"Неуточнено");
       if(!selected.has(usage))continue;
       if(!feature.geometry||!["Polygon","MultiPolygon"].includes(feature.geometry.type))continue;
       let clipped;
       try{clipped=t.intersect(feature,studyTile);}catch(_){invalid++;continue;}
       if(!clipped)continue;
       const area=t.area(clipped);
       if(area<=0.001)continue;
       intersections++;scanned++;
       consume({area,length:0,points:0,props:feature.properties||{},
         featureId:String(feature.id??"")+"@"+zoom+"/"+x+"/"+y+"/"+i,
         featureName:usage,category:usage});
       if(scanned%2000===0)await new Promise(resolve=>setTimeout(resolve,0));
     }
   }
   return {zoom,tiles:tileIndex,fragments:intersections,
     warning:"Физически блокове: оценка по PMTiles (z"+zoom+", "+tileIndex+" плочки). Площите са приблизителни заради генерализацията на векторните плочки; броят обекти представлява пресечени фрагменти, не уникални физически блокове."+
       (invalid?" Пропуснати/невалидни геометрии: "+invalid+".":"")};
 }
 return {id:"physical",name:"МЗХ · Физически блокове",available:true,
   attribute:"USAGEBUL",attributes:["USAGEBUL"],group:p=>String(p.USAGEBUL||"Неуточнено"),
   processPolygon,approximate:true};
};
})();
