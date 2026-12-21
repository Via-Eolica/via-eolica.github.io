import {Pbf,VectorTile} from "./vendor/flh-vector-tile.mjs";

const tilesByArchive=new WeakMap();
const CACHE_LIMIT=6;
const BIN_COUNT=64;

function containsPoint(rings,x,y){
 let inside=false;
 for(const ring of rings){
   for(let i=0,j=ring.length-1;i<ring.length;j=i++){
     const a=ring[j],b=ring[i];
     if((a.y>y)!==(b.y>y)&&x<a.x+(b.x-a.x)*(y-a.y)/(b.y-a.y))inside=!inside;
   }
 }
 return inside;
}

function indexTile(layer){
 const bucketSize=layer.extent/BIN_COUNT;
 const bucket=value=>Math.min(BIN_COUNT-1,Math.max(0,Math.floor(value/bucketSize)));
 const bins=new Map();
 // Index the clipped detail geometries once so a lookup only examines nearby cells.
 for(let i=0;i<layer.length;i++){
   const [minX,minY,maxX,maxY]=layer.feature(i).bbox();
   for(let row=bucket(minY);row<=bucket(maxY);row++){
     for(let col=bucket(minX);col<=bucket(maxX);col++){
       const key=row*BIN_COUNT+col;
       if(!bins.has(key))bins.set(key,[]);
       bins.get(key).push(i);
     }
   }
 }
 return function valueAt(u,v){
   const x=u*layer.extent,y=v*layer.extent;
   for(const i of bins.get(bucket(y)*BIN_COUNT+bucket(x))||[]){
     const feature=layer.feature(i);
     if(containsPoint(feature.loadGeometry(),x,y))return feature.properties.flh;
   }
 };
}

function loadTile(archive,z,x,y){
 let cache=tilesByArchive.get(archive);
 if(!cache){cache=new Map();tilesByArchive.set(archive,cache);}
 const key=z+"/"+x+"/"+y;
 const cached=cache.get(key);
 if(cached){
   cache.delete(key);
   cache.set(key,cached);
   return cached;
 }
 const pending=archive.getZxy(z,x,y).then(tile=>{
   if(!tile)return null;
   const layer=new VectorTile(new Pbf(tile.data)).layers.flh;
   return layer?indexTile(layer):null;
 }).catch(error=>{
   if(cache.get(key)===pending)cache.delete(key);
   throw error;
 });
 cache.set(key,pending);
 if(cache.size>CACHE_LIMIT)cache.delete(cache.keys().next().value);
 return pending;
}

export async function readFlhCell(archive,zoom,mercator){
 const side=2**zoom;
 const tileX=mercator.x*side,tileY=mercator.y*side;
 const x=Math.floor(tileX),y=Math.floor(tileY);
 if(x<0||x>=side||y<0||y>=side)return;
 const valueAt=await loadTile(archive,zoom,x,y);
 return valueAt?.(tileX-x,tileY-y);
}
