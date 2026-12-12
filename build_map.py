from pathlib import Path
import subprocess, tempfile, shutil
with tempfile.TemporaryDirectory() as tmp:
    src=Path(tmp)/"upstream"
    subprocess.run(["git","clone","https://github.com/MartinovEm/drone-zones-bg.git",str(src)],check=True)
    subprocess.run(["git","-C",str(src),"checkout","--detach","5902a3d8a313b6cd03034736b896cf9ac4ef0ae5"],check=True)
    dest=Path("_site")
    shutil.copytree(src,dest,dirs_exist_ok=True,ignore=shutil.ignore_patterns(".git",".github"))
    (dest/".nojekyll").touch()
    assert (dest/"index.html").is_file() and (dest/"LICENSE").is_file()
    p=dest/"index.html"
    import re
    s=p.read_text(encoding="utf-8")
    s=re.sub(r"<title>.*?</title>","<title>Via Eolica – Interactive RES GIS and Environmental Map of Bulgaria</title>",s,count=1,flags=re.S)
    # Keep upstream DOM nodes for its event handlers, but hide aviation controls.
    title = "Via Eolica – Interactive RES GIS and Environmental Map of Bulgaria"
    s = re.sub(r"brand:'(?:Дрон зони в България|Bulgaria Drone Zones)'", "brand:'"+title+"'", s)
    s = s.replace("document.title = T[l].brand;", "document.title = "+repr(title)+";")
    css = """<style>
    #panel .psec:has([data-i18n="secZones"]),
    #panel .psec:has([data-i18n="secAir"]),
    #panel .psec:has([data-i18n="secNotam"]),
    #cbFire,[data-i18n="fireNote"],#wxfirefresh,#wxfiremsg,
    #flsec,#wxgj,#plnbtn,#ognbtn,#rulesbtn,#info,
    #panel a[href="bgr_drone_zones.kml"] {display:none!important}
    </style>"""
    s = s.replace("</head>", css+"</head>", 1)
    # Never fetch drone zones, even if an old dataset remains in browser cache.
    assert "\nwxLoadZones();" in s
    s = s.replace("\nwxLoadZones();", "\nwxZoneCounts();", 1)
    # Empty the aviation zone dataset, keeping the expected GeoJSON schema.
    (dest/"zones.json").write_text('{"type":"FeatureCollection","features":[]}', encoding="utf-8")
    # Prevent aviation switches from being restored from saved or shared views.
    marker = "// ---- restore the saved layer switches"
    assert marker in s
    guard = """(function(){
      var keys=['gj','airc','airs','act','aero','notam','pln','ogn','fire'];
      var get=ST.get;
      ST.get=function(k,d){return keys.indexOf(k)>=0 ? false : get.call(ST,k,d);};
    })();
    """
    s = s.replace(marker, guard+marker, 1)
    # Natura SPA (A and combined C): blue, reverse diagonal hatch.
    bird = "['in', ['get', 't'], ['literal', ['A','C']]]"
    anchor = "function natMsg(){"
    assert anchor in s
    s = s.replace(anchor, """function natBirdHatch(){
      if (map.hasImage('natbirdhatch')) return;
      var pr=2,S=16,cv=document.createElement('canvas'); cv.width=cv.height=S*pr;
      var x=cv.getContext('2d'); x.scale(pr,pr); x.strokeStyle='rgba(21,101,192,0.65)'; x.lineWidth=1.2;
      for(var o=-S;o<=S;o+=8){x.beginPath();x.moveTo(o,0);x.lineTo(o+S,S);x.stroke();}
      map.addImage('natbirdhatch',{width:S*pr,height:S*pr,data:x.getImageData(0,0,S*pr,S*pr).data},{pixelRatio:pr});
    }
    """+anchor,1)
    for before, after in [
      ("natHatch();", "natHatch(); natBirdHatch();"),
      ("'fill-color': NAT_COL", "'fill-color': ['case', "+bird+", '#1976d2', NAT_COL]"),
      ("'fill-pattern': 'nathatch'", "'fill-pattern': ['case', "+bird+", 'natbirdhatch', 'nathatch']"),
      ("'line-color': NAT_EDGE", "'line-color': ['case', "+bird+", '#0d47a1', NAT_EDGE]"),
    ]:
        assert before in s, before
        s=s.replace(before,after,1)
    # Use separate fixed-pattern layers rather than a data-driven image expression.
    s = s.replace("'fill-pattern': ['case', "+bird+", 'natbirdhatch', 'nathatch']", "'fill-pattern': 'nathatch'")
    s = s.replace("id: 'wxnat-hatch', type: 'fill', source: 'wxnat',", "id: 'wxnat-hatch', type: 'fill', source: 'wxnat', filter: ['!', "+bird+"],")
    anchor = "if (!map.getLayer('wxnat-line'))"
    assert anchor in s
    s = s.replace(anchor, """if (!map.getLayer('wxnat-birdhatch')) map.addLayer({id:'wxnat-birdhatch',type:'fill',source:'wxnat',filter:"""+bird+""",paint:{'fill-pattern':'natbirdhatch'}},b);
      """+anchor,1)
    s = s.replace("['wxnat-line', 'wxnat-hatch', 'wxnat-fill']", "['wxnat-line', 'wxnat-birdhatch', 'wxnat-hatch', 'wxnat-fill']")
    s = s.replace("window.wxNatUrl = 'natura.json';", "window.wxNatUrl = 'natura.json?v=spa-blue-2';")
    # Show the two Natura symbologies in the existing Nature menu.
    legend = """<div class="flnote" style="display:flex;flex-wrap:wrap;gap:8px;margin:6px 0">
    <span><i style="display:inline-block;width:22px;height:13px;vertical-align:middle;border:1px solid #0d47a1;background:repeating-linear-gradient(45deg,transparent 0 4px,#1565c0 4px 5px)"></i> <span class="ve-spa"></span></span>
    <span><i style="display:inline-block;width:22px;height:13px;vertical-align:middle;border:1px solid #1b5e20;background:repeating-linear-gradient(-45deg,transparent 0 4px,#2e7d32 4px 5px)"></i> <span class="ve-sci"></span></span></div>"""
    anchor = '<div class="flnote" data-i18n="natNote">'
    assert anchor in s
    s = s.replace(anchor, legend+anchor,1)
    css = """<style>
    .ve-spa:after{content:'За птиците (SPA, A/C)'}
    .ve-sci:after{content:'За местообитанията (SCI, B)'}
    html[lang="en"] .ve-spa:after{content:'Birds (SPA, A/C)'}
    html[lang="en"] .ve-sci:after{content:'Habitats (SCI, B)'}
    #cbNat .dot{background:linear-gradient(90deg,#1565c0 50%,#2e7d32 50%)!important}
    [data-i18n="natNote"]{display:none!important}
    </style>"""
    s = s.replace("</head>",css+"</head>",1)
    # Fixed catalog from supplied WMS 1.3.0 GetCapabilities.
    import json
    layers = [
        ("BGtopoVJ-raster-v3.00","BGtopoVJ"),
        ("ETK-1-5000","ЕТК 1:5000"),
        ("ETK-5k-10k","ЕТК 5k–10k"),
        ("BGtopo-1933","BGtopo 1933"),
        ("BGtopo-126k","BGtopo 126k"),
        ("BGtopo-210k","BGtopo 210k"),
        ("GkME-200k","GkME 200k"),
        ("BGtopo-100k","BGtopo 100k"),
        ("Landsat-8","Landsat-8"),
        ("Sentinel-2","Sentinel-2"),
        ("orthophoto-BG-2021","Orthophoto BG 2021"),
        ("orthophoto-BG-2022","Orthophoto BG 2022"),
        ("orthophoto-BG-2023","Orthophoto BG 2023"),
        ("orthophoto-BG-2024","Orthophoto BG 2024"),
        ("SEEtopo","SEEtopo"),
    ]
    js = """
    var KADE = """+json.dumps(layers,ensure_ascii=True).replace("<","\\u003c")+""";
    KADE.forEach(function(entry,i){
      var id='kade_'+i;
      BM[id]={layers:[id],dark:false,name:entry[1],border:'#666a70'};
      BM_ALL.push(id);
    });
    function kadeEnsure(id){
      if(id.indexOf('kade_')!==0 || map.getLayer(id)) return;
      var entry=KADE[Number(id.slice(5))]; if(!entry) return;
      if(!map.getSource(id)) map.addSource(id,{type:'raster',tileSize:256,tiles:['https://via-eolica-wms.ladenspark-efe.workers.dev/?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/png&STYLES=&LAYERS='+encodeURIComponent(entry[0])],attribution:'<a href="https://kade.si/">kade.si</a>'});
      map.addLayer({id:id,type:'raster',source:id},map.getLayer('osm')?'osm':undefined);
    }
    """
    anchor="var wxBasemap = '';"
    assert anchor in s
    s=s.replace(anchor,js+anchor,1)
    s=s.replace("  BM_ALL.forEach(function(l)", "  kadeEnsure(id);\n  BM_ALL.forEach(function(l)",1)
    anchor="    panel.innerHTML = html;"
    assert anchor in s
    s=s.replace(anchor,"""    html += '<details id="kadesub" '+(wxBasemap.indexOf('kade_')===0?'open':'')+'><summary style="cursor:pointer;padding:10px">kade.si (WMS)</summary>';
    KADE.forEach(function(entry,i){
      var safe=entry[1].replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
      html += '<button class="bmopt" data-bm="kade_'+i+'"><span class="bmdot"></span><span>'+safe+'</span></button>';
    });
    html += '</details>';
    """+anchor,1)
    s=s.replace("</head>","<style>#bmpanel{max-height:75vh;overflow-y:auto}#kadesub .bmopt{padding-left:20px}</style></head>",1)
    # Retire MapTiler basemap choices; saved retired choices fall back to OSM.
    anchor = "var BM_ORDER = ['osm', 'sat', 'dark', 'topo', 'winter', 'landscape'];"
    assert anchor in s
    s = s.replace(anchor, "delete BM.topo; delete BM.winter; delete BM.landscape;\nvar BM_ORDER = ['osm', 'sat', 'dark'];", 1)
    # Replace browser favicon with a three-bladed wind turbine.
    (dest/"via-eolica.svg").write_text("""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#eaf5f2"/><path d="M29 29L27 57H37L34 29" fill="#527b80"/><g fill="#167d78"><path id="blade" d="M32 27C26 19 29 6 33 3C37 10 36 20 34 27Z"/><use href="#blade" transform="rotate(120 32 28)"/><use href="#blade" transform="rotate(240 32 28)"/></g><circle cx="32" cy="28" r="4" fill="#164e63"/></svg>""",encoding="utf-8")
    s = re.sub(r'<link\\b[^>]*\\brel=["\\\'][^"\\\']*\\bicon\\b[^"\\\']*["\\\'][^>]*>', '', s, flags=re.I)
    s = s.replace("</head>", '<link rel="icon" type="image/svg+xml" href="via-eolica.svg?v=1"></head>', 1)
    # User-supplied unofficial XYZ endpoints; availability and usage rights unverified.
    anchor = "var wxBasemap = '';"
    google = """var GOOGLE_XYZ = {google_hybrid:'y',google_satellite:'s'};
    Object.keys(GOOGLE_XYZ).forEach(function(id){
      BM[id]={layers:[id],dark:true,name:id==='google_hybrid'?'Google Hybrid':'Google Satellite',border:'#ee2b2b'};
      BM_ORDER.push(id); BM_ALL.push(id);
    });
    function googleEnsure(id){
      if(!GOOGLE_XYZ[id] || map.getLayer(id)) return;
      if(!map.getSource(id)) map.addSource(id,{type:'raster',tileSize:256,tiles:['https://mt0.google.com/vt/lyrs='+GOOGLE_XYZ[id]+'&hl=en&x={x}&y={y}&z={z}'],attribution:'Google'});
      map.addLayer({id:id,type:'raster',source:id,layout:{visibility:'none'}},map.getLayer('osm')?'osm':undefined);
    }
    """
    assert anchor in s
    s=s.replace(anchor,google+anchor,1)
    assert "  kadeEnsure(id);" in s
    s=s.replace("  kadeEnsure(id);","  googleEnsure(id);\n  kadeEnsure(id);",1)
    p.write_text(s,encoding="utf-8")
