/* Polygon intersections use full SHA-256-verified source geometry. */
(function(){
"use strict";
window.veCadastreStatsSource=function(){
 if(!document.getElementById("veCadastreEnabled")?.checked)return null;
 const data=window.veCadastreData;if(!data)return null;
 async function processPolygon(polygon,t,consume,progress){
   const m=await data.manifest(),bounds=t.bbox(polygon);
   const files=m.files.filter(f=>data.overlap(bounds,f.bbox));
   let analyzed=0,hits=0;const identifiers=new Set();
   for(let j=0;j<files.length;j++){
     const f=files[j];progress?.("Кадастър: "+(j+1)+"/"+files.length+" територии; проверени "+analyzed+" имота.");
     const lines=await data.features(f);
     for(const line of lines){
       if(++analyzed>60000)throw Error("Над 60 000 кандидат-имота. Намали обхвата на полигона.");
       const feature=JSON.parse(line),props=feature.properties||{},id=String(props.cadnum??"");
       if(!id||!feature.geometry)throw Error("Непълен оригинален кадастрален запис.");
       if(!data.overlap(bounds,t.bbox(feature)))continue;
       if(identifiers.has(id))throw Error("Повторен кадастрален идентификатор: "+id);
       identifiers.add(id);
       let cut;
       try{cut=t.intersect(polygon,feature);}catch(e){throw Error("Проблем с геометрията на имот "+id+": "+e.message);}
       if(!cut)continue;
       const area=t.area(cut);if(!(area>0))continue;
       hits++;consume({area,length:0,points:0,props,featureId:id,featureName:id,
         category:String(props.usetype||props.purptype||"Неуточнено")});
       if(analyzed%300===0)await new Promise(r=>setTimeout(r,0));
     }
   }
   return {warning:"АГКК: пълни геометрии от "+files.length+" териториални файла; проверени "+analyzed+
     " имота, пресечени "+hits+". Площите са ориентировъчни за ГИС анализ."};
 }
 return {id:"cadastre",name:"АГКК · Кадастър (пълни геометрии)",available:!!data.loaded,
   reason:"Кадастралните геометрии още се проверяват.",attribute:"usetype",
   attributes:["usetype","purptype","proptype","ekatte","cadnum","oldident"],
   group:p=>String(p.usetype||p.purptype||"Неуточнено"),
   method:"GeoJSONSeq gzip · пълна кадастрална геометрия",processPolygon,approximate:false};
};
})();
