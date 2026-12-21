/* Via Eolica — ESO Capacity / Joining, two independent MapLibre overlays.
 * Public legend conventions from the supplied ESO HTML, CSS and map screenshots.
 * Only the external Joining legend's categories are included in the snapshot.
 */
(function () {
  "use strict";
  const SOURCE = {
    capacity: "https://webapps.eso.bg/capacity/",
    joining: "https://webapps.eso.bg/joining/public/map/"
  };
  const PROJECTS = [
    {key:"greenabler",name:"Greenabler",legend:"#004030",route:"#ef4444",url:"https://www.eso.bg/doc?570"},
    {key:"carmen",name:"Carmen",legend:"#40cbd8",route:"#3b82f6",url:"https://www.eso.bg/doc?565"},
    {key:"tenYearsRehab",name:"10-годишен план",legend:"#e7d8c8",route:"#e7d8c8",url:"https://www.eso.bg/doc?93"}
  ];
  const VOLTAGE = {110:"blue",220:"green",400:"red",0:"gray"};
  const CAP_LINE_COLORS = {blue:"Син",green:"Зелен",red:"Червен",coral:"Coral",dodgerblue:"DodgerBlue"};
  const state = {
    capacity:{enabled:false,opacity:1,lines:true,voltages:new Set([110,220,400,0])},
    joining:{enabled:false,opacity:1,roads:true,voltages:new Set([400,220]),
             projects:new Set(PROJECTS.map(p=>p.key))}
  };
  const cache = new Map(), pending = new Map(), layerIds = new Map();
  const markerImages = new Map();
  let m, root, popup, hoverPopup, snapshotLabel="21.12.2026 г.";
  const statusNodes = {};
  const dataUrl = name => "data/eso/" + name + ".geojson.gz";
  const id = name => "ve-eso-" + name;
  const emptyFilter = ["==",1,0];
  const voltageIn = values => values.length ? ["in",["get","voltage"],["literal",values]] : emptyFilter;
  const projectFilter = selected => selected.length ?
    ["any",...selected.map(k => ["==",["get",k],true])] : emptyFilter;
  const statusIn = values => ["in",["to-number",["get","status"],0],["literal",values]];
  const and = (...filters) => ["all",...filters];

  function getMap() {
    try { if (typeof map !== "undefined" && map?.addSource) return map; } catch (_) {}
    return window.map?.addSource ? window.map : null;
  }

  function attr(source) {
    return '<a href="' + SOURCE[source] + '" target="_blank" rel="noopener noreferrer">ЕСО — ' +
      (source === "capacity" ? "Capacity" : "Joining") + "</a>";
  }

  async function loadData(name) {
    if (cache.has(name)) return cache.get(name);
    if (pending.has(name)) return pending.get(name);
    const task = (async () => {
      const response = await fetch(dataUrl(name));
      if (!response.ok) throw Error("HTTP " + response.status + " — " + name);
      const bytes = await response.arrayBuffer();
      // Static host may serve an already decompressed file. Check gzip magic.
      const head = new Uint8Array(bytes,0,Math.min(2,bytes.byteLength));
      let text;
      if (head[0] === 31 && head[1] === 139) {
        if (typeof DecompressionStream !== "function") throw Error("Браузърът не поддържа gzip.");
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
        text = await new Response(stream).text();
      } else text = new TextDecoder().decode(bytes);
      const data = JSON.parse(text);
      if (data.type !== "FeatureCollection" || !Array.isArray(data.features))
        throw Error("Невалиден GeoJSON: " + name);
      cache.set(name,data);
      return data;
    })();
    pending.set(name,task);
    try { return await task; } finally { pending.delete(name); }
  }

  function canvasMarker(type,color,future=false) {
    const key = type + "-" + color + (future ? "-future" : "");
    if (markerImages.has(key)) return markerImages.get(key);
    const canvas = document.createElement("canvas");
    canvas.width = 48; canvas.height = type === "joining" ? 64 : 48;
    const c = canvas.getContext("2d");
    c.scale(2,2);
    if (type === "joining") {
      // Colored pin with a dark (planned) or white (existing) center.
      c.beginPath(); c.moveTo(12,30);
      c.bezierCurveTo(12,30,3.8,19.8,3.8,12.3);
      c.bezierCurveTo(3.8,7.24,7.84,3.2,12,3.2);
      c.bezierCurveTo(16.16,3.2,20.2,7.24,20.2,12.3);
      c.bezierCurveTo(20.2,19.8,12,30,12,30);
      c.closePath(); c.fillStyle = color; c.fill();
      c.strokeStyle = "#111"; c.lineWidth=1.2; c.lineJoin="round"; c.stroke();
      c.beginPath(); c.arc(12,12,4.4,0,Math.PI*2); c.fillStyle=future?"#111111":"#ffffff";
      c.globalAlpha=.96; c.fill(); c.globalAlpha=1;
    } else {
      // The Capacity screenshot uses a small colored bullseye.
      c.strokeStyle=color; c.lineWidth=1.1;
      c.beginPath(); c.arc(12,12,8.5,0,Math.PI*2); c.stroke();
      c.beginPath(); c.arc(12,12,5.6,0,Math.PI*2); c.fillStyle=color; c.fill();
      c.beginPath(); c.arc(12,12,7,0,Math.PI*2); c.strokeStyle=color; c.globalAlpha=.55; c.stroke();
    }
    const result={key:id(key),canvas,image:c.getImageData(0,0,canvas.width,canvas.height)};
    markerImages.set(key,result);
    return result;
  }

  function registerImages(source) {
    const values=source==="capacity"?[110,220,400,0]:[400,220];
    for (const v of values) {
      for (const future of source==="capacity"?[false]:[false,true]) {
        const d=canvasMarker(source,VOLTAGE[v],future);
        if (!m.hasImage(d.key)) m.addImage(d.key,d.image,{pixelRatio:2});
      }
    }
  }

  function beforeTurbines() {
    return (m.getStyle()?.layers || []).find(l=>/^ve-wind-(?:projects|existing)-turbines(?:-styled)?$/.test(l.id))?.id;
  }

  function addLayer(source, cfg) {
    const ids=layerIds.get(source) || new Set();
    ids.add(cfg.id); layerIds.set(source,ids);
    if (!m.getLayer(cfg.id)) m.addLayer(cfg,beforeTurbines());
  }

  function addSource(source,name,data) {
    const sid=id(name);
    if (!m.getSource(sid)) m.addSource(sid,{type:"geojson",data,attribution:attr(source)});
    return sid;
  }

  function setVisible(layer, visible, opacity, type, filter) {
    if (!m.getLayer(layer)) return;
    if (filter) m.setFilter(layer,filter);
    m.setLayoutProperty(layer,"visibility",visible?"visible":"none");
    const property=type==="symbol"?"icon-opacity":"line-opacity";
    m.setPaintProperty(layer,property,opacity);
  }

  function capacityLayers(points,lines) {
    const s=state.capacity, ps=addSource("capacity","capacity-points",points);
    const ls=addSource("capacity","capacity-lines",lines);
    registerImages("capacity");
    const line=id("capacity-line");
    const point=id("capacity-point");
    addLayer("capacity",{id:line,type:"line",source:ls,layout:{"line-join":"round","line-cap":"round"},
      paint:{"line-color":["to-color",["get","color"]],"line-width":2,"line-opacity":s.opacity}});
    const marker=["match",["get","voltage"],110,canvasMarker("capacity","blue").key,
      220,canvasMarker("capacity","green").key,400,canvasMarker("capacity","red").key,
      canvasMarker("capacity","gray").key];
    addLayer("capacity",{id:point,type:"symbol",source:ps,layout:{"icon-image":marker,"icon-size":.83,
      "icon-allow-overlap":true,"icon-ignore-placement":true},paint:{"icon-opacity":s.opacity}});
    setVisible(line,s.enabled&&s.lines,s.opacity,"line");
    setVisible(point,s.enabled,s.opacity,"symbol",voltageIn([...s.voltages]));
  }

  function joiningLayers(points,lines) {
    const s=state.joining, ps=addSource("joining","joining-points",points);
    const ls=addSource("joining","joining-lines",lines);
    registerImages("joining");
    const selected=[...s.projects], volt=[...s.voltages], projectOnly=!volt.length&&selected.length>0;
    const vFilter=projectOnly?projectFilter(selected):voltageIn(volt);
    const activeProjects=projectFilter(selected);
    const incomplete=statusIn([1,2]);
    const baseId=id("joining-line"), futureId=id("joining-line-planned"), pointId=id("joining-point");
    const lineCfg = (lid,color,width,dashed=false)=>({
      id:lid,type:"line",source:ls,layout:{"line-join":"round","line-cap":"round"},
      paint:{"line-color":color,"line-width":width,"line-opacity":s.opacity,
        ...(dashed?{"line-dasharray":[3,3]}:{})}
    });
    addLayer("joining",lineCfg(baseId,["to-color",["get","color"]],2.7));
    setVisible(baseId,s.enabled&&(s.roads||projectOnly),s.opacity,"line",
      and(vFilter,["!",incomplete]));
    const allProjectFilter=projectFilter(PROJECTS.map(p=>p.key));
    const red=["==",["get","voltage"],400];
    // Incomplete routes use the source's dashed style, and are not
    // double-rendered when a project-specific route is selected.
    const basicDash=["case",statusIn([4]),"#111111",statusIn([1]),
      ["case",red,"rgba(17,17,17,0.45)","rgba(239,68,68,0.45)"],
      ["case",red,"#ef4444","#22c55e"]];
    addLayer("joining",lineCfg(futureId,basicDash,2.2,true));
    setVisible(futureId,s.enabled&&s.roads&&!projectOnly,s.opacity,"line",
      and(vFilter,["any",incomplete,statusIn([4])],["!",allProjectFilter]));
    for (const p of PROJECTS) {
      const pid=id("joining-project-"+p.key), isTen=p.key==="tenYearsRehab";
      // Color rules of the ESO source for future, built and rehab traces.
      const futureRed=isTen?"rgba(231,216,200,0.45)":"rgba(17,17,17,0.45)";
      const futureGreen=isTen?"rgba(231,216,200,0.45)":"rgba(239,68,68,0.45)";
      const planned=["case",red,futureRed,futureGreen];
      const rehab=isTen?p.route:["case",red,"#111111","#ef4444"];
      const built=p.key==="carmen"?"#40cbd8":rehab;
      const paint=["case",statusIn([1]),planned,statusIn([2]),rehab,statusIn([3,4]),built,rehab];
      addLayer("joining",lineCfg(pid,paint,2.2,true));
      const pFilter=["==",["get",p.key],true];
      setVisible(pid,s.enabled&&s.projects.has(p.key),s.opacity,"line",
        projectOnly?pFilter:and(vFilter,pFilter));
    }
    const icon=["case",and(statusIn([1]),red),canvasMarker("joining","red",true).key,
      statusIn([1]),canvasMarker("joining","green",true).key,
      red,canvasMarker("joining","red").key,canvasMarker("joining","green").key];
    addLayer("joining",{id:pointId,type:"symbol",source:ps,layout:{"icon-image":icon,"icon-size":1.1,
      "icon-anchor":"bottom","icon-allow-overlap":true,"icon-ignore-placement":true},paint:{"icon-opacity":s.opacity}});
    const pointsFilter=and(vFilter,["any",["!",incomplete],activeProjects]);
    setVisible(pointId,s.enabled,s.opacity,"symbol",pointsFilter);
  }

  function message(source,text) {
    if (statusNodes[source]) statusNodes[source].textContent=text;
  }

  function hide(source) {
    for (const layer of layerIds.get(source) || []) {
      if (m?.getLayer(layer)) m.setLayoutProperty(layer,"visibility","none");
    }
  }

  async function sync(source) {
    clearHover();
    if (!m) return;
    const s=state[source];
    if (!s.enabled) { hide(source); message(source,""); return; }
    try {
      if (!cache.has(source+"_points")||!cache.has(source+"_lines")) message(source,"Зареждане на данните…");
      const [points,lines] = await Promise.all([loadData(source+"_points"),loadData(source+"_lines")]);
      // Respect any switch changes that occurred during asynchronous loading.
      if (!s.enabled) { hide(source); return; }
      if (!m.isStyleLoaded() && !m.getStyle()?.layers?.length) return; // style.load retries
      if (source==="capacity") capacityLayers(points,lines); else joiningLayers(points,lines);
      message(source,points.features.length+" точкови обекта · "+lines.features.length+" електропровода");
    } catch (e) {
      message(source,"Грешка при зареждане. Изключете и включете слоя отново.");
      console.warn("Via Eolica ESO "+source,e);
    }
  }

  function node(tag,className,text) {
    const el=document.createElement(tag); if (className) el.className=className;
    if (text!==undefined) el.textContent=text; return el;
  }
  function swatch(color,type="dot") {
    const el=node("span","ve-eso-swatch ve-eso-"+type); el.style.backgroundColor=color; el.setAttribute("aria-hidden","true");return el;
  }
  function marker(source,color,future=false) {
    const img=node("img","ve-eso-marker"); img.src=canvasMarker(source,color,future).canvas.toDataURL();
    img.alt=""; img.setAttribute("aria-hidden","true");return img;
  }
  function markerPair(future) {
    const el=node("span","ve-eso-marker-pair");el.append(marker("joining","red",future),marker("joining","green",future));return el;
  }
  function row(parent,text,symbol,checked,onChange,key) {
    const el=node(onChange?"label":"div","ve-eso-row");
    if (onChange) {
      const cb=node("input");cb.type="checkbox";cb.checked=checked;
      if (key) cb.dataset.esoOption=key;
      cb.addEventListener("change",()=>onChange(cb.checked));
      el.append(cb);
    }
    if (symbol) el.append(symbol);
    el.append(node("span","ve-eso-label",text));
    parent.append(el);
  }
  function setMember(set,value,enabled) { enabled?set.add(value):set.delete(value); }
  function controlSection(source,title) {
    const s=state[source], section=node("section","ve-eso-source");
    const details=node("details","ve-eso-details");
    const head=node("label","ve-eso-head");
    const toggle=node("input");toggle.type="checkbox";toggle.checked=s.enabled;toggle.dataset.esoSource=source;
    head.append(toggle,node("span","",title));section.append(head);
    const summary=node("summary","","Легенда и настройки");
    details.append(summary);section.append(details);
    const opacityRow=node("label","ve-eso-opacity");
    const slider=node("input");slider.type="range";slider.min="0";slider.max="100";slider.step="5";slider.value=String(s.opacity*100);
    slider.dataset.esoOpacity=source;
    const output=node("output","",slider.value+"%");
    opacityRow.append(node("span","","Непрозрачност"),slider,output);details.append(opacityRow);
    slider.addEventListener("input",()=>{s.opacity=Number(slider.value)/100;output.textContent=slider.value+"%";sync(source);});
    toggle.addEventListener("change",()=>{s.enabled=toggle.checked;if(s.enabled)details.open=true;sync(source);});
    const status=node("div","ve-eso-status");status.setAttribute("role","status");statusNodes[source]=status;section.append(status);
    const sourceLink=node("a","","Оригинална карта на ЕСО");sourceLink.href=SOURCE[source];
    sourceLink.target="_blank";sourceLink.rel="noopener noreferrer";
    const date=node("div","ve-eso-meta");date.append(node("span","ve-eso-snapshot-date","Данни от "+snapshotLabel+" · "),sourceLink);
    section.append(date);
    root.append(section);
    return details;
  }

  function createPanel() {
    const host=document.getElementById("panel");
    if(!host||document.getElementById("veEsoPanel"))return;
    root=node("section","psec ve-eso-panel");root.id="veEsoPanel";
    root.append(node("div","ve-eso-title","ЕЛЕКТРОПРЕНОСНА МРЕЖА — ЕСО"));
    const cap=controlSection("capacity","ЕСО — Capacity");
    const cs=state.capacity;
    for(const v of [110,220,400,0]) {
      row(cap,v?"п/ст "+v+"kV":"Подстанция без означено напрежение",marker("capacity",VOLTAGE[v]),cs.voltages.has(v),
        enabled=>{setMember(cs.voltages,v,enabled);sync("capacity");},"capacity-"+v);
    }
    row(cap,"ел. проводи:",null,cs.lines,checked=>{cs.lines=checked;sync("capacity");},"capacity-lines");
    const lineColors=node("div","ve-eso-line-colors");
    for (const [color,label] of Object.entries(CAP_LINE_COLORS)) row(lineColors,label,swatch(color,"line"));
    cap.append(lineColors,node("p","ve-eso-note","Цветовете на трасетата са от източника; за допълнителните цветове няма потвърдено описание в заснетата легенда."));
    const join=controlSection("joining","ЕСО — Joining");
    const js=state.joining;
    row(join,"Планирано изграждане на нова подстанция",markerPair(true));
    row(join,"Съществуваща подстанция",markerPair(false));
    row(join,"Планирана реконструкция на електропровод",node("span","ve-eso-rehab-symbol"));
    row(join,"Планирано изграждане на електропровод",node("span","ve-eso-build-symbol"));
    join.append(node("div","ve-eso-divider"));
    row(join,"Ел. проводи",swatch("#4b5563"),js.roads,checked=>{js.roads=checked;sync("joining");},"joining-lines");
    for(const [v,color] of [[400,"#ef4444"],[220,"green"]]) {
      row(join,v+" kV",swatch(color),js.voltages.has(v),checked=>{setMember(js.voltages,v,checked);sync("joining");},"joining-"+v);
    }
    join.append(node("h4","ve-eso-project-title","Планирана реконструкция и планирано изграждане (развитие) на електропреносната мрежа до 2031 г."));
    for(const p of PROJECTS) row(join,p.name,swatch(p.legend),js.projects.has(p.key),
      checked=>{setMember(js.projects,p.key,checked);sync("joining");},p.key);
    // Separate top-level section; thematic-layer-order.js maintains priority.
    const wind=host.querySelector(":scope > #veWindProjectsPanel");
    const header=host.querySelector(":scope > .phead");
    if(wind||header)(wind||header).insertAdjacentElement("afterend",root);
    else host.append(root);
    fetch("data/eso/metadata.json").then(r=>r.ok?r.json():Promise.reject(Error("metadata")))
      .then(meta=>{
        const dates=Object.values(meta.datasets||{}).map(v=>v.captured_at?.slice(0,10)).filter(Boolean);
        if(dates.length&&new Set(dates).size===1&&/^\d{4}-\d{2}-\d{2}$/.test(dates[0])){
          const [y,mo,d]=dates[0].split("-");
          snapshotLabel=d+"."+mo+"."+y+" г.";
          root.querySelectorAll(".ve-eso-snapshot-date").forEach(el=>{el.textContent="Данни от "+snapshotLabel+" · ";});
        }
      }).catch(()=>{ /* The current bundled snapshot date is the safe fallback. */ });
  }

  function addField(parent,label,value) {
    if (value===undefined||value===null||value==="") return;
    const d=node("div","ve-eso-popup-field");
    d.append(node("b","",label+": "),node("span","",String(value)));parent.append(d);
  }
  function popupFor(f,position,source) {
    const p=f.properties||{}, box=node("div","ve-eso-popup");
    const title=featureName(f,source);
    box.append(node("h3","",title),node("small","","ЕСО — "+(source==="capacity"?"Capacity":"Joining")+" · "+snapshotLabel));
    if (p.voltage) addField(box,"Напрежение",p.voltage+" kV");
    if (source==="capacity") {
      if (p.pinID) {
        addField(box,"Идентификатор",p.pinID);
        const details=node("details");details.append(node("summary","","Параметри от източника"));
        Object.keys(p).filter(k=>/^(pinSkp|pinlimit_|ob_kilia_|trafo_|new_pole_|rek_elprovod_|ep[1-4]_|need_extension)/.test(k))
          .forEach(k=>addField(details,k,p[k]));
        box.append(details);
        box.append(node("p","ve-eso-note","Оригинални кодове и стойности; не са изчислен свободен капацитет или гаранция за присъединяване."));
      } else {
        addField(box,"Цвят от източника",p.color);
        if(!p.name)box.append(node("p","ve-eso-note","Името на ВЕЛ не е предоставено в данните на Capacity."));
      }
    } else {
      if(Number(p.status)===1) addField(box,"Статус","Планирано изграждане");
      else if(Number(p.status)===2) addField(box,"Статус","Реконструкция");
      else if(Number(p.status)===3) addField(box,"Статус","Съществуващ обект");
      addField(box,"Описание",p.description);
      for(const pr of PROJECTS) if(p[pr.key]===true) addField(box,"По проект",pr.name);
      for(let i=1;i<=6;i++) if(p["at"+i+"_mva"]!==undefined) addField(box,"Трансформатор "+i,p["at"+i+"_mva"]+" MVA"+(p["at"+i+"_description"]?" · "+p["at"+i+"_description"]:""));
      const rawKeys=["joined_sum","joined_power","delivered_sum","installed_sum","joined_sum_ccee","new_installed_sum"];
      if(rawKeys.some(key=>p[key]!==undefined)){
        const details=node("details");details.append(node("summary","","Други параметри от източника"));
        rawKeys.forEach(key=>addField(details,key,p[key]));
        box.append(details);
      }
    }
    const a=node("a","","Официална карта и справка");a.href=SOURCE[source];a.target="_blank";a.rel="noopener noreferrer";box.append(a);
    popup?.remove();popup=new maplibregl.Popup({maxWidth:"320px"}).setLngLat(position).setDOMContent(box).addTo(m);
  }
  function featureName(f,source) {
    const p=f.properties||{}, point=f.geometry?.type==="Point"||f.geometry?.type==="MultiPoint";
    if(source==="native")return window.wxObsName?.(p)||p.n||p.name||(point?"Подстанция":"ВЕЛ");
    return p.pinName_a||p.name||(point?"Подстанция (без име в източника)":"ВЕЛ (без име в източника)");
  }
  function visibleIds(ids){
    return ids.filter(lid=>m.getLayer(lid)&&m.getLayoutProperty(lid,"visibility")!=="none");
  }
  function nearby(point,layers,tolerance){
    if(!layers.length)return [];
    const box=Number.isFinite(point?.x)&&Number.isFinite(point?.y)?
      [[point.x-tolerance,point.y-tolerance],[point.x+tolerance,point.y+tolerance]]:point;
    return m.queryRenderedFeatures(box,{layers});
  }
  function gridFeatureAt(point){
    if(!m)return null;
    // Wind turbines are above ESO, so the grid hint must not cover them.
    const winds=visibleIds(["ve-wind-projects-turbines","ve-wind-projects-turbines-styled","ve-wind-existing-turbines","ve-wind-existing-turbines-styled"]);
    if(window.veWind3DHitAt?.(point)||nearby(point,winds,0).length)return null;
    const visible=[];
    for(const source of ["joining","capacity"])if(state[source].enabled)visible.push(...visibleIds([...(layerIds.get(source)||[])]));
    const features=nearby(point,visible,5);
    const f=features.find(x=>x.geometry?.type==="Point"||x.geometry?.type==="MultiPoint")||
      features.find(x=>x.properties?.name)||features[0];
    if(f)return {f,source:f.layer.id.startsWith(id("capacity"))?"capacity":"joining"};
    // Also cover the pre-existing electricity network; its click chooser stays intact.
    const native=nearby(point,visibleIds(["obs-line","obs-eso","obs-minor","obs-sym","obs-sym2","obs-sup","obs-3d"]),5)
      .filter(x=>["line","minor","eso","portal","substation"].includes(x.properties?.k));
    const n=native.find(x=>x.properties?.k==="portal"||x.properties?.k==="substation")||native[0];
    return n?{f:n,source:"native"}:null;
  }
  function clearHover(){
    hoverPopup?.remove();hoverPopup=null;
  }
  function hoverMap(e){
    if(window.wxRulerOn||m.isMoving?.()){clearHover();return;}
    const match=gridFeatureAt(e.point);
    if(!match){clearHover();return;}
    const {f,source}=match,p=f.properties||{},box=node("div","ve-eso-hover");
    box.append(node("strong","",featureName(f,source)));
    const extras=[];
    if(source!=="native"&&p.voltage)extras.push(p.voltage+" kV");
    if(source!=="native")extras.push("ЕСО — "+(source==="capacity"?"Capacity":"Joining"));
    if(extras.length)box.append(node("div","",extras.join(" · ")));
    if(hoverPopup)hoverPopup.setLngLat(e.lngLat).setDOMContent(box);
    else hoverPopup=new maplibregl.Popup({closeButton:false,closeOnClick:false,offset:12,maxWidth:"300px",className:"ve-map-hover-popup"})
      .setLngLat(e.lngLat).setDOMContent(box).addTo(m);
  }
  function clickMap(e) {
    clearHover();
    if(window.wxRulerOn)return;
    const match=gridFeatureAt(e.point);
    if(!match||match.source==="native")return;
    popupFor(match.f,e.lngLat,match.source);
  }

  function start() {
    if (!m) {
      m=getMap();if(!m){setTimeout(start,250);return;}
      window.veGridFeatureAt=gridFeatureAt;
      m.on("style.load",()=>{clearHover();sync("capacity");sync("joining");});
      m.on("load",()=>{sync("capacity");sync("joining");});
      m.on("mousemove",hoverMap);
      m.on("mouseout",clearHover);
      m.on("movestart",clearHover);
      m.on("click",clickMap);
    }
    createPanel();
    // Native controls may be installed by a later deferred script.
    if (!document.getElementById("veEsoPanel")) setTimeout(start,150);
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start);
  else start();
})();

