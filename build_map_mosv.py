from pathlib import Path
import subprocess, tempfile, shutil
from upstream_services import remove_inherited_services
with tempfile.TemporaryDirectory() as tmp:
    src=Path(tmp)/"upstream"
    subprocess.run(["git","clone","https://github.com/MartinovEm/drone-zones-bg.git",str(src)],check=True)
    subprocess.run(["git","-C",str(src),"checkout","--detach","5902a3d8a313b6cd03034736b896cf9ac4ef0ae5"],check=True)
    dest=Path("_site")
    def public_files(directory, names):
        excluded={".git",".github"}
        if Path(directory)==src:
            excluded.update({"tools","README.md"})
        return set(names)&excluded
    shutil.copytree(src,dest,dirs_exist_ok=True,ignore=public_files)
    shutil.copy2("README.md",dest/"README.md")
    (dest/".nojekyll").touch()
    assert (dest/"index.html").is_file() and (dest/"LICENSE").is_file()
    p=dest/"index.html"
    import re
    s=remove_inherited_services(p.read_text(encoding="utf-8"))
    scale_anchor = "lbl.textContent = fmt(d); place();"
    assert s.count(scale_anchor)==1
    s=s.replace(scale_anchor,"el.dataset.meters=String(d); "+scale_anchor,1)
    terrain_mode = "map.setTerrain(d2 ? null : {source: 'dem', exaggeration: 1.15});"
    assert s.count(terrain_mode)==1
    s=s.replace(terrain_mode, terrain_mode.replace("1.15", "1.0"),1)
    # Restore the original native camera engine from release 977de5e.
    maplibre_version = "4.7.1"
    vendor_dir = dest/"vendor"
    vendor_dir.mkdir(exist_ok=True)
    for ext in ("js", "css"):
        old=f"https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.{ext}"
        new=f"vendor/maplibre-gl-{maplibre_version}.{ext}"
        assert old in s, "MapLibre version reference changed"
        subprocess.run(["curl","--fail","--location","--retry","3","--silent","--show-error",
                        f"https://cdn.jsdelivr.net/npm/maplibre-gl@{maplibre_version}/dist/maplibre-gl.{ext}",
                        "-o",str(dest/new)],check=True)
        s=s.replace(old,new,1)
    # Use the same pinned Three.js build for all custom layers and the browser probe.
    subprocess.run(["curl","--fail","--location","--retry","3","--silent","--show-error",
                    "https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.min.js",
                    "-o", str(vendor_dir/"three-0.160.1.min.js")],check=True)
    # GeoTIFF is a core runtime dependency, keep it local like MapLibre and Three.
    subprocess.run(["curl","--fail","--location","--retry","3","--silent","--show-error",
                    "https://cdn.jsdelivr.net/npm/geotiff@2.1.3/dist-browser/geotiff.js",
                    "-o", str(vendor_dir/"geotiff-2.1.3.js")],check=True)
    # The approved native 3D camera has maxPitch 80. Clamp only persisted
    # state left by the newer experimental camera so reopening is safe.
    restore_pitch = "if (sm === '3d') map.jumpTo({pitch: ST.get('pitch', 0), bearing: ST.get('bearing', 0)}); });"
    assert restore_pitch in s
    s=s.replace(restore_pitch, "if (sm === '3d') map.jumpTo({pitch: Math.min(80, ST.get('pitch', 0)), bearing: ST.get('bearing', 0)}); });",1)
    s=re.sub(r"<title>.*?</title>","<title>Via Eolica – Interactive RES GIS and Environmental Map of Bulgaria</title>",s,count=1,flags=re.S)
    # Replace inherited social preview metadata without altering license attribution.
    def keep_preview_meta(match):
        tag = match.group(0)
        attrs = re.findall(r"""(?:name|property|itemprop)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))""", tag, flags=re.I)
        keys = [next((v for v in group if v), "").lower() for group in attrs]
        return "" if any(k.startswith(("og:", "twitter:", "article:")) or k in ("description", "author", "image", "thumbnailurl", "title", "application-name") for k in keys) else tag
    head_end = s.index("</head>")
    head = re.sub(r"<meta\b[^>]*>", keep_preview_meta, s[:head_end], flags=re.I)
    preview = """
    <meta name="description" content="Интерактивна ГИС платформа за възобновяема енергия и природозащита в България.">
    <meta property="og:type" content="website">
    <meta property="og:title" content="Via Eolica">
    <meta property="og:site_name" content="Via Eolica">
    <meta property="og:description" content="Интерактивна ГИС платформа за възобновяема енергия и природозащита в България.">
    <meta property="og:url" content="https://via-eolica.github.io/">
    <meta name="twitter:card" content="summary">
    <meta name="twitter:title" content="Via Eolica">
    <meta name="twitter:description" content="Интерактивна ГИС платформа за възобновяема енергия и природозащита в България.">
    """
    s = head + preview + s[head_end:]
    # ESO has its own detailed click window. Suppress the upstream chooser only on ESO hits.
    click_anchor = "    if (window.wxRulerOn) return; // measure tool active: a click places a pin, not a zone popup"
    assert click_anchor in s
    s = s.replace(click_anchor, click_anchor + "\n    var veGridHit = window.veGridFeatureAt && window.veGridFeatureAt(e.point); if (veGridHit && veGridHit.source !== 'native') return;\n    var veProjectWind = ['ve-wind-projects-turbines','ve-wind-projects-turbines-styled','ve-wind-existing-turbines','ve-wind-existing-turbines-styled','ve-wind-ghost-turbines','ve-wind-ghost-turbines-styled','ve-wind-demolished-turbines'].filter(function(id){return map.getLayer(id);}); if(veProjectWind.length && map.queryRenderedFeatures(e.point,{layers:veProjectWind}).length) return;", 1)
    # When the official cadastral layer is enabled, its point query owns
    # the parcel click. The popup provides access to overlapping layers.
    cad_anchor = "    var list = window.wxPickAt(e.point);"
    assert s.count(cad_anchor)==1
    s=s.replace(cad_anchor, cad_anchor+"\n    if (window.veCadastreHandleClick && window.veCadastreHandleClick(e,list)) { if (curPopup) curPopup.remove(); curPopup=null; selShown(null); return; }",1)
    # Move turbines out of the grid source. Coordinates still include every
    # delta row and the skipped row's original id counter is retained.
    native_point = "    out.push({type: 'Feature', id: base + n++, geometry: {type: 'Point', coordinates: [x / S, y / S]}, properties: pr}); });"
    assert native_point in s
    s = s.replace(native_point, "    if (pr.k === 'turbine'){ n++; return; }\n" + native_point, 1)
    # Keep upstream DOM nodes for its event handlers, but hide aviation controls.
    title = "Via Eolica – Interactive RES GIS and Environmental Map of Bulgaria"
    s = re.sub(r"brand:'(?:Дрон зони в България|Bulgaria Drone Zones)'", "brand:'"+title+"'", s)
    s = s.replace("document.title = T[l].brand;", "document.title = "+repr(title)+";")
    css = """<style>
    #panel .psec:has([data-i18n="secZones"]),
    #panel .psec:has([data-i18n="secAir"]),
    #panel .psec:has([data-i18n="secNotam"]),
    #cbFire,[data-i18n="fireNote"],#wxfirefresh,#wxfiremsg,
    #flsec,#wxwarn,#wxgj,#plnbtn,#ognbtn,#rulesbtn,#info,
    #panel a[href="bgr_drone_zones.kml"] {display:none!important}
    </style>"""
    s = s.replace("</head>", css+"</head>", 1)
    # Never fetch drone zones, even if an old dataset remains in browser cache.
    assert "\nwxLoadZones();" in s
    s = s.replace("\nwxLoadZones();", "\nwxZoneCounts();", 1)
    # Empty the aviation zone dataset, keeping the expected GeoJSON schema.
    (dest/"zones.json").write_text('{"type":"FeatureCollection","features":[]}', encoding="utf-8")
    # Keep hidden overlay switches off in saved or shared views.
    marker = "// ---- restore the saved layer switches"
    assert marker in s
    guard = """(function(){
      var keys=['warn','gj','airc','airs','act','aero','notam','pln','ogn','fire'];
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
    # Esri World Imagery without the separate place-name layer. Request only
    # published cache levels; missing tiles return 404 rather than a blank image,
    # allowing MapLibre's parent tile fallback. Permit digital zoom to level 24.
    s, count = re.subn(r"(?m)^(\s*)sat:\s*\{type:\s*'raster',.*?\},\s*$",
        lambda m: m.group(1)+"sat: {type: 'raster', tiles: ['https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?blankTile=false'], tileSize: 256, maxzoom: 23, attribution: 'Imagery &copy; Esri, Vantor, Earthstar Geographics, and the GIS User Community'},", s, count=1)
    assert count == 1, "Satellite source not found"
    assert "var map = new maplibregl.Map({" in s
    s=s.replace("var map = new maplibregl.Map({", "var map = new maplibregl.Map({\n  maxZoom: 24,", 1)
    assert "var BM_ORDER = " in s
    s=s.replace("var BM_ORDER = ", "BM.sat.layers=['sat']; BM.sat.name='Esri World Imagery';\nvar BM_ORDER = ",1)
    # Migrate the old Google Satellite selection while retaining the separate
    # Google Hybrid option for users who explicitly want that labelled layer.
    assert "window.wxApplyBasemap = function(id){" in s
    s=s.replace("window.wxApplyBasemap = function(id){", "window.wxApplyBasemap = function(id){\n  if(id==='google_satellite') id='sat';",1)
    # Restore a previously selected satellite/hybrid view as the new clean Esri imagery.
    s=s.replace("window.wxApplyBasemap(ST.get('basemap', 'osm'))", "window.wxApplyBasemap(ST.get('basemap', 'osm')==='google_hybrid'?'sat':ST.get('basemap', 'osm'))",1)
    # User-supplied unofficial XYZ endpoints; availability and usage rights unverified.
    anchor = "var wxBasemap = '';"
    google = """var GOOGLE_XYZ = {google_hybrid:'y'};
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
    gwa = """<script src="vendor/geotiff-2.1.3.js"></script>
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
              var ls=map.getStyle().layers, before=ls.find(function(l){return ['osm','sat','lbl','dg'].indexOf(l.id)<0 && l.type!=='background' && l.type!=='raster';});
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
    subprocess.run(["node","tests/cadastre-metadata.cjs"],check=True)
    subprocess.run(["node","tests/protected-boundaries.cjs"],check=True)
    shutil.copy2("cadastre-layer.js",dest/"cadastre-layer.js")
    s=s.replace("</body>",'<script src="cadastre-layer.js?v=1" defer></script>\n</body>',1)
    shutil.copy2("thematic-layer-order.js",dest/"thematic-layer-order.js")
    s=s.replace("</body>",'<script src="thematic-layer-order.js?v=10" defer></script>\n</body>',1)
    # Publish the project's information page and license.
    shutil.copy2("about.html",dest/"about.html")
    shutil.copy2("LICENSE",dest/"LICENSE")
    anchor = 'href="https://github.com/MartinovEm/drone-zones-bg" target="_blank" rel="noopener" data-i18n="moreinfo"'
    assert anchor in s
    s=s.replace(anchor,'href="about.html" target="_blank" rel="noopener" data-i18n="moreinfo"',1)
    # Apply the approved logo and all browser/PWA icon formats.
    from brand_assets import install_branding
    s=install_branding(dest,s)
    subprocess.run(["python3","tests/test_brand_assets.py"],env=__import__("os").environ|{"PYTHONPATH":"."},check=True)
    # Do not destroy a portable shared-view URL during map moves or reloads.
    anchor = "history.replaceState(null, '', '#' + c.lat.toFixed(5) + '/' + c.lng.toFixed(5) + '/' + map.getZoom().toFixed(2));"
    assert anchor in s
    s=s.replace(anchor,"if (!window.VeShareCodec.hasShare(location)) history.replaceState(history.state, '', location.pathname + (new URLSearchParams(location.search).get('private') === '1' ? '?private=1' : ''));",1)
    s=s.replace("</head>","<script>(function(){var u=new URL(location.href);Array.from(u.searchParams.keys()).forEach(function(k){if(k.toLowerCase().indexOf('utm_')===0)u.searchParams.delete(k);});if(u.href!==location.href)history.replaceState(history.state,'',u.pathname+u.search+u.hash);})();</script></head>",1)
    s=s.replace("location.href = location.pathname + location.hash;","location.href = location.pathname + '#' + map.getCenter().lat.toFixed(5) + '/' + map.getCenter().lng.toFixed(5) + '/' + map.getZoom().toFixed(2);")
    s=s.replace("</head>","<style>.maplibregl-ctrl-bottom-right .maplibregl-ctrl-group{background:var(--glass-bg);border:1px solid var(--border);border-radius:19px;box-shadow:var(--shadow);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);overflow:hidden}.maplibregl-ctrl-bottom-right .maplibregl-ctrl-group button{width:36px;height:36px;background-color:transparent;border-radius:0}.maplibregl-ctrl-bottom-right .maplibregl-ctrl-group button+button{border-top:1px solid var(--border)}.maplibregl-ctrl-bottom-right .maplibregl-ctrl-group button:hover{background-color:var(--hover)}:root[data-theme=\"dark\"] .maplibregl-ctrl-bottom-right .maplibregl-ctrl-group .maplibregl-ctrl-icon{filter:invert(1)}</style></head>",1)
    # True 3D power supports; retain upstream extrusion fallback if Three.js is unavailable.
    s=s.replace("</head>",'<script src="vendor/three-0.160.1.min.js"></script></head>',1)
    # Decouple buildings from electrical network and 3D-mode switches.
    building_mode = "map.setLayoutProperty('buildings', 'visibility', (!d2 && bOn) ? 'visible' : 'none');"
    building_grid = "if (map.getLayer('buildings')) map.setLayoutProperty('buildings', 'visibility', (OBS.on && window.wxMode === '3d') ? 'visible' : 'none');"
    assert building_mode in s and building_grid in s
    s=s.replace(building_mode,"window.veSyncBuildings3D?.();",1).replace(building_grid,"window.veSyncBuildings3D?.();",1)
    obs_hook = "function obsRefresh(){"
    assert obs_hook in s
    subprocess.run(["node","--check","power-mesh-3d.js"],check=True)
    subprocess.run(["node","tests/power-mesh-3d.cjs"],check=True)
    s=s.replace(obs_hook,Path("power-mesh-3d.js").read_text(encoding="utf-8")+"\n"+obs_hook,1)
    
    s=s.replace("Препятствия", "ЕП и ЕР мрежа")
    s=s.replace("secObs:'Obstacles'", "secObs:'Transmission and distribution grid'")
    s=s.replace("obsShow:'Obstacles'", "obsShow:'Transmission and distribution grid'")
    shutil.copy2("mosv-priority.geojson",dest/"mosv-priority.geojson")
    s=s.replace("</body>",'<script>\n(function(){\nfunction init(){\n const panel=document.getElementById(\'panel\'); if(!panel||document.getElementById(\'mosvPanel\'))return;\n const id=\'mosv-priority\', fill=id+\'-fill\', line=id+\'-line\';\n const el=document.createElement(\'div\');el.className=\'psec\';el.id=\'mosvPanel\';\n el.innerHTML=\'<details><summary style="cursor:pointer">ПРИОРИТЕТНИ ЗОНИ ЗА ВЯТЪРНА ЕНЕРГИЯ</summary><label><input type="checkbox" checked> Приоритетни зони за вятърна енергия</label><div style="display:flex;align-items:center;gap:8px;margin:6px 0"><span style="display:inline-block;width:22px;height:14px;background:rgba(147,197,253,.35);border:2px solid #2563eb"></span><span>Приоритетни зони за вятърна енергия</span></div><div>Непрозрачност <input type="range" min="0" max="100" value="35"></div><small></small></details>\';panel.appendChild(el);\n const cb=el.querySelector(\'input[type=checkbox]\'),op=el.querySelector(\'input[type=range]\'),status=el.querySelector(\'small\');\n cb.onchange=function(){try{\n if(cb.checked&&!map.getSource(id)){\n map.addSource(id,{type:\'geojson\',data:\'mosv-priority.geojson\',attribution:\'МОСВ · Приложение 1\'});\n map.addLayer({id:fill,type:\'fill\',source:id,paint:{\'fill-color\':\'#93c5fd\',\'fill-opacity\':Number(op.value)/100}});\n map.addLayer({id:line,type:\'line\',source:id,paint:{\'line-color\':\'#2563eb\',\'line-width\':1.3}});\n map.on(\'click\',fill,function(e){const p=e.features[0].properties,box=document.createElement(\'div\');[\'Text\',\'area_ha\',\'area_m2\',\'Area_km2\'].forEach(function(k){const d=document.createElement(\'div\');d.textContent=k+\': \'+p[k];box.appendChild(d);});new maplibregl.Popup().setLngLat(e.lngLat).setDOMContent(box).addTo(map);});\n }\n [fill,line].forEach(function(k){if(map.getLayer(k))map.setLayoutProperty(k,\'visibility\',cb.checked?\'visible\':\'none\');});status.textContent=\'\';\n }catch(e){status.textContent=e.message;}};\n op.oninput=function(){if(map.getLayer(fill))map.setPaintProperty(fill,\'fill-opacity\',Number(op.value)/100);};\n map.on(\'error\',function(e){if(cb.checked&&e.sourceId===id)status.textContent=\'Грешка при зареждане на слоя.\';});\n cb.onchange();\n}\nif(typeof map!==\'undefined\'){if(map.loaded())init();else map.once(\'load\',init);}\n})();\n</script>'+"</body>",1)
    if __import__("os").path.isfile("soil.geojson"):
        soil_data=json.loads(__import__("pathlib").Path("soil.geojson").read_text(encoding="utf-8"))
        for feature in soil_data["features"]:
            geom=feature["geometry"]
            if geom.get("type") is None:
                geom["type"]="Polygon"
        (dest/"soil.geojson").write_text(json.dumps(soil_data,ensure_ascii=False,separators=(",",":")),encoding="utf-8")
    s=s.replace("</body>","<script>\n(function(){\nfunction init(){\nconst panel=document.getElementById('panel');if(!panel||document.getElementById('soilPanel'))return;\nconst el=document.createElement('div');el.id='soilPanel';el.className='psec';el.innerHTML='<details><summary>ПОЧВЕНА КАРТА НА БЪЛГАРИЯ – 1:400 000</summary><label><input type=\"checkbox\"> Почвена карта</label><div>Непрозрачност <input type=\"range\" min=\"0\" max=\"100\" value=\"55\"></div><small></small><details><summary>Легенда по FAO</summary><div class=\"soilLegend\"></div></details></details>';panel.appendChild(el);\nconst cb=el.querySelector('input'),op=el.querySelector('input[type=range]'),status=el.querySelector('small'),legend=el.querySelector('.soilLegend');\nconst colors={CH:'#795548',LV:'#d9a441',CM:'#c88753',FL:'#75b9ad',VR:'#82739e',PH:'#a18b55',LP:'#b7b7a4',RG:'#e4c89b',GL:'#78a6d1',PL:'#d8bb73',AR:'#efdb9c',HS:'#625345',SN:'#d4a0b0',SC:'#b4a1cf',AL:'#c87c67',AC:'#df9568',PZ:'#a4b8c5',UM:'#8d9b66'};\nwindow.veSoilLegendColor=p=>colors[String(p?.FAOSMU||p?.soilGroup||'').slice(0,2).toUpperCase()]||'#aaaaaa';\nlet pending=false;\ncb.onchange=async function(){try{\nif(cb.checked&&!map.getSource('soil-bg')&&!pending){pending=true;status.textContent='Зареждане…';const response=await fetch('soil.geojson');if(!response.ok)throw Error('Липсва soil.geojson');const data=await response.json();const groups=new Set();data.features.forEach(f=>{const g=String(f.properties.FAOSMU||'').slice(0,2).toUpperCase()||'—';f.properties.soilGroup=g;groups.add(g);});const expr=['match',['get','soilGroup']];legend.replaceChildren();Array.from(groups).sort().forEach(g=>{const c=colors[g]||'#aaaaaa';expr.push(g,c);const d=document.createElement('div'),sw=document.createElement('span');sw.style.cssText='display:inline-block;width:16px;height:12px;margin-right:6px;background:'+c;d.append(sw,document.createTextNode(g));legend.append(d);});expr.push('#aaaaaa');map.addSource('soil-bg',{type:'geojson',data});const before=map.getStyle().layers.find(l=>l.type==='symbol');map.addLayer({id:'soil-bg-fill',type:'fill',source:'soil-bg',paint:{'fill-color':expr,'fill-opacity':Number(op.value)/100,'fill-outline-color':'#746653'}},before&&before.id);map.on('click','soil-bg-fill',e=>{if(window.veCadastreOwnsClick?.(e))return;const p=e.features[0].properties,b=document.createElement('div');['BG_LEGENDE','NAME_LAT','FAOSMU','TEXTURE','MOSHTN','Area_ha'].forEach(k=>{const d=document.createElement('div');d.textContent=k+': '+(p[k]??'');b.append(d);});new maplibregl.Popup().setLngLat(e.lngLat).setDOMContent(b).addTo(map);});status.textContent='';}\nif(map.getLayer('soil-bg-fill'))map.setLayoutProperty('soil-bg-fill','visibility',cb.checked?'visible':'none');\n}catch(e){status.textContent=e.message;}finally{pending=false;}};\nop.oninput=()=>{if(map.getLayer('soil-bg-fill'))map.setPaintProperty('soil-bg-fill','fill-opacity',Number(op.value)/100);};\n}\nif(typeof map!=='undefined'){if(map.loaded())init();else map.once('load',init);}\n})();\n</script>"+"</body>",1)
    # Restore OSM 2D and clear the upstream overlay switches on a fresh opening.
    # The upstream settings store is still usable during the current visit,
    # but is cleared before any map/layer state is restored on a new load.
    store_anchor = "var Z = {type: 'FeatureCollection', features: []};"
    assert store_anchor in s, "Cannot find settings initialization boundary"
    s = s.replace(store_anchor, "if (!ST.shared) ST.clear();" + store_anchor, 1)
    assert "ST.get('obs', true)" in s
    s = s.replace("ST.get('obs', true)", "ST.get('obs', false)", 1)
    # The Ministry of Environment priority layer was historically prechecked.
    # Switch it off by default, keeping the checkbox and its normal handler.
    priority_checked = '<label><input type="checkbox" checked> Приоритетни зони за вятърна енергия</label>'
    assert priority_checked in s
    s = s.replace(priority_checked,
                  '<label><input type="checkbox"> Приоритетни зони за вятърна енергия</label>', 1)
    # For polygon area mode, ruler segment labels show only side lengths,
    # never the cumulative distance on the last segment.
    ruler_total = "if (i === nseg-1 && nseg >= 2) html = fmt(seg[i])"
    assert ruler_total in s, "Upstream ruler label expression has changed"
    s = s.replace(ruler_total,
                  "if (!window.wxAreaMode && i === nseg-1 && nseg >= 2) html = fmt(seg[i])", 1)
    # User-initiated geolocation; no background tracking or external transmission.
    geolocation = """<script>
(function(){
 function init(){
   if(typeof map==='undefined'||!window.maplibregl||!maplibregl.GeolocateControl)return;
   if(document.querySelector('.maplibregl-ctrl-bottom-right .maplibregl-ctrl-geolocate'))return;
   const control=new maplibregl.GeolocateControl({
     positionOptions:{enableHighAccuracy:true,timeout:15000,maximumAge:10000},
     trackUserLocation:false,showUserLocation:true,showAccuracyCircle:true,
     fitBoundsOptions:{maxZoom:16}
   });
   map.addControl(control,'bottom-right');
   const button=document.querySelector('.maplibregl-ctrl-bottom-right .maplibregl-ctrl-geolocate');
   const compass=document.querySelector('.maplibregl-ctrl-bottom-right .maplibregl-ctrl-compass');
   if(button){
     button.title='Текущо местоположение';button.setAttribute('aria-label','Текущо местоположение');
     if(compass&&compass.parentElement){
       const wrapper=button.parentElement;
       compass.insertAdjacentElement('afterend',button);
       if(wrapper!==button.parentElement)wrapper.style.display='none';
     }
   }
   control.on('error',function(e){
     const notice=document.createElement('div');notice.setAttribute('role','status');
     notice.style.cssText='position:fixed;bottom:80px;right:60px;z-index:9999;max-width:230px;padding:10px;background:white;color:#243746;border-radius:8px;box-shadow:0 2px 8px #0004';
     notice.textContent=e.code===1?'Разрешете достъп до местоположението.':'Местоположението не е достъпно. Опитайте отново.';
     document.body.append(notice);setTimeout(()=>notice.remove(),5000);
   });
 }
 if(typeof map!=='undefined')init();
})();
</script>"""
    s=s.replace("</body>",geolocation+"</body>",1)
    data_dir=dest/"data"
    data_dir.mkdir(exist_ok=True)
    from scripts.electric_grid_all_zoom import build_grid, patch_grid, patch_habitats
    build_grid(dest/"obstacles",data_dir/"electric-grid.geojson")
    s=patch_habitats(patch_grid(s))
    from scripts.extract_existing_wind import extract_turbines
    from scripts.partition_audited_wind import partition_audited_turbines
    existing_catalog=extract_turbines(dest/"obstacles",data_dir/"wind-existing.geojson")
    partition_audited_turbines(existing_catalog,Path("data/wind-osm-audit.json"),data_dir/"wind-existing.geojson",data_dir/"wind-removed-or-unbuilt.geojson")
    shutil.copy2("data/wind-projects.geojson",data_dir/"wind-projects.geojson")
    # The top-left weather chip shows the wind at turbine height (120 m).
    chip_start = "  var ws = c.wind_speed_10m, wd = c.wind_direction_10m, hsfx = '';\n"
    chip_end = "  var nm = wxShortName(wxNameHere()); // short form in the chip"
    assert s.count(chip_start) == 1 and s.count(chip_end) == 1
    chip_wind = chip_start + """  if (wxData.hourly){
    var whr = window.wxWindState && window.wxWindState.on && window.wxFcState ? window.wxFcState.hour : 0;
    var sk = wxData.hourly.wind_speed_120m, dk = wxData.hourly.wind_direction_120m;
    var widx = wxNowHourIdx() + whr;
    if (widx >= 0 && sk && dk && widx < sk.length && Number.isFinite(sk[widx])){ ws = sk[widx]; wd = dk[widx];
      hsfx = ' (120m)' + (whr > 0 ? ' +' + whr + (wxLang() === 'en' ? 'h' : 'ч') : ''); }
  }
"""
    s = s[:s.index(chip_start)] + chip_wind + s[s.index(chip_end):]
    # Share the weather chip's local 120 m forecast without duplicate requests.
    wx_hook = "function wxFetch(){"
    assert wx_hook in s
    s=s.replace(wx_hook, """window.veWeather120 = function(lng, lat){
      if (!wxData || !wxData.hourly || Date.now()-wxAt>900000 || !Number.isFinite(wxData.latitude) || !Number.isFinite(wxData.longitude)) return null;
      if (Math.abs(wxData.latitude-lat)>.055 || Math.abs(wxData.longitude-lng)>.055) return null;
      var i=wxNowHourIdx()+(window.wxFcState ? window.wxFcState.hour : 0);
      var d=wxData.hourly.wind_direction_120m, v=wxData.hourly.wind_speed_120m;
      return d && v && Number.isFinite(d[i]) && Number.isFinite(v[i]) ? {direction:d[i],speed:v[i]} : null;
    };
    window.veWeather120Revision = function(){return wxData ? [wxData.latitude,wxData.longitude,wxAt,wxData.current?.time].join("/") : "";};
    """+wx_hook,1)
    wind_hook="window.wxWindSample = function(lon, lat){"
    assert wind_hook in s
    s=s.replace(wind_hook,"window.wxWindSample = function(lon, lat, height){",1)
    s=s.replace("var set = (S.h === 120) ? S.data.u120 : S.data.u10", "var set = ((height || S.h) === 120) ? S.data.u120 : S.data.u10",1)
    s=s.replace("window.wxWindCfg = {", "window.veWind120At = function(lon,lat){return window.wxWindSample(lon,lat,120);};\nwindow.wxWindCfg = {",1)
    subprocess.run(["node","tests/solar-scene.cjs"],check=True)
    shutil.copy2("solar-scene.js",dest/"solar-scene.js")
    s=s.replace("</body>",'<script src="solar-scene.js?v=4" defer></script>\n</body>',1)
    # Authentic species-specific field recordings for the 3D solar scene.
    subprocess.run(["node","--check","scene-nature-audio.js"],check=True)
    subprocess.run(["node","tests/nature-audio-unit.cjs"],check=True)
    from scripts.stage_nature_audio import AUDIO_SCRIPT_VERSION, stage as stage_nature_audio
    stage_nature_audio(dest)
    shutil.copy2("scene-nature-audio.js",dest/"scene-nature-audio.js")
    s=s.replace("</body>",f'<script src="scene-nature-audio.js?v={AUDIO_SCRIPT_VERSION}" defer></script>\n</body>',1)
    subprocess.run(["node","tests/rotor-surface.cjs"],check=True)
    subprocess.run(["node","tests/wind-3d-scale.cjs"],check=True)
    subprocess.run(["node","--check","turbine-shadows.js"],check=True)
    subprocess.run(["node","tests/turbine-shadows.cjs"],check=True)
    shutil.copy2("turbine-shadows.js",dest/"turbine-shadows.js")
    s=s.replace("</body>",'<script src="turbine-shadows.js?v=6" defer></script>\n</body>',1)
    shutil.copy2("wind-projects.js",dest/"wind-projects.js")
    # Cumulative visibility (ZTV). Compute independently of the 3D camera.
    for file in ("viewshed-core.js","viewshed-chm.js","viewshed-worker.js","viewshed.js"):
        subprocess.run(["node","--check",file],check=True)
        shutil.copy2(file,dest/file)
    subprocess.run(["node","tests/viewshed.cjs"],check=True)
    subprocess.run(["node","tests/viewshed-chm.cjs"],check=True)
    s=s.replace("</body>",'<script src="viewshed-core.js?v=6" defer></script>\n<script src="viewshed.js?v=8" defer></script>\n</body>',1)
    s=s.replace("</body>",'<script src="wind-projects.js?v=31" defer></script>\n</body>',1)
    for name in ("flh-pgn.pmtiles","flh-constrained.pmtiles"):
        shutil.copy2(Path("data")/name,data_dir/name)
    from scripts.stage_flh_outside import stage_flh_outside
    stage_flh_outside(Path("data"), data_dir)
    shutil.copy2("flh-overlays.js",dest/"flh-overlays.js")
    shutil.copy2("flh-cell-values.mjs",dest/"flh-cell-values.mjs")
    (dest/"vendor").mkdir(exist_ok=True)
    shutil.copy2("vendor/flh-vector-tile.mjs",dest/"vendor/flh-vector-tile.mjs")
    s=s.replace("</body>",'<script src="flh-overlays.js?v=5" defer></script>\n</body>',1)
    # ESO: keep the two public map legends and data independent of native grid layers.
    eso_dir = data_dir/"eso"
    eso_dir.mkdir(exist_ok=True)
    for name in ("capacity_points.geojson.gz", "capacity_lines.geojson.gz",
                 "joining_points.geojson.gz", "joining_lines.geojson.gz", "metadata.json"):
        shutil.copy2(Path("data")/"eso"/name, eso_dir/name)
    shutil.copy2("eso-grid-layers.js",dest/"eso-grid-layers.js")
    shutil.copy2("eso-grid-layers.css",dest/"eso-grid-layers.css")
    assert "</head>" in s and "</body>" in s
    s=s.replace("</head>",'<link rel="stylesheet" href="eso-grid-layers.css?v=4">\n</head>',1)
    s=s.replace("</body>",'<script src="eso-grid-layers.js?v=4" defer></script>\n</body>',1)
    # Meta/WRI CHMv2 is streamed from CORS-enabled COGs; no nationwide raster archive is needed.
    subprocess.run(["node","--check","canopy-height.js"],check=True)
    subprocess.run(["node","tests/canopy-height.cjs"],check=True)
    subprocess.run(["node","tests/canopy-landscape.cjs"],check=True)
    subprocess.run(["node","tests/canopy-streaming.cjs"],check=True)
    from scripts.stage_dlt_fallback import stage as stage_dlt_fallback
    stage_dlt_fallback(dest)
    for name in ("canopy-landscape-core.js","canopy-landscape-worker.js","canopy-landscape-layer.js"):
        subprocess.run(["node","--check",name],check=True)
        shutil.copy2(name,dest/name)
    s=s.replace("</body>",'<script src="canopy-landscape-core.js?v=9" defer></script>\n<script src="canopy-landscape-layer.js?v=15" defer></script>\n</body>',1)
    shutil.copy2("canopy-height.js",dest/"canopy-height.js")
    s=s.replace("</body>",'<script src="canopy-height.js?v=25" defer></script>\n</body>',1)
    subprocess.run(["node","--check","canopy-loading.js"],check=True)
    shutil.copy2("canopy-loading.js",dest/"canopy-loading.js")
    s=s.replace("</body>",'<script src="canopy-loading.js?v=2" defer></script>\n</body>',1)
    # The CHM progress adapter uses the same manager as the other GIS layers.
    # Include it in the generated site before the integration browser gate.
    subprocess.run(["node","--check","gis-layer-loading.js"],check=True)
    for name in ("gis-layer-loading.js","gis-layer-loading.css"):
        shutil.copy2(name,dest/name)
    s=s.replace("</head>",'<link rel="stylesheet" href="gis-layer-loading.css?v=1">\n<script src="gis-layer-loading.js?v=2" defer></script>\n</head>',1)
    # Include the sky in the browser gate, not only after tests pass.
    subprocess.run(["node","tests/night-scene.cjs"],check=True)
    shutil.copy2("sky-3d.js",dest/"sky-3d.js")
    (dest/"assets").mkdir(exist_ok=True)
    shutil.copy2("assets/sky-sunny.webp",dest/"assets/sky-sunny.webp")
    s=s.replace("</body>",'<script src="sky-3d.js?v=14" defer></script>\n</body>',1)
    shutil.copy2("ve-language.js",dest/"ve-language.js")
    s=s.replace("</body>",'<script src="ve-language.js?v=1" defer></script>\n</body>',1)
    # Decode and validate the complete view synchronously before ST initializes.
    share_codec = Path("shared-view-codec.js").read_text(encoding="utf-8")
    assert "</head>" in s
    s = s.replace("</head>", "<script>\n" + share_codec + "\n</script>\n</head>", 1)
    legacy_decode = "  try{ var m = location.search.match(/[?&]v=([^&#]+)/);\n    if (m){ var s = m[1].replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '=';\n      var bin = atob(s), u8 = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);\n      shared = JSON.parse(new TextDecoder().decode(u8));\n      if (!shared || shared.v !== 1 || !shared.st || typeof shared.st !== 'object') shared = null; } }catch(e){ shared = null; }\n"
    assert s.count(legacy_decode) == 1, "Native share decoder changed"
    s = s.replace(legacy_decode, "  var veShareRead = window.VeShareCodec.read(location);\n  shared = veShareRead.record;\n  window.veShareLinkError = veShareRead.error || null;\n", 1)
    s = s.replace("for (var k in shared.st) if (k !== 'theme') data[k] = shared.st[k];", "for (var k of Object.keys(shared.st)) if (!['theme','__proto__','constructor','prototype'].includes(k)) data[k] = shared.st[k];", 1)
    camera_anchor = "if (hm){ ic = [+hm[2], +hm[1]]; iz = +hm[3]; }"
    assert s.count(camera_anchor) == 1
    s = s.replace(camera_anchor, camera_anchor + "\nvar veCamera = ST.shared && ST.shared.ve && ST.shared.ve.camera;\nif (window.VeShareCodec.validCamera(veCamera)){ ic = [veCamera[0], veCamera[1]]; iz = veCamera[2]; }", 1)
    # A saved phone zoom must not be clamped by the desktop's different
    # viewport fit rule. Keep normal Bulgaria bounds for ordinary visits.
    fit_anchor = "  if (!isFinite(z)) return;\n  map.setMinZoom(z);"
    assert s.count(fit_anchor) == 1
    s = s.replace(fit_anchor, "  if (!isFinite(z)) return;\n  if (window.VeShareCodec.validCamera(veCamera)){ map.setMinZoom(Math.min(z, veCamera[2])); map.setMaxBounds(null); return; }\n  map.setMinZoom(z);", 1)
    native_link = "    var c = map.getCenter();\n    return location.origin + location.pathname + '?v=' + b64u(JSON.stringify(o)) +\n      '#' + c.lat.toFixed(5) + '/' + c.lng.toFixed(5) + '/' + map.getZoom().toFixed(2); };\n"
    assert s.count(native_link) == 1, "Native share-link function changed"
    s = s.replace(native_link, "    if (!window.veShareSnapshot) throw new Error('View is still loading');\n    o.ve = window.veShareSnapshot();\n    o.st.mode = window.wxMode; o.st.pitch = map.getPitch(); o.st.bearing = map.getBearing();\n    return window.VeShareCodec.makeLink(location, o); };\n", 1)
    native_share_handler = "  if (sb) sb.onclick = function(e){ e.stopPropagation(); var u = window.wxShareLink();\n    if (navigator.share && window.matchMedia && matchMedia('(pointer: coarse)').matches){ navigator.share({title: document.title, url: u}).catch(function(){}); return; }\n    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(u).then(copied, function(){ window.prompt(T[LANG].shareAsk, u); });\n    else window.prompt(T[LANG].shareAsk, u); };\n"
    assert s.count(native_share_handler) == 1
    s = s.replace(native_share_handler, "  if (sb) sb.onclick = function(e){ e.stopPropagation(); if (window.veShareCurrent) window.veShareCurrent(); else window.alert(T[LANG].shareAsk); };\n", 1)
    subprocess.run(["node","--check","shared-view-codec.js"],check=True)
    subprocess.run(["node","tests/shared-view-codec.cjs"],check=True)
    subprocess.run(["node","--check","shared-view.js"],check=True)
    subprocess.run(["node","tests/shared-view.cjs"],check=True)
    shutil.copy2("shared-view.js",dest/"shared-view.js")
    s=s.replace("</body>",'<script src="shared-view.js?v=2" defer></script>\n</body>',1)
    p.write_text(s,encoding="utf-8")
    # Real WebGL browser regression test gates deployment of the new engine.
    import os
    chrome = shutil.which("google-chrome") or shutil.which("chromium")
    if os.environ.get("CI") and chrome:
        with tempfile.TemporaryDirectory() as test_deps:
            subprocess.run(["npm","install","--prefix",test_deps,"--no-save","--no-audit","--no-fund","playwright-core@1.62.1"],check=True)
            test_env = dict(os.environ, NODE_PATH=str(Path(test_deps)/"node_modules"), CHROME_PATH=chrome)
            test_env["THREE_PATH"] = str(dest/"vendor"/"three-0.160.1.min.js")
            test_env["GEOTIFF_PATH"] = str(dest/"vendor"/"geotiff-2.1.3.js")
            subprocess.run(["node","tests/canopy-streaming-webgl.cjs"],env=test_env,check=True)
            subprocess.run(["node","tests/language.cjs","."],env=test_env,check=True)
            subprocess.run(["node","tests/nature-audio.cjs"],env=test_env,check=True)
            subprocess.run(["node","tests/shared-view-browser.cjs"],env=test_env,check=True)
            subprocess.run(["node","tests/viewshed-browser.cjs"],env=test_env,check=True)
            subprocess.run(["node","tests/turbine-shadows-webgl.cjs"],env=test_env,check=True)
            subprocess.run(["node","tests/camera-viaeolica-live.cjs",str(dest)],env=test_env,check=True)
    elif os.environ.get("CI"):
        raise RuntimeError("Chrome required for the restored native-camera test")








