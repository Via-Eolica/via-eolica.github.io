/* Shared Via Eolica loading cards for CHM raster and 3D worker tiles. */
(function(root){
"use strict";
root.veCreateCanopyLoading=function(map,spec){
 const api=root.veLayerLoading;if(!api)return null;
 const raster=api.create({id:"vegetation-raster",map,active:spec.rasterActive,tileSource:()=>"ve-chm",labels:["Растителност","Vegetation"],retry:spec.retryRaster});
 const volume=api.create({id:"vegetation-3d",map,active:spec.volumeActive,tileSource:()=>null,labels:["3D растителност","3D vegetation"],retry:spec.retryVolume});
 let wasRaster=false,wasVolume=false;
 return {
  sync(){
   const r=spec.rasterActive(),v=spec.volumeActive();
   if(r&&!wasRaster)raster.beginTiles();else if(!r&&wasRaster)raster.cancel();
   if(!v&&wasVolume)volume.cancel();
   wasRaster=r;wasVolume=v;
  },
  status(s){volume.reportWork(s);},
  retryRaster(){raster.beginTiles(true);},
  failRaster(){raster.fail(["Грешка при зареждане на растителността.","Could not load vegetation."],spec.retryRaster);},
  clearVolume(){volume.cancel();},
  failVolume(){volume.fail(["Грешка при зареждане на 3D растителността.","Could not load 3D vegetation."],spec.retryVolume);}
 };
};
})(window);
