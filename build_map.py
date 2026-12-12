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
    p.write_text(s,encoding="utf-8")
