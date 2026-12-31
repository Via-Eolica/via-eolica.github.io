// Read the actual newly staged cells with the same PMTiles and vector-tile code as the public map.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const {pathToFileURL}=require("node:url");
const site=path.resolve(process.argv[2]||"_site");
const vendor=vm.runInThisContext(fs.readFileSync(path.join(site,"vendor/pmtiles.js"),"utf8")+"\n;pmtiles;");
const file=path.join(site,"data/flh-outside-restrictions.pmtiles"),fd=fs.openSync(file,"r");
const source={getKey:()=>file,async getBytes(offset,length){
 const b=Buffer.alloc(length),n=fs.readSync(fd,b,0,length,offset);
 return {data:b.buffer.slice(b.byteOffset,b.byteOffset+n)};
}};
const merc=(lon,lat)=>({x:(lon+180)/360,y:(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2});
(async()=>{
 const archive=new vendor.PMTiles(source);
 const h=await archive.getHeader();assert.equal(h.minZoom,0);assert.equal(h.maxZoom,12);
 const {readFlhCell}=await import(pathToFileURL(path.join(site,"flh-cell-values.mjs")));
 const {Pbf,VectorTile}=await import(pathToFileURL(path.join(site,"vendor/flh-vector-tile.mjs")));
 for(const [lon,lat,value] of [[22.603928413639064,43.88566015173276,2300],
  [23.331926804356023,43.75827608033847,2229],[26.8921249503456,44.052985776703906,2557],
  [27.673012389756614,43.27725757594901,3248]]){
  const pos=merc(lon,lat);
  assert.equal(await readFlhCell(archive,h.maxZoom,pos),value);
  const z=8,s=2**z,tile=await archive.getZxy(z,Math.floor(pos.x*s),Math.floor(pos.y*s));
  assert.ok(tile);
  const layer=new VectorTile(new Pbf(tile.data)).layers.overview;
  assert.ok(layer?.length>0);
  assert.ok(Array.from({length:layer.length},(_,i)=>layer.feature(i).properties.flh_bin).includes(Math.floor(value/250)*250));
 }
 console.log("PASS: actual PMTiles overview and detail cell values match the original FLH polygons.");
})().catch(err=>{console.error(err);process.exitCode=1;}).finally(()=>fs.closeSync(fd));
