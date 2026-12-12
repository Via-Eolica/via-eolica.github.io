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
    # GWA: publish original rasters and lazy-load independent image overlays.
    for name in ("BGR_wind-speed_150m.tif","BGR_power-density_150m.tif"):
        shutil.copy2(name,dest/name)
    import rasterio
    from rasterio.warp import calculate_default_transform, reproject, Resampling, transform_bounds
    import numpy as np
    from PIL import Image
    metadata={}
    for k,maximum in (("wind-speed",12),("power-density",2500)):
        with rasterio.open("BGR_"+k+"_150m.tif") as src:
            tr,w,h=calculate_default_transform(src.crs,"EPSG:3857",src.width,src.height,*src.bounds)
            arr=np.full((h,w),np.nan,dtype="float32")
            reproject(rasterio.band(src,1),arr,src_transform=src.transform,src_crs=src.crs,src_nodata=src.nodata,dst_transform=tr,dst_crs="EPSG:3857",dst_nodata=np.nan,resampling=Resampling.nearest)
            valid=np.isfinite(arr)&(arr>=0)
            rgba=np.zeros((h,w,4),dtype=np.uint8)
            for i,channel in enumerate(zip(*[(37,52,148),(65,182,196),(255,255,178),(253,141,60),(189,0,38)])):
                rgba[:,:,i][valid]=np.interp(arr[valid],np.linspace(0,maximum,5),channel).astype(np.uint8)
            rgba[:,:,3][valid]=255
            Image.fromarray(rgba).save(dest/("gwa-"+k+".png"))
            bounds=rasterio.transform.array_bounds(h,w,tr)
            metadata[k]=list(transform_bounds("EPSG:3857","EPSG:4326",*bounds))
    gwa = """<script src="https://cdn.jsdelivr.net/npm/geotiff@2.1.3/dist-browser/geotiff.js"></script>
    <script>
    (function(){
      function init(){
        if(typeof map==='undefined' || !map.getLayer('osm')) return;
        var panel=document.getElementById('panel'); if(!panel || document.getElementById('gwaPanel')) return;
        var el=document.createElement('div'); el.className='psec'; el.id='gwaPanel';
        el.innerHTML='<details><summary style="cursor:pointer">ВЯТЪРЕН ПОТЕНЦИАЛ · 150 m</summary><select id="gwaChoice" style="max-width:100%"><option value="">Изключен</option><option value="wind-speed">Скорост на вятъра (m/s)</option><option value="power-density">Плътност на мощността (W/m²)</option></select><div>Непрозрачност <input id="gwaOpacity" type="range" min="0" max="100" value="65"></div><div style="height:12px;background:linear-gradient(to right,#253494,#41b6c4,#ffffb2,#fd8d3c,#bd0026)"></div><div id="gwaLegend"></div><small id="gwaStatus"></small><small> Global Wind Atlas · DTU / World Bank</small></details>';
        panel.appendChild(el);
        var choice=el.querySelector('#gwaChoice'), opacity=el.querySelector('#gwaOpacity'), status=el.querySelector('#gwaStatus'), legend=el.querySelector('#gwaLegend'), seq=0, datasets={};
        var bounds="""+json.dumps(metadata)+""";
        function hide(){Object.keys(datasets).forEach(function(k){if(map.getLayer('gwa-'+k))map.setLayoutProperty('gwa-'+k,'visibility','none');});}
        choice.onchange=async function(){
          var k=choice.value, n=++seq; hide(); status.textContent=''; legend.textContent='';
          if(!k)return;
          var max=k==='wind-speed'?12:2500;
          legend.textContent=k==='wind-speed'?'0 · 3 · 6 · 9 · 12 m/s':'0 · 625 · 1250 · 1875 · 2500 W/m²';
          try{
            status.textContent='Зареждане…';
            if(!datasets[k]){
              datasets[k]={b:bounds[k],url:'gwa-'+k+'.png'};
            }
            if(n!==seq)return;
            var d=datasets[k],id='gwa-'+k,b=d.b;
            if(!map.getSource(id))map.addSource(id,{type:'image',url:d.url,coordinates:[[b[0],b[3]],[b[2],b[3]],[b[2],b[1]],[b[0],b[1]]]});
            if(!map.getLayer(id)){
              var ls=map.getStyle().layers, before=ls.find(function(l){return ['osm','sat','lbl','dg','mt_topo','mt_winter','mt_landscape'].indexOf(l.id)<0 && l.type!=='background' && l.type!=='raster';});
              map.addLayer({id:id,type:'raster',source:id,paint:{'raster-opacity':Number(opacity.value)/100}},before?before.id:undefined);
            }
            map.setLayoutProperty(id,'visibility','visible');map.setPaintProperty(id,'raster-opacity',Number(opacity.value)/100);status.textContent='';
          }catch(e){if(n===seq)status.textContent='Грешка при зареждане: '+e.message;}
        };
        opacity.oninput=function(){var id='gwa-'+choice.value;if(map.getLayer(id))map.setPaintProperty(id,'raster-opacity',Number(opacity.value)/100);};
        map.on('click',async function(e){var k=choice.value,d=datasets[k];if(!d)return;try{if(!d.a){var t=await GeoTIFF.fromUrl('BGR_'+k+'_150m.tif'),im=await t.getImage();d.a=(await im.readRasters())[0];d.w=im.getWidth();d.h=im.getHeight();d.rawBounds=im.getBoundingBox();d.nd=im.getGDALNoData();} }catch(err){status.textContent='Справката не е налична';return;} if(choice.value!==k)return;var b=d.rawBounds,x=Math.floor((e.lngLat.lng-b[0])/(b[2]-b[0])*d.w),y=Math.floor((b[3]-e.lngLat.lat)/(b[3]-b[1])*d.h);if(x<0||y<0||x>=d.w||y>=d.h)return;var v=d.a[y*d.w+x];status.textContent=Number.isFinite(v)&&v!==d.nd&&v>=0?v.toFixed(2)+(k==='wind-speed'?' m/s':' W/m²'):'Няма данни';});
      }
      if(typeof map!=='undefined'){if(map.loaded())init();else map.once('load',init);}
    })();
    </script>"""
    assert "</body>" in s
    s=s.replace("</body>",gwa+"</body>",1)
    # Publish project-specific information page and replace only the footer link.
    shutil.copy2("about.html",dest/"about.html")
    anchor = 'href="https://github.com/MartinovEm/drone-zones-bg" target="_blank" rel="noopener" data-i18n="moreinfo"'
    assert anchor in s
    s=s.replace(anchor,'href="about.html" target="_blank" rel="noopener" data-i18n="moreinfo"',1)
    # Rebrand installable web app and home-screen icons.
    import json
    from PIL import Image, ImageDraw
    manifest=json.loads((dest/"manifest.webmanifest").read_text(encoding="utf-8"))
    manifest.update(name=title,short_name="Via Eolica",description="Интерактивна GIS карта на възобновяемите енергийни ресурси и природозащитните ограничения в България.",theme_color="#eaf5f2",background_color="#eaf5f2")
    manifest["icons"]=[]
    for size in (192,512,180):
        im=Image.new("RGB",(size,size),"#eaf5f2")
        d=ImageDraw.Draw(im)
        def poly(points,color):
            d.polygon([(round(x*size/64),round(y*size/64)) for x,y in points],fill=color)
        poly([(30,29),(27,54),(37,54),(34,29)],"#527b80")
        import math
        for angle in (0,120,240):
            a=math.radians(angle)
            pts=[(32+(x-32)*math.cos(a)-(y-28)*math.sin(a),28+(x-32)*math.sin(a)+(y-28)*math.cos(a)) for x,y in [(32,28),(28,19),(32,8),(36,17),(34,27)]]
            poly(pts,"#167d78")
        d.ellipse(tuple(round(v*size/64) for v in (28,24,36,32)),fill="#164e63")
        name="icons/via-eolica-"+str(size)+".png"
        im.save(dest/name)
        if size!=180:
            manifest["icons"].append(dict(src=name,sizes=f"{size}x{size}",type="image/png",purpose="any"))
    (dest/"manifest.webmanifest").write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding="utf-8")
    s=s.replace('href="manifest.webmanifest"','href="manifest.webmanifest?v=via-eolica-1"')
    s=s.replace('href="icons/apple-touch-icon.png?v=2"','href="icons/via-eolica-180.png"')
    s=s.replace('name="apple-mobile-web-app-title" content="Дрон зони"','name="apple-mobile-web-app-title" content="Via Eolica"')
    # Keep the address bar clean; preserve incoming shared view until parsed.
    anchor = "history.replaceState(null, '', '#' + c.lat.toFixed(5) + '/' + c.lng.toFixed(5) + '/' + map.getZoom().toFixed(2));"
    assert anchor in s
    s=s.replace(anchor,"history.replaceState(history.state, '', location.pathname);",1)
    s=s.replace("</head>","<script>(function(){var u=new URL(location.href);Array.from(u.searchParams.keys()).forEach(function(k){if(k.toLowerCase().indexOf('utm_')===0)u.searchParams.delete(k);});if(u.href!==location.href)history.replaceState(history.state,'',u.pathname+u.search+u.hash);})();</script></head>",1)
    s=s.replace("location.href = location.pathname + location.hash;","location.href = location.pathname + '#' + map.getCenter().lat.toFixed(5) + '/' + map.getCenter().lng.toFixed(5) + '/' + map.getZoom().toFixed(2);")
    s=s.replace("</head>","<style>.maplibregl-ctrl-bottom-right .maplibregl-ctrl-group{background:var(--glass-bg);border:1px solid var(--border);border-radius:19px;box-shadow:var(--shadow);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);overflow:hidden}.maplibregl-ctrl-bottom-right .maplibregl-ctrl-group button{width:36px;height:36px;background-color:transparent;border-radius:0}.maplibregl-ctrl-bottom-right .maplibregl-ctrl-group button+button{border-top:1px solid var(--border)}.maplibregl-ctrl-bottom-right .maplibregl-ctrl-group button:hover{background-color:var(--hover)}:root[data-theme=\"dark\"] .maplibregl-ctrl-bottom-right .maplibregl-ctrl-group .maplibregl-ctrl-icon{filter:invert(1)}</style></head>",1)
    # Replace known-voltage support geometry, retaining original fallback for unknown voltage.
    obs_anchor = "  if (p.k === 'tower'){\n    var cls ="
    assert obs_anchor in s
    s=s.replace(obs_anchor,"  // Open steel lattice and concrete distribution supports (schematic geometry).\n  var concrete = function(){ tiers(H,[0.38,0.33,0.28,0.23],'#a4a6a8'); P(arm(3,0.35),H*0.91,H*0.95,'#74787b'); };\n  if ((p.k === 'tower' || p.k === 'pole' || p.k === 'upole') && +p.v === 20){ concrete(); return; }\n  if ((p.k === 'tower' || p.k === 'pole' || p.k === 'upole') && [110,220,400].indexOf(+p.v)>=0){\n    var cls=+p.v, T=(OBS.idx.towers||{})[String(cls)]||{low:16,h:27.5}, sc=Math.max(0.5,Math.min(2.5,H/(T.h||H)));\n    var low=Math.min(T.low*H/(T.h||H),H*0.75), steel='#626b72', base=(cls===400?3.5:cls===220?2.8:2.1)*sc;\n    var pt=function(a,b){return [x+(a*Math.cos(th)-b*Math.sin(th))/mx,y+(a*Math.sin(th)+b*Math.cos(th))/my];};\n    var bar=function(a,b,c,d,z0,z1,w){var len=Math.hypot(c-a,d-b)||1, ux=-(d-b)/len*w/2,uy=(c-a)/len*w/2;P([pt(a+ux,b+uy),pt(c+ux,d+uy),pt(c-ux,d-uy),pt(a-ux,b-uy),pt(a+ux,b+uy)],z0,z1,steel);};\n    var n=8,w=0.25*sc;\n    for(var j=0;j<n;j++){var z0=H*j/n,z1=H*(j+1)/n,r=base*(1-0.8*(j+0.5)/n);\n      var corners=[[-r,-r],[r,-r],[r,r],[-r,r]];\n      corners.forEach(function(a,i){var b=corners[(i+1)%4];bar(a[0]-w/2,a[1],a[0]+w/2,a[1],z0,z1,w);bar(a[0],a[1],b[0],b[1],z0,z0+Math.min(w,z1-z0),w);\n        for(var q=0;q<3;q++){var t0=q/3,t1=(q+1)/3;bar(a[0]+(b[0]-a[0])*t0,a[1]+(b[1]-a[1])*t0,a[0]+(b[0]-a[0])*t1,a[1]+(b[1]-a[1])*t1,z0+(z1-z0)*t0,z0+(z1-z0)*t1,w*0.65);}\n      });\n    }\n    var arms=cls===400?[[0,15],[(H-low)*0.6/sc,12]]:cls===220?[[0,12],[6,9.6]]:[[0,7],[3.5,9],[7,7]];\n    arms.forEach(function(a){var z=low+a[0]*sc;if(z<H)P(arm(a[1]*sc,0.65*sc),Math.max(0,z-0.3*sc),Math.min(H,z+0.3*sc),steel);});return;\n  }\n"+obs_anchor,1)
    p.write_text(s,encoding="utf-8")
