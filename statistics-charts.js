/* Via Eolica – report charts. Colours come from the corresponding map legend, not from invented palettes. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.VeStatisticsCharts=api;})(typeof globalThis!=="undefined"?globalThis:this,function(){
"use strict";
const neutral="#9ca3af";
const metricDefinitions=[{key:"area_m2",label:"Площ (дка)",scale:1000,unit:"дка"},{key:"length_m",label:"Дължина (м)",scale:1,unit:"m"},{key:"points",label:"Точки",scale:1,unit:""},{key:"count",label:"Брой пресичания",scale:1,unit:""}];
const validColor=v=>typeof v==="string"&&/^(?:#[\da-f]{3,8}|rgba?\([\d.,%\s]+\))$/i.test(v)?v.toLowerCase():null;
// Only evaluate supported, unambiguous MapLibre expressions. Unknown/continuous
// expressions are deliberately neutral rather than assigning a fictitious class.
function evaluate(e,p){
 if(!Array.isArray(e))return e;
 const v=x=>evaluate(x,p),a=e.slice(1);
 switch(e[0]){
  case "get":return p[e[1]];
  case "literal":return e[1];
  case "has":return Object.hasOwn(p,e[1]);
  case "to-string":{const x=v(e[1]);return x==null?"":String(x);}
  case "to-number":{for(const t of a){const x=Number(v(t));if(Number.isFinite(x))return x;}return undefined;}
  case "coalesce":return a.map(v).find(x=>x!=null);
  case "==":return v(e[1])===v(e[2]);
  case "!=":return v(e[1])!==v(e[2]);
  case ">":return v(e[1])>v(e[2]);
  case ">=":return v(e[1])>=v(e[2]);
  case "<":return v(e[1])<v(e[2]);
  case "<=":return v(e[1])<=v(e[2]);
  case "!":{const x=v(e[1]);return typeof x==="boolean"?!x:undefined;}
  case "all":{const vals=a.map(v);return vals.some(x=>x===false)?false:vals.every(x=>x===true)?true:undefined;}
  case "any":{const vals=a.map(v);return vals.some(x=>x===true)?true:vals.every(x=>x===false)?false:undefined;}
  case "in":{const x=v(e[1]),arr=v(e[2]);return Array.isArray(arr)||typeof arr==="string"?arr.includes(x):undefined;}
  case "match":{const x=v(e[1]);if(x===undefined)return undefined;for(let i=2;i<e.length-1;i+=2)if(Array.isArray(e[i])?e[i].includes(x):e[i]===x)return v(e[i+1]);return v(e[e.length-1]);}
  case "case":for(let i=1;i<e.length-1;i+=2){const c=v(e[i]);if(c===undefined)return undefined;if(c===true)return v(e[i+1]);}return v(e[e.length-1]);
  case "step":{const x=v(e[1]);if(!Number.isFinite(x))return undefined;let y=v(e[2]);for(let i=3;i<e.length;i+=2)if(x>=e[i])y=v(e[i+1]);return y;}
  case "round":return Math.round(v(e[1]));
  case "*":return a.map(v).reduce((x,y)=>x*y,1);
 }
 return undefined;
}
function makeColorResolver(src,map){
 if(typeof src.colorFor==="function")return p=>{try{return validColor(src.colorFor(p));}catch(_){return null;}};
 const ids={
  mosv:/^mosv-priority-(fill|line)$/,
  "wind-existing":/^ve-wind-existing-turbines(?:-styled)?$/,
  "wind-projects":/^ve-wind-projects-turbines(?:-styled)?$/,
  "wind-removed":/^ve-wind-(?:ghost|demolished)-turbines(?:-styled)?$/,
  "native-grid-lines":/^obs-.*(?:line|power)/,
  "native-grid-points":/^obs-.*(?:point|tower|substation)/,
 };
 const escape=s=>s.replace(/[^\w-]/g,"");
 const pattern=ids[src.id]||new RegExp("^"+escape(src.id.replace(/^eso-/,"ve-eso-"))+"(?:$|[-_])");
 const candidates=(map?.getStyle?.()?.layers||[]).filter(l=>pattern.test(l.id)&&["fill","line","circle"].includes(l.type)&&l.paint?.[l.type+"-color"]!==undefined);
 return p=>{
  const hit=candidates.filter(l=>!l.filter||evaluate(l.filter,p)===true);
  // Fill colours are the map legend for polygon layers; outlines are not classes.
  const relevant=hit.some(l=>l.type==="fill")?hit.filter(l=>l.type==="fill"):hit;
  const colors=[...new Set(relevant.map(l=>validColor(evaluate(l.paint[l.type+"-color"],p))))];
  return colors.length===1?colors[0]:null;
 };
}
function mergeColor(row,color){const c=validColor(color);if(!Object.hasOwn(row,"chartColor"))row.chartColor=c;else if(row.chartColor!==c)row.chartColor=null;}
function chartGroups(report){
 const groups=new Map();
 for(const r of report.summary||[]){
  const key=JSON.stringify([r.layer,r.attribute,r.reference_category??null]);
  if(!groups.has(key))groups.set(key,{layer:r.layer,attribute:r.attribute,reference:r.reference_category,rows:[]});
  groups.get(key).rows.push(r);
 }
 return [...groups.values()];
}
function valuesFor(rows,metric){
 const data=rows.map(r=>({label:r.category,value:Number(r[metric.key])/metric.scale,color:validColor(r.chartColor),row:r})).filter(x=>Number.isFinite(x.value)&&x.value>0).sort((a,b)=>b.value-a.value);
 const total=data.reduce((n,x)=>n+x.value,0);
 return {total,data:data.map(x=>({...x,share:x.value/total}))};
}
function render(host,report){
 const groups=chartGroups(report);if(!groups.length)return;
 const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
 const block=node("section",null,"ve-chart-section");block.append(node("h3","Диаграми по слоеве"));
 block.append(node("p",report.mode==="physical-scope"?"Дялове от сумата на площите или от броя на физическите блокове в избрания обхват.":report.mode==="cadastre-scope"?"Дялове от сумата на записаните площи или от броя на имотите в избрания кадастрален обхват.":"Дялове от сумата на категориите в слоя, не от площта на полигона. При припокриване площите може да се сумират.","ve-chart-note"));
 const format=n=>new Intl.NumberFormat(document.documentElement.lang.startsWith("en")?"en-GB":"bg-BG",{maximumFractionDigits:2}).format(n);
 for(const group of groups){
  const card=node("section",null,"ve-chart-card");
  card.append(node("h4",group.layer+(group.reference?" · "+group.reference:"")));
  const metrics=metricDefinitions.filter(m=>group.rows.some(r=>Number(r[m.key])>0)).map(m=>m.key==="count"&&report.mode==="physical-scope"?{...m,label:"Брой физически блокове"}:report.mode==="cadastre-scope"&&m.key==="count"?{...m,label:"Брой имоти"}:m);
  if(!metrics.length){card.append(node("p","Няма положителни стойности за диаграма.","ve-chart-note"));block.append(card);continue;}
  const controls=node("div",null,"ve-chart-controls"),selector=node("select");selector.setAttribute("aria-label","Диаграма");
  for(const metric of metrics){const opt=node("option",metric.label);opt.value=metric.key;selector.append(opt);}
  const donut=node("button","Пръстеновидна"),bar=node("button","Стълбовидна");donut.type=bar.type="button";controls.append(selector,donut,bar);card.append(controls);
  const output=node("div",null,"ve-chart-output");card.append(output);let mode="donut";
  function repaint(){
   output.replaceChildren();donut.setAttribute("aria-pressed",String(mode==="donut"));bar.setAttribute("aria-pressed",String(mode==="bar"));
   const metric=metrics.find(x=>x.key===selector.value)||metrics[0],{total,data}=valuesFor(group.rows,metric);
   if(mode==="donut"){
    const ring=node("div",null,"ve-chart-ring");let start=0;
    ring.style.background="conic-gradient("+data.map((x,i)=>{const end=i===data.length-1?100:start+x.share*100;const part=(x.color||neutral)+" "+start+"% "+end+"%";start=end;return part;}).join(",")+")";
    ring.setAttribute("aria-hidden","true");const middle=node("div",null,"ve-chart-hole");
    middle.append(node("small","Общо"),node("strong",format(total)),node("small",metric.unit));ring.append(middle);output.append(ring);
   }
   const list=node("div",null,"ve-chart-values");list.setAttribute("role","list");
   for(const x of data){
    const row=node("div",null,"ve-chart-value");row.setAttribute("role","listitem");
    const swatch=node("span",null,"ve-chart-swatch");swatch.style.background=x.color||neutral;
    const label=node("span",x.label,"ve-chart-label"),amount=node("strong",format(x.value)+(metric.unit?" "+metric.unit:""),"ve-chart-number");
    const percent=node("span",format(100*x.share)+"%","ve-chart-percent");
    row.append(swatch,label,amount,percent);
    if(mode==="bar"){const track=node("div",null,"ve-chart-track"),fill=node("div");fill.style.width=(100*x.value/data[0].value)+"%";fill.style.background=x.color||neutral;track.append(fill);row.append(track);}
    list.append(row);
   }
   output.append(list);
   if(data.some(x=>!x.color))output.append(node("p","Сивото означава липсващ или нееднозначен цвят от легендата.","ve-chart-note"));
  }
  selector.onchange=repaint;donut.onclick=()=>{mode="donut";repaint();};bar.onclick=()=>{mode="bar";repaint();};repaint();block.append(card);
 }
 host.append(block);
}
return {evaluate,validColor,makeColorResolver,mergeColor,chartGroups,valuesFor,render,metricDefinitions};
});
