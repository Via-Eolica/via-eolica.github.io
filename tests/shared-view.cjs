const assert=require('node:assert/strict');
const S=require('../shared-view.js');
class Input{
 constructor({id='',type='checkbox',value='on',checked=false,dataset={},tagName='INPUT',options=[],min='0',max='100',explicit=false,synthetic=false}={}){Object.assign(this,{id,type,value,checked,dataset,tagName,options,min,max,explicit});this.classList={contains:n=>synthetic&&n==='ve-flat-main-check'};this.events=[];}
 hasAttribute(k){return k==='value'&&this.explicit;}
 dispatchEvent(e){this.events.push(e.type);}
}
const project=new Input({dataset:{project:'wind-east'},checked:true}),master=new Input({id:'veWindProjectsToggle',checked:true}),phys=new Input({dataset:{usagebul:'Нива'}}),opacity=new Input({type:'range',value:'34'}),main=new Input({id:'vePhysicalEnabled',checked:true}),fake=new Input({synthetic:true}),scope=new Input({tagName:'SELECT',value:'001',options:[{value:'001'},{value:'002'}]});
const panels={veWindProjectsPanel:[master,project],vePhysicalPanel:[main,fake,phys,opacity,scope]};
const doc={getElementById:id=>panels[id]?{querySelectorAll:()=>panels[id]}:null};
const snapshot=S.snapshotControls(doc);
assert.deepEqual(snapshot,[['veWindProjectsPanel/project:wind-east',1],['vePhysicalPanel/i:vePhysicalEnabled',1],['vePhysicalPanel/usagebul:Нива',0],['vePhysicalPanel/r:0','34'],['vePhysicalPanel/s:0','001']]);
project.checked=false;main.checked=false;phys.checked=true;opacity.value='90';scope.value='002';
const restore=Object.fromEntries(S.controls(doc));for(const [key,value]of snapshot)assert.equal(S.restoreControl(restore[key],value,Event),true);
assert.equal(project.checked,true);assert.equal(main.checked,true);assert.equal(phys.checked,false);assert.equal(opacity.value,'34');assert.equal(scope.value,'001');assert.deepEqual(opacity.events,['input','change']);assert.deepEqual(phys.events,['change']);
S.restoreControl(restore['vePhysicalPanel/r:0'],120,Event);assert.equal(opacity.value,'34');assert.equal(S.restoreControl(restore['vePhysicalPanel/s:0'],'invalid',Event),false);
const cam=[28.43244444,43.42424444,15.123456,72.45,-132.341];assert.deepEqual(S.captureCamera({getCenter:()=>({lng:cam[0],lat:cam[1]}),getZoom:()=>cam[2],getPitch:()=>cam[3],getBearing:()=>cam[4]}),cam);assert(S.validCamera(cam));assert(!S.validCamera([1,100,12,70,0]));assert(!S.validCamera([1,2,NaN,70,0]));
assert.deepEqual(JSON.parse(JSON.stringify(snapshot)),snapshot);
console.log('Passed: stable thematic IDs, independent on/off state, filters, opacity, scope, exact camera, and invalid input checks.');
