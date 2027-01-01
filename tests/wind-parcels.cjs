const assert=require("node:assert/strict");
const {CATEGORIES,mirrorSha,makeRecord,validateCollection,replace,replaceMany,at,signature,remote,publicReader,encode,decode,BRANCH,FILE,OWNER,REPO,PUBLIC_REPO}=require("../wind-parcels.js");
const revision="a".repeat(40);
// Synthetic test fixture only; not a real cadastral record.
const parcel=id=>({type:"Feature",geometry:{type:"MultiPolygon",coordinates:[[[[25,42],[25.01,42],[25.01,42.01],[25,42],[25,42]]],[[[25.02,42],[25.03,42],[25.03,42.01],[25.02,42]]]]},properties:{cadnum:id,AREA:12345,scope_ekatte:"12345",owner_name:"DO NOT COPY"}});
const id="12345.1.1",other="12345.1.2",admin={province:"Тест",municipality:"Тест",land:"Тест"};
const first=makeRecord(parcel(id),"turbine",admin,revision,"2026-01-01T10:00:00Z");
const before=JSON.stringify(first.geometry);
assert.deepEqual(first.geometry,parcel(id).geometry);
assert.equal(first.properties.owner_name,undefined);
assert.equal(first.properties.AREA,12345);
assert.equal(first.properties.wind_status_bg,CATEGORIES.turbine.bg);
const empty={type:"FeatureCollection",features:[]};
let c=replace(empty,id,first);assert.equal(c.features.length,1);assert.equal(JSON.stringify(at(c,id).geometry),before);
const changed=makeRecord(first,"substation",admin,revision,"2026-01-01T10:01:00Z");
c=replace(c,id,changed);assert.equal(c.features.length,1);assert.equal(at(c,id).properties.wind_status,"substation");assert.equal(JSON.stringify(at(c,id).geometry),before);
assert.equal(replace(c,id,null).features.length,0);
assert.throws(()=>validateCollection({type:"FeatureCollection",features:[first,first]}));
assert.throws(()=>makeRecord({...parcel(id),geometry:{type:"Point",coordinates:[25,42]}},"turbine",admin,revision));
assert.equal(decode(encode(JSON.stringify(c))),JSON.stringify(c));
assert.throws(()=>makeRecord(parcel(id),"unrecognized",admin,revision));
const t="github_pat_unit_test_not_a_real_token";
const otherParcel=makeRecord(parcel(other),"prepared",admin,revision,"2026-01-01T10:02:00Z");
let data=empty,sha="1".repeat(40),nextPutConflict=true,puts=0,reads=0;
function json(obj,status=200){return new Response(JSON.stringify(obj),{status,headers:{"Content-Type":"application/json"}});}
const service=remote(async(url,opts)=>{
 assert.ok(url.endsWith("/user")||url.startsWith("https://api.github.com/repos/"+REPO+"/"));
 assert.equal(opts.headers.Authorization,"Bearer "+t);
 if(url.endsWith("/user"))return json({login:OWNER});
 if(opts.method==="POST"){
  assert.ok(url.endsWith("/git/blobs"));const b=JSON.parse(opts.body);assert.equal(b.content,JSON.stringify(empty)+"\n");assert.equal(b.encoding,"utf-8");
  return json({sha:"66b7952b5620e1b78e0b4962e73e13f1151f6918"},201);
 }
 if(opts.method==="PUT"){
  puts++;const body=JSON.parse(opts.body);assert.equal(body.branch,BRANCH);assert.ok(url.endsWith("/"+FILE));assert.equal(body.sha,sha);
  if(nextPutConflict){nextPutConflict=false;data=replace(data,other,otherParcel);sha="2".repeat(40);return json({},409);}
  data=validateCollection(JSON.parse(decode(body.content)));sha="3".repeat(40);return json({content:{sha}});
 }
 reads++;return json({sha,type:"file",size:JSON.stringify(data).length,encoding:"base64",content:encode(JSON.stringify(data))});
});
(async()=>{
 assert.equal(REPO,"ladenspark-beep/Via-Eolica");assert.equal(PUBLIC_REPO,"Via-Eolica/via-eolica.github.io");assert.equal(service.publicFallback,undefined);
 await assert.rejects(service.read(""),e=>e.code==="permission");assert.equal(reads,0);
 assert.deepEqual((await service.unlock(t)).collection,empty);
 const result=await service.save(t,id,signature(null),first);
 assert.equal(puts,2);assert.equal(result.collection.features.length,2);
 assert.equal(at(result.collection,other).properties.wind_status,"prepared");
 assert.equal(at(result.collection,id).properties.wind_status,"turbine");
 assert.ok(reads>=3);
 await assert.rejects(service.save(t,id,signature(null),changed),e=>e.code==="changed");
 let res=await service.save(t,id,signature(at(data,id)),changed);assert.equal(res.collection.features.length,2);assert.equal(at(res.collection,id).properties.wind_status,"substation");
 res=await service.save(t,id,signature(at(data,id)),null);assert.equal(res.collection.features.length,1);
 const thirdId="12345.1.3",third=makeRecord(parcel(thirdId),"prepared",admin,revision);
 const writesBefore=puts,prior=at(data,other);
 const changes=[{id,expected:signature(null),record:first},{id:thirdId,expected:signature(null),record:third}];
 res=await service.saveMany(t,changes);assert.equal(puts,writesBefore+1);assert.equal(res.collection.features.length,3);
 assert.deepEqual(at(res.collection,other),prior);assert.deepEqual(at(res.collection,thirdId).geometry,parcel(thirdId).geometry);
 assert.deepEqual(at(res.collection,id).geometry,parcel(id).geometry);
 await assert.rejects(service.saveMany(t,[{id,expected:signature(first),record:changed},{id:thirdId,expected:signature(null),record:null}]),e=>e.code==="changed");
 assert.equal(puts,writesBefore+1);assert.equal(at(data,id).properties.wind_status,"turbine");
 assert.throws(()=>replaceMany(data,[{id,expected:signature(first),record:first},{id,expected:signature(first),record:first}]),e=>e.code==="invalid");
 const {resolveBoxParcels}=require("../regional-cadastre.js");
 const layer="ve-ne-cadastre-purpose",source="ve-ne-cadastre",visible=parcel(id),hidden=parcel(other),outOfScope=parcel("54321.1.1");
 visible.properties.usecode="2500";hidden.properties.usecode="2600";outOfScope.properties.scope_ekatte="54321";outOfScope.properties.usecode="2500";
 const hit=(f,l=layer,src=source)=>({layer:{id:l},source:src,properties:{...f.properties},geometry:{type:"Point",coordinates:[25,42]}});
 const originals=new Map([visible,hidden,outOfScope].map(f=>[f.properties.cadnum,f])),byCode=new Map([["12345",admin],["54321",admin]]);
 const selected=resolveBoxParcels([hit(visible),hit(visible),hit(hidden),hit(outOfScope),hit(visible,"other"),hit(visible,layer,"other")],originals,byCode,layer,["12345"],"usecode",["2500"],revision);
 assert.deepEqual(selected.map(x=>x.id),[id]);assert.deepEqual(selected[0].exact.geometry,visible.geometry);
 assert.throws(()=>resolveBoxParcels([hit(visible)],new Map([[id,null]]),byCode,layer,null,null,[],revision),e=>e.code==="geometry");
 console.log("PASS: atomic multi-parcel saves, conflicts reject whole batch, active source/layer/scope/class filtering, deduplication and exact full geometry.");
 const denied=remote(async()=>json({login:"another-account"}));
 await assert.rejects(denied.unlock(t),e=>e.code==="owner");
 await assert.rejects(denied.unlock("classic token"),e=>e.code==="token");
 await assert.rejects(denied.unlock("ghp_fixture"),e=>e.code==="classic");
 for(const [status,stage] of [[401,"identity"],[403,"identity"],[403,"authorize"],[404,"authorize"],[403,"read"],[404,"read"]]){
  const errors=remote(async(url,opts)=>{
   if(url.endsWith("/user")&&stage!=="identity")return json({login:OWNER});
   if(opts.method==="POST"&&stage==="read")return json({sha:"66b7952b5620e1b78e0b4962e73e13f1151f6918"},201);
   return json({},status);
  });
  await assert.rejects(errors.unlock(t),e=>e.code==="permission"&&e.status===status&&e.stage===stage);
 }
 let publishedCommit="4".repeat(40),downloads=0,refs=0,failRef=false;
 const publicService=publicReader(async(url,opts)=>{
  assert.equal(opts.headers?.Authorization,undefined);assert.equal(opts.credentials,"omit");assert.equal(opts.method,undefined);
  if(url.includes("/git/ref/heads/")){refs++;return failRef?json({},403):json({object:{sha:publishedCommit}});}
  assert.ok(url.startsWith("https://raw.githubusercontent.com/"+PUBLIC_REPO+"/"));assert.ok(url.endsWith("/"+FILE));downloads++;return json(data);
 });
 const snapshot=await publicService.read();assert.equal(snapshot.commit,publishedCommit);assert.equal(snapshot.collection.features.length,3);assert.equal(downloads,1);
 assert.equal(await publicService.read(publishedCommit,true),null);assert.equal(downloads,1);
 publishedCommit="5".repeat(40);const next=await publicService.read(snapshot.commit,true);assert.equal(next.commit,publishedCommit);assert.equal(downloads,2);
 failRef=true;await assert.rejects(publicService.read(publishedCommit,true));assert.equal(downloads,2);
 const fallback=await publicService.read();assert.equal(fallback.fallback,true);assert.equal(downloads,3);
 console.log("PASS: anonymous public reads, exact immutable commit URLs, no repeat geometry downloads, automatic version refresh, safe initial fallback.");
 console.log("PASS: original geometry, concurrent merge, owner identity and explicit write-permission preflight; read-only tokens cannot unlock.");
})().catch(err=>{console.error(err);process.exitCode=1;});

// Independent, private historical edit journal: original archive geometry/attributes are immutable.
{
 const {HISTORY_FIELDS,historyView,historyChange,histSig,makeManualHistoryFeature,validHistoryFeature,validateHistoryEdits}=require("../wind-parcels.js");
 const id="WF2013-1",manual="USER-00000000-0000-4000-8000-000000000001";
 const props=Object.fromEntries(HISTORY_FIELDS.map(k=>[k,null]));Object.assign(props,{record_id:id,longitude:25,latitude:42,Investor:"Synthetic archive",is_current:0});
 const f={type:"Feature",id,geometry:{type:"Point",coordinates:[25,42]},properties:props},seed=[f],original=JSON.stringify(seed),date="2026-01-01T00:00:00Z";
 assert.ok(validHistoryFeature(f));let journal={schema_version:1,changes:{}};
 journal=historyChange(journal,id,histSig(null),{notes:"User note",deleted:false,updated_at:date});assert.equal(historyView(seed,journal).get(id).notes,"User note");
 assert.throws(()=>historyChange(journal,id,histSig(null),{notes:"Conflict",deleted:false,updated_at:date}));
 journal=historyChange(journal,id,histSig(journal.changes[id]),{notes:"User note",deleted:true,updated_at:date});assert.ok(historyView(seed,journal).get(id).deleted);
 const add=makeManualHistoryFeature(manual,[26,43],{WF_name:"Synthetic added point",Investor:"Test",No_turbine:"3"});
 assert.ok(validHistoryFeature(add));assert.equal(add.properties.No_turbine,3);assert.equal(add.properties.is_current,null);
 assert.throws(()=>makeManualHistoryFeature(manual,[100,100]));journal=historyChange(journal,manual,histSig(null),{notes:"Added",deleted:false,updated_at:date,feature:add});
 assert.equal(historyView(seed,journal).get(manual).origin,"manual");assert.equal(JSON.stringify(seed),original);
 assert.throws(()=>validateHistoryEdits({schema_version:1,changes:{[id]:{notes:"",deleted:false,updated_at:date,feature:f}}}));
 console.log("PASS: archive attributes and coordinates immutable, manual point, notes, removal, validation and conflict detection.");
}

{const {investorColor}=require("../wind-parcels.js");assert.equal(investorColor("Test"),investorColor(" Test "));assert.notEqual(investorColor("Investor A"),investorColor("Investor B"));assert.equal(investorColor(null),"#8c929b");console.log("PASS: stable investor colours and explicit neutral missing value.");}

{const {registryMan,REG_TABLES,validateRegistryData}=require("../wind-parcels.js");const tables=Object.fromEntries(REG_TABLES.map(k=>[k,[{path:k+"-01.json",count:1,bytes:10,sha256:"a".repeat(64)}]]));const m={schema_version:1,baseline_date:"2026-12-25",review_date:"2026-12-29",tables};assert.equal(registryMan(m),m);const bad=structuredClone(m);bad.tables.projects[0].path="../outside.json";assert.throws(()=>registryMan(bad));assert.throws(()=>validateRegistryData({projects:[],geometries:[]},m));console.log("PASS: registry snapshot manifest validation and invalid data refusal.");}
// Solar PV category and the full set of cadastral attributes.
{const full=parcel(id);Object.assign(full.properties,{parcel:"1",place:"Тест",quarter:"2",cadimm:3,validate:"Тест"});
 const pv=makeRecord(full,"pv",admin,revision,"2026-01-01T10:00:00Z");
 assert.equal(pv.properties.wind_status_bg,"За ФЕЦ");assert.equal(pv.properties.wind_status_en,"For a solar PV plant");
 for(const k of ["parcel","place","quarter","cadimm","validate"])assert.equal(pv.properties[k],full.properties[k]);
 assert.equal(replace({type:"FeatureCollection",features:[]},id,pv).features.length,1);
 console.log("PASS: solar PV category keeps every cadastral attribute.");}
// Parcels still to be reviewed, in the same single file with a 30 MB limit.
{const r=makeRecord(parcel(id),"review",admin,revision,"2026-01-01T10:00:00Z");
 assert.equal(r.properties.wind_status_bg,"За проверка");assert.equal(r.properties.wind_status_en,"To be reviewed");
 assert.equal(require("../wind-parcels.js").MAX_BYTES,30*1024*1024);
 assert.ok(encode("x".repeat(16*1024*1024)));assert.throws(()=>encode("x".repeat(30*1024*1024+1)),e=>e.code==="size");
 console.log("PASS: to-be-reviewed category and the 30 MB single-file limit.");}
// The public mirror omits parcels that are still to be reviewed.
(async()=>{
 const blob=t=>require("crypto").createHash("sha1").update("blob "+Buffer.byteLength(t)+"\0"+t).digest("hex");
 const done=makeRecord(parcel("12345.7.1"),"turbine",admin,revision,"2026-01-01T10:00:00Z"),open_=makeRecord(parcel("12345.7.2"),"review",admin,revision,"2026-01-01T10:00:00Z");
 assert.equal(await mirrorSha({type:"FeatureCollection",features:[done,open_]},"source"),blob(JSON.stringify({type:"FeatureCollection",features:[done]})+"\n"));
 assert.equal(await mirrorSha({type:"FeatureCollection",features:[done]},"source"),"source");
 console.log("PASS: public mirror excludes parcels to be reviewed.");
})().catch(err=>{console.error(err);process.exitCode=1;});
