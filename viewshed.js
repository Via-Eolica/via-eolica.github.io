/* Via Eolica - Visibility analysis panel for cumulative wind-farm viewsheds. GPL-3.0-or-later. */
(function(){
'use strict';
const C=window.VeViewshedCore,SOURCE='ve-viewshed-source',LAYER='ve-viewshed-raster';
const tr=(bg,en)=>document.documentElement.lang?.toLowerCase().startsWith('en')?en:bg;
function getMap(){try{return typeof map!=='undefined'&&map?.getStyle?map:window.map;}catch(_){return window.map;}}
function element(tag,props={},children=[]){const e=document.createElement(tag);Object.assign(e,props);e.append(...children);return e;}
function init(){
  const m=getMap(),menu=document.getElementById('veToolsMenu');
  if(!m||!menu||!C){setTimeout(init,250);return;}
  if(document.getElementById('veViewshedMenuButton'))return;
  const style=element('style',{textContent:`
    #veViewshedPanel{position:fixed;left:62px;top:66px;z-index:90;width:min(350px,calc(100vw - 80px));max-height:calc(100dvh - 100px);overflow:auto;box-sizing:border-box;padding:14px;display:grid;gap:10px;background:var(--glass-bg,#fff);color:var(--fg,#17252d);border:1px solid var(--border,#bbb);border-radius:16px;box-shadow:var(--shadow,0 6px 25px #0003);backdrop-filter:blur(16px);font:13px/1.35 system-ui,sans-serif}
    :root[data-theme=dark] #veViewshedPanel{background:var(--glass-bg,#202930);color:#eaf1f5}
    #veViewshedPanel[hidden],#veViewshedPanel [hidden]{display:none!important}
    #veViewshedPanel .ve-vs-head,#veViewshedPanel .ve-vs-buttons,#veViewshedPanel .ve-vs-grid{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    #veViewshedPanel .ve-vs-head{justify-content:space-between;font-size:16px}
    #veViewshedPanel .ve-vs-field{display:flex;flex-direction:column;gap:4px;min-width:0}
    #veViewshedPanel .ve-vs-grid>.ve-vs-field{flex:1;min-width:90px}
    #veViewshedPanel input[type=number],#veViewshedPanel select{width:100%;box-sizing:border-box;min-height:34px;border:1px solid var(--border,#bfc9cf);border-radius:8px;background:transparent;color:inherit;padding:5px;font:inherit}
    #veViewshedPanel input[type=checkbox]{width:auto;accent-color:#176b73;margin:0 6px 0 0;vertical-align:middle}
    #veViewshedPanel .ve-vs-canopy{display:grid;gap:4px;padding:8px;border:1px solid var(--border,#bfc9cf);border-radius:8px}
    #veViewshedPanel select option,#veViewshedPanel select optgroup{background:var(--panel-bg,#fff);color:#142b36}
    #veViewshedPanel button{font:inherit;min-height:34px;cursor:pointer}
    #veViewshedPanel button:disabled{opacity:.55;cursor:default}
    #veViewshedRun{background:#176b73;color:#fff;border:1px solid #176b73;border-radius:8px;padding:7px 12px;font-weight:600;flex:1}
    #veViewshedPanel progress,#veViewshedPanel input[type=range]{width:100%;accent-color:#176b73;margin:0}
    #veViewshedPanel small{font-size:11.5px;line-height:1.35;opacity:.83;overflow-wrap:anywhere}
    #veViewshedPanel .ve-vs-selection{display:grid;gap:6px;max-height:160px;overflow:auto}#veViewshedPanel .ve-vs-park{padding:7px;border:1px solid var(--border,#bfc9cf);border-radius:8px;display:grid;gap:5px}#veViewshedPanel .ve-vs-legend{display:grid;grid-template-columns:1fr;gap:4px;padding:7px 9px;border:1px solid var(--border,#bfc9cf);border-radius:8px;font-variant-numeric:tabular-nums}
    #veViewshedPanel .ve-vs-swatch{display:inline-block;width:32px;height:13px;border:1px solid #0003;border-radius:2px;box-sizing:border-box;flex:none}
    #veViewshedPanel .ve-vs-legend-row{display:flex;gap:8px;align-items:center;min-height:17px}
    #veViewshedPanel .ve-vs-zero .ve-vs-swatch{background:transparent;border:1px dashed currentColor}
    #veViewshedPanel .ve-vs-unknown{border-top:1px solid var(--border,#bfc9cf);margin-top:3px;padding-top:6px}
    @media(max-width:600px){#veViewshedPanel{left:10px;right:54px;top:auto;bottom:18px;width:auto;max-height:58dvh;padding:12px}}
  `});document.head.append(style);
  const button=element('button',{id:'veViewshedMenuButton',type:'button',className:'pbtn'});
  const row=menu.querySelector('.prow')||menu;row.prepend(button);
  const panel=element('section',{id:'veViewshedPanel',hidden:true});panel.setAttribute('aria-label',tr('Анализ на видимостта','Visibility analysis'));
  const title=element('strong'),close=element('button',{type:'button',className:'pbtn',textContent:'×'});close.setAttribute('aria-label','Close / Затвори');
  const head=element('div',{className:'ve-vs-head'},[title,close]);
  const park=element('select',{id:'veViewshedPark'}),parkLabel=element('span'),count=element('small');
  const parkList=element('div',{className:'ve-vs-selection'});const parkField=element('label',{className:'ve-vs-field'},[parkLabel,park,count]);
  function selectField(values,initial){const select=element('select');for(const v of values)select.append(element('option',{value:String(v),textContent:String(v)}));select.value=String(initial);return select;}
  const radius=selectField([5,10,15,20,30,40],10),cell=selectField([50,100,200,400],100),eye=element('input',{type:'number',min:'0',max:'20',step:'0.1',value:'1.7'});
  const rLabel=element('span'),cLabel=element('span'),eLabel=element('span');
  const settings=element('div',{className:'ve-vs-grid'},[[rLabel,radius],[cLabel,cell],[eLabel,eye]].map(a=>element('label',{className:'ve-vs-field'},a)));
  const canopy=element('input',{id:'veViewshedCanopy',type:'checkbox',checked:true}),canopyLabel=element('span'),canopyNote=element('small');
  const canopyField=element('div',{className:'ve-vs-canopy'},[element('label',{},[canopy,canopyLabel]),canopyNote]);
  const target=element('select'),targetLabel=element('span');
  const targetField=element('label',{className:'ve-vs-field'},[targetLabel,target]);
  const run=element('button',{id:'veViewshedRun',type:'button'}),cancel=element('button',{type:'button',className:'pbtn',hidden:true}),clear=element('button',{type:'button',className:'pbtn'});
  const actions=element('div',{className:'ve-vs-buttons'},[run,cancel,clear]);
  const progress=element('progress',{hidden:true,value:0,max:1});
  const status=element('div',{id:'veViewshedStatus'});status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const stats=element('div'),legend=element('div',{className:'ve-vs-legend'}),inspect=element('div'),note=element('small');
  const opacity=element('input',{id:'veViewshedOpacity',type:'range',min:'0',max:'100',step:'1',value:'60'}),opacityLabel=element('span');
  const opField=element('label',{className:'ve-vs-field'},[opacityLabel,opacity]);
  const fit=element('button',{type:'button',className:'pbtn'}),download=element('button',{type:'button',className:'pbtn'}),mode=element('select'),modeLabel=element('span');const modeField=element('label',{className:'ve-vs-field'},[modeLabel,mode]);
  const zonalButton=element('button',{id:'veViewshedZonalStats',type:'button',className:'pbtn'});
  zonalButton.onclick=()=>{if(window.veOpenViewshedStatistics?.())panel.hidden=true;else status.textContent=tr('Статистиката още не е заредена.','Statistics are not ready yet.');};
  const resultBox=element('div',{hidden:true},[modeField,stats,legend,opField,element('div',{className:'ve-vs-buttons'},[fit,download,zonalButton]),inspect]);resultBox.style.cssText='display:grid;gap:8px';
  panel.append(head,parkField,targetField,parkList,settings,canopyField,actions,progress,status,resultBox,note);document.body.append(panel);
  let catalog=[],catalogLoading=false,catalogFailures=[],worker=null,result=null,display=null,revision=0;const selection=new Map();let sharedRestore=null;
  const fmt=(n,d=1)=>Number(n).toLocaleString(document.documentElement.lang||'bg',{maximumFractionDigits:d});
  const selected=()=>[...selection.values()].map(s=>({scenario:s,park:catalog.find(p=>p.id===s.id)})).filter(s=>s.park);
  const targetHeight=t=>target.value==='hub'?t.hub:t.height;
  function options(select,items){const value=select.value;select.replaceChildren(...items.map(([v,name])=>element('option',{value:v,textContent:name})));if(items.some(([v])=>v===value))select.value=value;}
  function localize(){
    button.textContent=title.textContent=tr('Анализ на видимостта','Visibility analysis');
    parkLabel.textContent=tr('Добави ветропарк','Add wind farm');rLabel.textContent=tr('Радиус (км)','Radius (km)');
    cLabel.textContent=tr('Клетка (м)','Cell (m)');eLabel.textContent=tr('Наблюдател (м)','Eye height (m)');
    canopyLabel.textContent=tr('Отчитай височината на растителността','Include vegetation height');
    canopy.setAttribute('aria-label',canopyLabel.textContent);
    canopyNote.textContent=tr('Meta/WRI CHMv2 · растителността се приема за непрозрачна. Нула = няма отчетена височина (може да е липса на данни).','Meta/WRI CHMv2 · canopy is treated as opaque. Zero = no recorded height (may include data gaps).');
    targetLabel.textContent=tr('Видимост до','Visibility to');options(target,[['tip',tr('Максимален връх на лопатка','Maximum blade tip')],['hub',tr('Главина / гондола','Hub / nacelle')]]);
    modeLabel.textContent=tr('Показване на','Display');options(mode,[['turbines',tr('Брой видими турбини','Number of visible turbines')],['parks',tr('Брой видими паркове','Number of visible wind farms')]]);download.textContent=tr('Експорт CSV','Export CSV');zonalButton.textContent=tr('Статистика по административен обхват','Statistics by administrative scope');
    run.textContent=tr('Изчисли','Calculate');cancel.textContent=tr('Спри','Cancel');clear.textContent=tr('Изчисти','Clear');
    updateOpacityLabel();fit.textContent=tr('Покажи обхвата','Zoom to result');
    for(const [control,label] of [[park,parkLabel],[radius,rLabel],[cell,cLabel],[eye,eLabel],[target,targetLabel],[mode,modeLabel]])control.setAttribute('aria-label',label.textContent);
    note.textContent=tr('Теоретична видимост на избраната височина на турбината при дадена височина на наблюдателя; релеф Terrarium (Mapzen/AWS), кривина на Земята, без атмосферна рефракция и сгради. Радиусът е около всяка ВГ; броят е от включените в анализа ВГ.','Theoretical visibility to the selected turbine height at the chosen eye height; Terrarium terrain (Mapzen/AWS), Earth curvature, no atmospheric refraction or buildings. Radius applies to each turbine.');
    renderCatalog();updatePark();if(result)renderResult();
  }
  function renderCatalog(){
    park.replaceChildren(element('option',{value:'',textContent:tr('Изберете ветропарк','Select wind farm')}));
    for(const kind of ['existing','project']){
      const group=element('optgroup',{label:kind==='existing'?tr('Изградени паркове','Existing farms'):tr('Проектни паркове','Proposed farms')});
      for(const p of catalog.filter(p=>p.kind===kind&&!selection.has(p.id)))group.append(element('option',{value:p.id,textContent:p.name+' · '+p.turbines.length}));
      if(group.children.length)park.append(group);
    }
    park.value='';
  }
  function updatePark(){
    const chosen=selected();parkList.replaceChildren();let total=0;
    for(const {scenario:q,park:p} of chosen){
      total+=p.turbines.length;const missing=p.turbines.filter(t=>targetHeight(t)==null).length;
      const estimates=p.turbines.filter(t=>['typical','park-model'].includes(t.quality)).length;
      const label=element('strong',{textContent:p.name+' · '+p.turbines.length+' '+tr('ВГ','WTGs')});
      const remove=element('button',{type:'button',className:'pbtn',textContent:'×',disabled:!!worker});remove.setAttribute('aria-label',tr('Премахни ','Remove ')+p.name);
      remove.onclick=()=>{selection.delete(p.id);forget();status.textContent='';renderCatalog();updatePark();};
      const header=element('div',{className:'ve-vs-head'},[label,remove]);header.style.fontSize='13px';
      const check=element('input',{type:'checkbox',checked:q.override,disabled:!!worker});
      const checkLabel=element('label',{},[check,document.createTextNode(tr(' Ръчен сценарий за всички ВГ',' Manual scenario for all turbines'))]);
      check.onchange=()=>{q.override=check.checked;forget();updatePark();};
      const model=C.PROJECT_MODEL,reference=p.referenceModel;
      const meta=element('small',{textContent:p.kind==='project'?tr(`Сценарий: ${model.name} · HH ${model.hub} м · RD ${model.rotor} м · връх ${model.tip} м (не е потвърдено по преписка)`,`Scenario: ${model.name} · HH ${model.hub} m · RD ${model.rotor} m · tip ${model.tip} m (not verified permit data)`):tr(`${missing} без височина за този режим · ${estimates} типични/паркови параметри`,`${missing} missing height for this mode · ${estimates} typical/farm-model heights`)});
      const card=element('div',{className:'ve-vs-park'},[header,meta,checkLabel]);
      if(reference){
        meta.textContent=tr(`Първоначален модел: ${reference.name} · HH ~${reference.hub} м · RD ${reference.rotor} м · връх ~${reference.tip} м. След подмяна - непотвърдени параметри.`,`Original model: ${reference.name} · HH ~${reference.hub} m · RD ${reference.rotor} m · tip ~${reference.tip} m. Post-replacement parameters unverified.`);
        const sources=element('small',{},[document.createTextNode(tr('Източници: ','Sources: ')),element('a',{href:reference.sources[0],target:'_blank',rel:'noopener noreferrer',textContent:'ДКЕВ 2010'}),document.createTextNode(' · '),element('a',{href:reference.sources[1],target:'_blank',rel:'noopener noreferrer',textContent:'ДКЕВ 2011'}),document.createTextNode(' · '),element('a',{href:reference.ownerSource,target:'_blank',rel:'noopener noreferrer',textContent:'Renalfa IPP'})]);
        sources.style.color='inherit';for(const a of sources.querySelectorAll('a'))a.style.color='inherit';
        card.append(sources);
      }
      if(missing||q.override){
        const hh=element('input',{type:'number',min:'1',max:'300',step:'0.1',value:q.hh,disabled:!!worker});
        const rd=element('input',{type:'number',min:'1',max:'350',step:'0.1',value:q.rd,disabled:!!worker});
        hh.oninput=()=>{q.hh=hh.value;forget();};rd.oninput=()=>{q.rd=rd.value;forget();};
        const fields=[element('label',{className:'ve-vs-field'},[element('span',{textContent:tr('HH - главина (м)','HH - hub (m)')}),hh])];
        if(target.value==='tip')fields.push(element('label',{className:'ve-vs-field'},[element('span',{textContent:tr('RD - ротор (м)','RD - rotor (m)')}),rd]));
        card.append(element('div',{className:'ve-vs-grid'},fields),element('small',{textContent:q.override?tr('Сценарий: замества параметрите само за анализа.','Scenario: overrides dimensions for this calculation only.'):tr('Прилага се само за ВГ без нужната височина.','Applies only to turbines missing the required height.')}));
      }
      parkList.append(card);
    }
    count.textContent=chosen.length?tr(`${chosen.length} парка · ${total} ВГ`,`${chosen.length} farms · ${total} turbines`):'';
    run.disabled=!chosen.length||!!worker;
  }
  async function loadCatalog(){
    if(catalogLoading||catalog.length&&!catalogFailures.length)return;
    catalogLoading=true;status.textContent=tr('Зареждане на парковете…','Loading wind farms…');
    const read=async(url)=>{const r=await fetch(url);if(!r.ok)throw Error('HTTP '+r.status);const d=await r.json();if(d.type!=='FeatureCollection'||!Array.isArray(d.features))throw Error('Invalid GeoJSON');return d;};
    const results=await Promise.allSettled([read('data/wind-existing.geojson?v=4'),read('data/wind-projects.geojson?v=2')]);
    catalogFailures=results.map((r,i)=>r.status==='rejected'?i:null).filter(x=>x!==null);
    catalog=C.parks(...results.map(r=>r.status==='fulfilled'?r.value:null));
    catalogLoading=false;renderCatalog();updatePark();
    status.textContent=catalogFailures.length?tr('Част от каталозите не се заредиха. Отворете панела отново за повторен опит.','Some catalogues failed to load. Reopen this panel to retry.'):catalog.length?'':tr('Няма групирани паркове.','No grouped wind farms.');
  }
  function open(){panel.hidden=false;menu.hidden=true;document.getElementById('veToolsButton')?.setAttribute('aria-expanded','false');loadCatalog();}
  button.onclick=e=>{e.stopPropagation();open();};
  close.onclick=()=>{panel.hidden=true;};
  function stop(message){if(message&&sharedRestore){sharedRestore=null;panel.hidden=false;}if(worker){worker.terminate();worker=null;}progress.hidden=cancel.hidden=true;for(const e of [park,radius,cell,eye,target,canopy])e.disabled=false;updatePark();if(message)status.textContent=message;}
  function removeLayer(){try{if(m.getLayer(LAYER))m.removeLayer(LAYER);if(m.getSource(SOURCE))m.removeSource(SOURCE);}catch(e){console.warn('Visibility layer',e);}}
  function forget(){removeLayer();result=null;display=null;resultBox.hidden=true;inspect.textContent='';window.dispatchEvent(new Event('ve-viewshed-result'));}
  clear.onclick=()=>{stop();forget();status.textContent='';};
  cancel.onclick=()=>stop(tr('Анализът е прекъснат.','Analysis cancelled.'));
  park.onchange=()=>{if(!park.value)return;const entry=catalog.find(p=>p.id===park.value),preset=entry?.kind==='project'?C.PROJECT_MODEL:entry?.referenceModel;selection.set(park.value,{id:park.value,hh:preset?String(preset.hub):'',rd:preset?String(preset.rotor):'',override:false});forget();renderCatalog();updatePark();status.textContent='';};
  target.onchange=()=>{forget();updatePark();status.textContent='';};
  for(const field of [radius,cell,eye,canopy])field.onchange=()=>{forget();status.textContent='';};
  const errors={WORK_LIMIT:['Изчислението е твърде голямо. Увеличете клетката или намалете радиуса.','Calculation too large. Increase cell size or reduce radius.'],DEM_EXTENT_LIMIT:['Територията е твърде голяма. Намалете радиуса.','Area too large. Reduce radius.'],CHM_UNAVAILABLE:['Слоят с височина на растителността не се зареди. Опитайте отново или изключете растителността за анализ само по релеф.','Vegetation heights could not be loaded. Retry or disable vegetation for terrain-only analysis.'],DEM_UNAVAILABLE:['DEM плочките не се заредиха. Опитайте отново.','DEM tiles could not be loaded. Try again.'],UNSUPPORTED_BROWSER:['Браузърът не поддържа необходимия фонов графичен режим.','This browser does not support background image decoding.'],INVALID_DEM:['DEM източникът не е съвместим.','Incompatible elevation source.']};
  run.onclick=()=>{
    const chosen=selected();if(!chosen.length||worker)return;
    const eyeHeight=Number(eye.value),turbines=[],assumptions=[];
    for(const [parkIndex,{park:p,scenario:q}] of chosen.entries()){
      const missing=p.turbines.some(t=>targetHeight(t)==null),manual=missing||q.override;
      const hh=Number(q.hh),rd=Number(q.rd);
      if(manual&&(!q.hh||!Number.isFinite(hh)||hh<1||hh>300||(target.value==='tip'&&(!q.rd||!Number.isFinite(rd)||rd<1||rd>350)))){
        status.textContent=tr('Въведете валидни HH/RD за: ','Enter valid HH/RD for: ')+p.name;return;
      }
      const h=target.value==='hub'?hh:hh+rd/2;
      if(manual)assumptions.push({park:p.name,hh,rd:target.value==='tip'?rd:null,override:q.override});
      for(const t of p.turbines)turbines.push({...t,parkIndex,height:q.override||targetHeight(t)==null?h:targetHeight(t)});
    }
    if(!eye.value||!Number.isFinite(eyeHeight)||eyeHeight<0||eyeHeight>20){status.textContent=tr('Въведете височина на наблюдателя от 0 до 20 м.','Enter an eye height from 0 to 20 m.');return;}
    const dem=m.getStyle()?.sources?.dem;
    const template=dem?.tiles?.[0];
    if(dem?.encoding!=='terrarium'||dem.tileSize!==256||!template){status.textContent=tr(...errors.INVALID_DEM);return;}
    forget();
    try{worker=new Worker('viewshed-worker.js?v=5');}catch(e){status.textContent=tr('Фоновият анализ не може да стартира.','Could not start background analysis.');return;}
    const thisWorker=worker;
    const metadata={historicalVetrokom:chosen.some(({park:p,scenario:q})=>p.id==='existing:vetrokom'&&!q.override),includeCanopy:canopy.checked,projectScenario:chosen.some(({park:p,scenario:q})=>p.kind==='project'&&!q.override),park:chosen.map(({park:p})=>p.name).join(' · '),n:turbines.length,parkCount:chosen.length,radius:Number(radius.value),eyeHeight,target:target.value,assumptions};
    for(const e of [park,radius,cell,eye,target,canopy])e.disabled=true;
    updatePark();run.disabled=true;cancel.hidden=progress.hidden=false;progress.value=0;
    status.textContent=tr('Подготовка на DEM…','Preparing DEM…');
    worker.onmessage=e=>{
      if(worker!==thisWorker)return;
      const d=e.data;
      if(d.type==='dem'||d.type==='chm'||d.type==='analysis'){
        progress.max=d.total;progress.value=d.done;
        status.textContent=d.type==='dem'?tr(`DEM плочки: ${d.done}/${d.total} · грешки: ${d.failed}`,`DEM tiles: ${d.done}/${d.total} · failures: ${d.failed}`):d.type==='chm'?tr(`Растителност CHM: ${d.done}/${d.total} · грешки: ${d.failed}`,`Vegetation CHM: ${d.done}/${d.total} · failures: ${d.failed}`):tr(`Изчисляване на ВГ: ${d.done}/${d.total}`,`Calculating turbines: ${d.done}/${d.total}`);
      }else if(d.type==='error')stop(errors[d.message]?tr(...errors[d.message]):tr('Грешка при анализа: ','Analysis failed: ')+d.message);
      else if(d.type==='result'){
        const restored=sharedRestore;sharedRestore=null;stop();result={...d,metadata};
        try{
          mode.value=restored?.mode==='parks'?'parks':'turbines';applyResultMode();if(!restored)zoomResult();else if(!restored.panelOpen)panel.hidden=true;window.dispatchEvent(new Event('ve-viewshed-result'));
          status.textContent=d.failed||d.chm?.failed||d.chm?.missing?tr(`Завършен с липсващи данни: DEM ${d.failed}, CHM ${d.chm?.failed||0} плочки; несигурните клетки са отделно оцветени.`,`Completed with missing data: DEM ${d.failed}, CHM ${d.chm?.failed||0} tiles; uncertain cells are shown separately.`):tr('Анализът е готов.','Analysis complete.');
        }catch(e){forget();status.textContent=tr('Резултатът не може да се визуализира: ','Could not display result: ')+e.message;}
      }
    };
    worker.onerror=e=>stop(tr('Грешка във фоновия анализ: ','Background analysis failed: ')+(e.message||''));
    worker.postMessage({turbines,radius:metadata.radius*1000,eyeHeight,cell:Number(cell.value),template,maxZoom:Math.min(13,dem.maxzoom??13),includeCanopy:metadata.includeCanopy});
  };
  // Terrain draping expects ordinary XYZ raster tiles. A MapLibre image
  // source is a single tile with an arbitrary geographic quad and can be
  // clipped when the terrain renderer reprojects it onto different DEM tiles.
  // Generate standard tiles locally from the complete in-memory result grid.
  const TILE=256,scheme='veviewshed';
  let protocolReady=false;
  async function encodeTile(r,z,x,y){
    const g=r.extent,w=g.width,h=g.height,unit=C.WORLD/2**z,step=unit/TILE;
    const rgba=new Uint8ClampedArray(TILE*TILE*4);
    const sx=new Int32Array(TILE),sy=new Int32Array(TILE);
    for(let i=0;i<TILE;i++){
      sx[i]=Math.floor((x*unit+(i+.5)*step-g.minX)/g.pixel);
      sy[i]=Math.floor((y*unit+(i+.5)*step-g.minY)/g.pixel);
    }
    for(let j=0;j<TILE;j++){
      const row=sy[j];if(row<0||row>=h)continue;
      for(let i=0;i<TILE;i++){
        const col=sx[i];if(col<0||col>=w)continue;
        const src=(row*w+col)*4,dst=(j*TILE+i)*4;
        rgba[dst]=r.rgba[src];rgba[dst+1]=r.rgba[src+1];rgba[dst+2]=r.rgba[src+2];rgba[dst+3]=r.rgba[src+3];
      }
    }
    const canvas=typeof OffscreenCanvas==='function'?new OffscreenCanvas(TILE,TILE):element('canvas',{width:TILE,height:TILE});
    canvas.getContext('2d').putImageData(new ImageData(rgba,TILE,TILE),0,0);
    const blob=canvas.convertToBlob?await canvas.convertToBlob({type:'image/png'}):await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('PNG encoding failed')),'image/png'));
    return blob.arrayBuffer();
  }
  function ensureProtocol(){
    if(protocolReady)return;
    const ml=window.maplibregl;if(!ml?.addProtocol)throw Error('Raster tile protocol unavailable');
    ml.addProtocol(scheme,async (request,controller)=>{
      const match=/^veviewshed:\/\/(\d+)\/(\d+)\/(\d+)\/(\d+)$/.exec(request.url),r=display;
      if(!match||!r||Number(match[1])!==r.revision||controller?.signal?.aborted)throw new DOMException('Aborted','AbortError');
      const [z,x,y]=match.slice(2).map(Number);
      if(z<0||z>24||x>=2**z||y>=2**z)throw Error('Invalid visibility tile');
      const key=z+'/'+x+'/'+y;
      let pending=r.cache.get(key);
      if(!pending){
        pending=encodeTile(r,z,x,y).catch(error=>{r.cache.delete(key);throw error;});
        r.cache.set(key,pending);
        while(r.cache.size>96)r.cache.delete(r.cache.keys().next().value);
      }else{r.cache.delete(key);r.cache.set(key,pending);}
      const data=await pending;
      if(controller?.signal?.aborted||display!==r)throw new DOMException('Aborted','AbortError');
      return {data:data.slice(0)};
    });
    protocolReady=true;
  }
  function restoreLayer(){
    if(!result||!display||!m.getStyle()||m.getLayer(LAYER))return;
    ensureProtocol();
    const g=result.extent,sw=C.unproject(g.minX,g.maxY),ne=C.unproject(g.maxX,g.minY);
    // Four to eight native texture pixels per analysis cell; overzooming
    // uses nearest-neighbour rendering and never recalculates the analysis.
    const maxzoom=Math.max(0,Math.min(24,Math.ceil(Math.log2(C.WORLD/(TILE*g.pixel)))+2));
    if(!m.getSource(SOURCE))m.addSource(SOURCE,{type:'raster',tiles:[scheme+'://'+display.revision+'/{z}/{x}/{y}'],tileSize:TILE,minzoom:0,maxzoom,bounds:[sw[0],sw[1],ne[0],ne[1]]});
    const layers=m.getStyle().layers;
    const before=layers.find(l=>/^ve-ne-cadastre.*-outline(?:-line)?$/.test(l.id))||layers.find(l=>/^wxnat-|^ve-wind-/.test(l.id)||l.type==='symbol');
    m.addLayer({id:LAYER,type:'raster',source:SOURCE,paint:{'raster-opacity':Number(opacity.value)/100,'raster-resampling':'nearest','raster-fade-duration':0}},before?.id);
  }
  m.on('style.load',()=>{try{restoreLayer();}catch(e){console.warn('Visibility restore',e);}});
  function updateOpacityLabel(){opacityLabel.textContent=tr('Непрозрачност','Opacity')+' · '+opacity.value+'%';opacity.setAttribute('aria-label',tr('Непрозрачност','Opacity'));opacity.setAttribute('aria-valuetext',opacity.value+'%');}
  opacity.oninput=()=>{updateOpacityLabel();if(m.getLayer(LAYER))m.setPaintProperty(LAYER,'raster-opacity',Number(opacity.value)/100);};
  function zoomResult(){if(!result)return;const g=result.extent;m.fitBounds([C.unproject(g.minX,g.maxY),C.unproject(g.maxX,g.minY)],{padding:42,maxZoom:14,duration:500});}
  fit.onclick=zoomResult;
  function applyResultMode(){
    if(!result)return;const d=result;
    const values=mode.value==='parks'?{visible:d.parkVisible,covered:d.parkCovered,unknown:d.parkUnknown}:{visible:d.visible,covered:d.covered,unknown:d.unknown};
    const colors=C.colorize(values,mode.value==='parks'?d.metadata.parkCount:d.metadata.n);
    d.displayStats=colors.stats;d.displayBins=colors.bins;
    removeLayer();display={extent:d.extent,rgba:colors.rgba,revision:++revision,cache:new Map()};renderResult();restoreLayer();
  }
  mode.onchange=()=>{try{applyResultMode();}catch(e){status.textContent=tr('Грешка при визуализацията: ','Rendering error: ')+e.message;}};
  function renderResult(){
    if(!result)return;const {metadata:s,displayStats:k,extent:g}=result;if(!k)return;
    resultBox.hidden=false;
    const total=k.cells*g.cell*g.cell/1e6,visible=k.visibleCells*g.cell*g.cell/1e6;
    stats.textContent=tr(`${s.parkCount} парка · ${s.n} ВГ · ~${fmt(visible)} / ${fmt(total)} км² с видимост при налични растери · ${fmt(k.unknownCells/k.cells*100)}% несигурни клетки. Клетка ${fmt(g.cell)} м; DEM z${result.zoom}, стъпка ${fmt(result.step)} м.`,`${s.parkCount} farms · ${s.n} turbines · ~${fmt(visible)} / ${fmt(total)} km² visible with available rasters · ${fmt(k.unknownCells/k.cells*100)}% uncertain cells. Cell ${fmt(g.cell)} m; DEM z${result.zoom}, step ${fmt(result.step)} m.`);
    const chmLabel=element('small',{textContent:s.includeCanopy?tr(` · Релеф + растителност CHMv2; стъпка на пробите ${fmt(result.step)} м.`,` · Terrain + vegetation CHMv2; sampling step ${fmt(result.step)} m.`):tr(' · Само релеф.',' · Terrain only.')});
    stats.append(chmLabel);
    if(s.projectScenario)stats.append(element('small',{textContent:tr(' · Проектен сценарий: ',' · Project scenario: ')+`${C.PROJECT_MODEL.name} · HH ${C.PROJECT_MODEL.hub} m · RD ${C.PROJECT_MODEL.rotor} m`}));
    if(s.historicalVetrokom)stats.append(element('small',{textContent:tr(' · Ветроком: първоначален модел FL 2500-90, HH ~85 м, RD 90 м; след подмяна - непотвърдени параметри.',' · Vetrokom: original FL 2500-90 model, HH ~85 m, RD 90 m; post-replacement parameters unverified.')}));
    if(s.assumptions.length)stats.append(element('small',{textContent:tr(' · Ръчни параметри: ',' · Manual dimensions: ')+s.assumptions.map(a=>`${a.park}: HH ${a.hh} m${a.rd===null?'':`, RD ${a.rd} m`}`).join('; ')}));
    legend.replaceChildren();
    for(const b of [...result.displayBins.slice().reverse(),{color:C.UNKNOWN,min:null}]){
      const zero=b.alpha===0,uncertain=b.min===null,single=b.min===1&&b.max===1;
      const units=mode.value==='parks'?(single?tr(' парк',' farm'):tr(' парка',' farms')):tr(' ВГ',single?' turbine':' turbines');
      const sw=element('span',{className:'ve-vs-swatch'});sw.setAttribute('aria-hidden','true');
      if(!zero)sw.style.backgroundColor='rgb('+b.color.join(',')+')';
      const label=uncertain?tr('Несигурно','Uncertain'):String(b.min)+(b.max===b.min?'':'-'+b.max)+units+(zero?tr(' - без видимост',' - not visible'):'');
      const line=element('div',{className:'ve-vs-legend-row'+(zero?' ve-vs-zero':uncertain?' ve-vs-unknown':'')},[sw,document.createTextNode(label)]);
      legend.append(line);
    }
  }
  download.onclick=()=>{
    if(!result)return;const d=result,g=d.extent,s=d.metadata;
    const lines=['longitude,latitude,turbines_visible,turbines_unknown,turbines_in_radius,farms_visible,farms_unknown,farms_in_radius'];
    for(let i=0;i<d.covered.length;i++)if(d.covered[i]){
      const x=i%g.width,y=Math.floor(i/g.width),[lon,lat]=C.unproject(g.minX+(x+.5)*g.pixel,g.minY+(y+.5)*g.pixel);
      lines.push([lon.toFixed(7),lat.toFixed(7),d.visible[i],d.unknown[i],d.covered[i],d.parkVisible[i],d.parkUnknown[i],d.parkCovered[i]].join(','));
    }
    const url=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/csv;charset=utf-8'}));const a=element('a',{href:url,download:`Via-Eolica-visibility-${s.target}-${s.radius}km${s.includeCanopy?'-chm':''}.csv`});a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
  };
  // Read-only snapshot for the zonal engine. Result is kept until the user's next calculation.
  window.veShareViewshedGet=()=>result?{selection:[...selection.values()].map(({id,hh,rd,override})=>({id,hh,rd,override})),radius:radius.value,cell:cell.value,eye:eye.value,target:target.value,canopy:canopy.checked,opacity:opacity.value,mode:mode.value,panelOpen:!panel.hidden}:null;
  window.veShareViewshedSet=async v=>{
    const fail=()=>{panel.hidden=false;status.textContent=tr('Споделеният анализ не може да се възстанови. Проверете входните данни.','The shared analysis could not be restored. Check the input data.');};
    const valid=(el,s)=>[...el.options].some(o=>o.value===String(s));
    if(!v||!Array.isArray(v.selection)||!v.selection.length||v.selection.length>100||!valid(radius,v.radius)||!valid(cell,v.cell)||!valid(target,v.target)||v.eye===''||!Number.isFinite(Number(v.eye))||Number(v.eye)<0||Number(v.eye)>20||!Number.isFinite(Number(v.opacity))||Number(v.opacity)<0||Number(v.opacity)>100){fail();return;}
    await loadCatalog();
    if(worker||v.selection.some(q=>!q||!catalog.some(p=>p.id===q.id)||typeof q.hh!=='string'||typeof q.rd!=='string'||q.hh.length>12||q.rd.length>12)){fail();return;}
    selection.clear();for(const q of v.selection)selection.set(q.id,{id:q.id,hh:q.hh,rd:q.rd,override:q.override===true});
    radius.value=String(v.radius);cell.value=String(v.cell);eye.value=String(v.eye);target.value=String(v.target);canopy.checked=v.canopy===true;opacity.value=String(v.opacity);
    updateOpacityLabel();renderCatalog();updatePark();sharedRestore={mode:v.mode,panelOpen:!!v.panelOpen};panel.hidden=false;run.onclick();
    if(!worker){sharedRestore=null;panel.hidden=false;}
  };
  window.veViewshedZonalResult=()=>result;
  // Expose actual calculation cells for zonal/cross-layer statistics, not the display PNG.
  window.veViewshedStatsSource=()=>{
    if(!result)return null;
    const d=result,g=d.extent;
    return {id:"viewshed-result",name:tr("Анализ на видимостта - резултат","Visibility analysis - result"),selected:false,
      method:"Viewshed - "+g.cell+" m "+tr("изчислителни клетки","calculation cells"),
      attribute:"visibility",attributes:["visibility","visible_turbines","visible_farms"],approximate:true,
      group:p=>String(p.visibility),grid:true,fetchData:async({bbox}={})=>{
        const out=[];
        const a=bbox?C.project(bbox[0],bbox[3]):[g.minX,g.minY],b=bbox?C.project(bbox[2],bbox[1]):[g.maxX,g.maxY];
        const x0=Math.max(0,Math.floor((a[0]-g.minX)/g.pixel)),x1=Math.min(g.width-1,Math.floor((b[0]-g.minX)/g.pixel));
        const y0=Math.max(0,Math.floor((a[1]-g.minY)/g.pixel)),y1=Math.min(g.height-1,Math.floor((b[1]-g.minY)/g.pixel));
        if((x1-x0+1)*(y1-y0+1)>120000)throw Error(tr("Над 120 000 клетки. Намали текущия изглед.","Over 120,000 cells. Reduce the current view."));
        for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
          const i=y*g.width+x;if(!d.covered[i])continue;
          const sw=C.unproject(g.minX+x*g.pixel,g.minY+(y+1)*g.pixel),ne=C.unproject(g.minX+(x+1)*g.pixel,g.minY+y*g.pixel);
          const uncertain=!!d.unknown[i];
          out.push({type:"Feature",id:i,properties:{visibility:uncertain?tr("Несигурно","Uncertain"):String(d.visible[i]),visible_turbines:uncertain?null:d.visible[i],visible_farms:d.parkUnknown[i]?null:d.parkVisible[i]},geometry:{type:"Polygon",coordinates:[[[sw[0],sw[1]],[ne[0],sw[1]],[ne[0],ne[1]],[sw[0],ne[1]],[sw[0],sw[1]]]]}});
        }return {type:"FeatureCollection",features:out};
      }
    };
  };
  function inspectAt(event){
    if(!result||panel.hidden||!event.lngLat)return;
    const g=result.extent,[x,y]=C.project(event.lngLat.lng,event.lngLat.lat),ix=Math.floor((x-g.minX)/g.pixel),iy=Math.floor((y-g.minY)/g.pixel);
    if(ix<0||iy<0||ix>=g.width||iy>=g.height){inspect.textContent='';return;}
    const i=iy*g.width+ix,n=result.visible[i],u=result.unknown[i];
    if(!result.covered[i]){inspect.textContent='';return;}
    inspect.textContent=tr(`Тук: ${n} видими ВГ · ${result.parkVisible[i]} парка${u?` · ${u} ВГ с неизвестна видимост`:''}`,`Here: ${n} visible turbines · ${result.parkVisible[i]} farms${u?` · ${u} unknown turbines`:''}`);
  }
  m.on('mousemove',inspectAt);m.on('click',inspectAt);
  new MutationObserver(localize).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  localize();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();

