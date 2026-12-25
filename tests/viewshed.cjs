/* Synthetic, deterministic tests; no remote DEM needed. */
'use strict';
const assert=require('node:assert/strict');
const C=require('../viewshed-core.js');
function feature(id,coordinates,properties){return {id,geometry:{type:'Point',coordinates},properties};}
const existing={features:[feature('a',[28,43],{farm_code:'kaliakra',farm_name:'Калиакра',height_m:999}),feature('b',[28.01,43],{farm_code:'kaliakra',farm_name:'Калиакра'}),feature('c',[28.02,43],{farm_code:'kaliakra',audit_status:'pad_components'}),feature('d',[28.03,43],{farm_code:'kaliakra',audit_status:'demolished'}),feature('c2',[28.01,43],{farm_code:'kaliakra'}),feature('unknown',[27,43],{})]};
const projects={projects:[{id:'p',name:'Проект P'}],features:[feature('p1',[27,43],{project_id:'p'}),feature('p2',[27.01,43],{project_id:'p',height_m:200})]};
const groups=C.parks(existing,projects);
assert.equal(groups.length,2);assert.equal(groups[0].turbines.length,2);assert.equal(groups[0].turbines[0].height,99.7);assert.equal(C.PROJECT_MODEL.name,'Vestas V172-7.2 MW');
for(const t of groups[1].turbines){assert.equal(t.height,252);assert.equal(t.hub,166);assert.equal(t.rotor,172);assert.equal(t.quality,'project-scenario');}
const catalogue=require('node:fs').existsSync(require('node:path').join(__dirname,'../data/wind-projects.geojson'))?JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname,'../data/wind-projects.geojson'),'utf8')):null;
if(catalogue){for(const f of catalogue.features){const t=C.tip(f);assert.equal(t.height,252);assert.equal(t.rotor,172);assert.equal(t.hub,166);}console.log('PASS: Vestas model for all',catalogue.features.length,'catalogued project features');}
assert.equal(C.terrainHeight(128,0,0),0);assert.equal(C.terrainHeight(128,100,128),100.5);
const pos=C.project(27.5,43);assert.deepEqual(C.unproject(...pos).map(v=>Math.round(v*1000)/1000),[27.5,43]);
const define=(points,radius=1000,cell=50)=>C.createGrid(points,radius,cell);
const base={lon:27.5,lat:43,height:100};
const grid=define([base]);
const at=(g,dx,dy)=>Math.floor((g.points[0].y+dy/g.scale-g.minY)/g.pixel)*g.width+Math.floor((g.points[0].x+dx/g.scale-g.minX)/g.pixel);
const run=(g,sample,radius=1000,eyeHeight=1.7,step=10)=>C.analyze({grid:g,radius,eyeHeight,step,sample});
let a=run(grid,()=>0);assert.equal(a.visible[at(grid,800,0)],1);assert.equal(a.covered[0],0);assert.equal(a.unknown[at(grid,800,0)],0);
const x0=grid.points[0].x;
a=run(grid,(x,y)=>x>x0+250/grid.scale&&x<x0+400/grid.scale?200:0);
assert.equal(a.visible[at(grid,800,0)],0,'ridge blocks eastern view');assert.equal(a.visible[at(grid,-800,0)],1,'opposite direction unchanged');
a=run(grid,(x,y)=>x>x0+250/grid.scale&&x<x0+400/grid.scale?NaN:0);assert.equal(a.unknown[at(grid,800,0)],1,'missing terrain must not be hidden or visible');assert.equal(a.visible[at(grid,800,0)],0);
const double=define([base,{...base,lon:base.lon+.002}]);a=run(double,()=>0);assert.equal(a.visible[at(double,600,0)],2,'cumulative count');assert.equal(a.covered[at(double,600,0)],2);assert.equal(a.visible[at(double,-950,0)],1,'per-turbine radius');
assert.equal(a.parkVisible[at(double,600,0)],1,'two turbines in same park');
const twoParks=define([{...base,parkIndex:0},{...base,lon:base.lon+.002,parkIndex:1}]);
const cumulative=run(twoParks,()=>0);assert.equal(cumulative.parkVisible[at(twoParks,600,0)],2,'two visible wind farms');
const colored=C.colorize(a,2);assert.equal(colored.rgba.length,double.width*double.height*4);assert.equal(colored.stats.maxVisible,2);assert.equal(colored.stats.unknownCells,0);
const far=define([{...base,height:1.7}],20000,400);a=run(far,()=>0,20000,1.7,100);assert.equal(a.visible[at(far,18000,0)],0,'curvature blocks distant low target');assert.equal(a.visible[at(far,1000,0)],1);
// Canopy heights obstruct the sightline without raising the turbine or observer above ground.
const chmRun=canopySample=>C.analyze({grid,radius:1000,eyeHeight:1.7,step:10,sample:()=>0,canopySample});
const forestBelt=(x,y)=>x>x0+650/grid.scale&&x<x0+780/grid.scale?30:0;
const screened=chmRun(forestBelt);
assert.equal(screened.visible[at(grid,800,0)],0,'canopy along sightline screens turbine');
assert.equal(screened.visible[at(grid,-800,0)],1,'opposite direction remains visible');
const localIndex=at(grid,800,0),localX=grid.minX+(localIndex%grid.width+.5)*grid.pixel,localY=grid.minY+(Math.floor(localIndex/grid.width)+.5)*grid.pixel;
const localForest=(x,y)=>Math.hypot(x-localX,y-localY)<1?30:0;
assert.equal(chmRun(localForest).visible[at(grid,800,0)],0,'observer remains below opaque canopy');
const missingCanopy=(x,y)=>x>x0+650/grid.scale&&x<x0+780/grid.scale?NaN:0;
assert.equal(chmRun(missingCanopy).unknown[at(grid,800,0)],1,'missing CHM path is unknown');
const noForest=chmRun(()=>0);
assert.deepEqual(noForest.visible,run(grid,()=>0).visible,'zero recorded canopy preserves bare terrain');
console.log('PASS: canopy path screening, local observer screen, missing CHM, zero canopy');
console.log('PASS: farm grouping, source heights, DEM decoder, projections, flat terrain, ridge shadow, missing DEM, cumulative counts, radii, curvature, raster colors');
