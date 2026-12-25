import { chromium } from "playwright-core";
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"/usr/bin/google-chrome",headless:true,args:["--no-sandbox","--disable-dev-shm-usage","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try{
 const page=await browser.newPage({viewport:{width:1000,height:800}});
 page.on("pageerror",error=>console.log("PAGE:",error.message));
 await page.goto("https://via-eolica.github.io/?wind-scale-test="+Date.now(),{waitUntil:"domcontentloaded",timeout:90000});
 await page.waitForFunction(()=>window.THREE&&window.map?.getSource("ve-wind-existing")&&window.map?.getSource("ve-wind-projects")&&window.wxSetMode,undefined,{timeout:90000});
 const targets=await page.evaluate(async()=>{
  const existing=(await (await fetch("data/wind-existing.geojson?v=1")).json()).features;
  const projects=(await (await fetch("data/wind-projects.geojson?v=1")).json()).features;
  const origin=maplibregl.MercatorCoordinate.fromLngLat(projects[0].geometry.coordinates);
  const patches={body:new Map(),rotor:new Map(),origin};
  window.__windScaleTest=patches;
  const original=THREE.InstancedMesh.prototype.setMatrixAt;
  THREE.InstancedMesh.prototype.setMatrixAt=function(i,matrix){
   const n=this.geometry.getAttribute("position").count;
   if(n===2267||n===5008){
    const type=n===2267?"body":"rotor",e=matrix.elements.slice();
    const item={e,geometry:this.geometry,time:performance.now()};
    if(type==="body"){
     const coord=new maplibregl.MercatorCoordinate(origin.x+e[12],origin.y+e[13],0).toLngLat();
     item.coord=[coord.lng,coord.lat];
     item.groundScale=maplibregl.MercatorCoordinate.fromLngLat(item.coord).meterInMercatorCoordinateUnits();
     item.elevation=map.queryTerrainElevation(item.coord);
    }
    patches[type].set(i,item);
   }
   return original.call(this,i,matrix);
  };
  const pick=existing.find(f=>f.geometry.coordinates[0]===24.77242&&f.geometry.coordinates[1]===43.67792);
  if(!pick)throw Error("Somovit reference not found");
  const second=existing.find(f=>f.properties.height_m===99.7);
  const values={stnikola:[105,90],kaliakra:[69,61.4],suvorovo:[80,90],kardam:[79,88]};
  const target=f=>({coords:f.geometry.coordinates,height:f.properties.height_m,dimensions:values[f.properties.farm_code]||null,rpm:14});
  const v90=existing.find(f=>f.id==="osm-12_4-1201")||existing.find(f=>f.properties.farm_code==="stnikola");
  if(!v90)throw Error("V90 reference not found");
  return [target(pick),target(second),target(v90),{coords:projects[0].geometry.coordinates,height:null,dimensions:[166,172],rpm:8}];
 });
 for(const target of targets){
  await page.evaluate(({coords})=>{
   const t=window.__windScaleTest;t.body.clear();t.rotor.clear();
   window.wxSetMode("3d");
   map.jumpTo({center:coords,zoom:15.5,pitch:55,bearing:0});
  },target);
  await page.waitForFunction(({coords})=>{
   const t=window.__windScaleTest;
   return [...t.body.entries()].some(([i,b])=>Math.hypot(b.coord[0]-coords[0],b.coord[1]-coords[1])<1e-5&&t.rotor.has(i));
  },target,{timeout:60000});
  const result=await page.evaluate(({coords,height})=>{
   const t=window.__windScaleTest;
   const hit=[...t.body.entries()].find(([i,b])=>Math.hypot(b.coord[0]-coords[0],b.coord[1]-coords[1])<1e-5&&t.rotor.has(i));
   const [i,b]=hit,r=t.rotor.get(i),rotor=r.geometry.getAttribute("position");
   const scale=m=>[Math.hypot(m[0],m[1],m[2]),Math.hypot(m[4],m[5],m[6]),Math.hypot(m[8],m[9],m[10])].map(v=>v/b.groundScale);
   const bodyScale=scale(b.e),rotorScale=scale(r.e);
   const hubHeight=(r.e[14]-b.e[14])/b.groundScale,tilt=-5*Math.PI/180;
   let top=0,radius=0;
   for(let j=0;j<rotor.count;j++){
     radius=Math.max(radius,Math.hypot(rotor.getX(j),rotor.getZ(j)));
     top=Math.max(top,hubHeight+rotorScale[0]*(rotor.getY(j)*Math.sin(tilt)+Math.hypot(rotor.getX(j),rotor.getZ(j))*Math.cos(tilt)));
   }
   return {height,modelHeight:top,hubHeight,rotorDiameter:2*radius*rotorScale[0],bodyScale,rotorScale,groundZ:b.e[14]/b.groundScale,elevation:b.elevation};
  },target);
  if(Math.abs(result.bodyScale[0]-result.bodyScale[1])>1e-6||!result.rotorScale.every(x=>Math.abs(x-result.bodyScale[0])<1e-6))throw Error("Incorrect radial scale "+JSON.stringify(result));
  if(target.dimensions){
   if(Math.abs(result.hubHeight-target.dimensions[0])>0.02||Math.abs(result.rotorDiameter-target.dimensions[1])>0.02)throw Error("Incorrect turbine dimensions "+JSON.stringify(result));
  }else if(target.height===null ? Math.abs(result.bodyScale[0]-1)>1e-6 : Math.abs(result.modelHeight-target.height)>0.02)throw Error("Incorrect turbine height "+JSON.stringify(result));
  if(Number.isFinite(result.elevation)&&Math.abs(result.groundZ-result.elevation)>0.05)throw Error("Ground altitude unexpectedly scaled "+JSON.stringify(result));
  console.log("PASS live 3D turbine dimensions",JSON.stringify(result));

  await page.evaluate(async({coords,rpm})=>{
   const {body,rotor}=window.__windScaleTest;
   const current=()=>{
    const hit=[...body.entries()].find(([i,b])=>
     Math.hypot(b.coord[0]-coords[0],b.coord[1]-coords[1])<1e-5&&rotor.has(i));
    return hit&&rotor.get(hit[0]);
   };
   const start=current();
   const end=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{
     map.off("render",sample);
     reject(Error("Timed out measuring rotor rotation"));
    },10000);
    function sample(){
     const next=current();
     if(!next||next.time-start.time<1100)return;
     clearTimeout(timer);
     map.off("render",sample);
     resolve(next);
    }
    map.on("render",sample);
   });
   // The shaft tilt leaves the X row of the rotation matrix unchanged.
   const angle=sample=>Math.atan2(sample.e[8],sample.e[0]);
   const residual=angle(end)-angle(start)+rpm*(end.time-start.time)*2*Math.PI/60000;
   if(Math.abs(Math.atan2(Math.sin(residual),Math.cos(residual)))>0.03)
    throw Error("Rotor rotation does not match "+rpm+" rpm");
  },target);
  console.log("PASS live 3D rotor speed",target.rpm,"rpm");
 }

 // At this low angle a distant Suvorovo turbine is in the 3D view even
 // though its base is beyond the ground bounds and their former margin.
 await page.setViewportSize({width:414,height:850});
 const distant=[27.59873,43.36749];
 await page.evaluate(()=>{
  map.resize();
  map.jumpTo({center:[27.599,43.352],zoom:16.5,pitch:80,bearing:0});
 });
 await page.waitForFunction(()=>map.getTerrain()&&map.transform.elevation>50,undefined,{timeout:60000});
 await page.evaluate(()=>{
  window.__windScaleTest.body.clear();
  window.__windScaleTest.rotor.clear();
  map.jumpTo({zoom:19});
 });
 await page.waitForFunction(([lng,lat])=>{
  if(!map.getTerrain()||lat<=map.getBounds().getNorth()+0.005)return false;
  const {body,rotor}=window.__windScaleTest;
  return [...body.entries()].some(([i,b])=>
   Math.hypot(b.coord[0]-lng,b.coord[1]-lat)<1e-5&&rotor.has(i));
 },distant,{timeout:60000});
 console.log("PASS distant turbine remains in the low-angle 3D view");
}finally{await browser.close();}
