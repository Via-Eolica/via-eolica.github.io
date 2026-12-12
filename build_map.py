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
    p.write_text(s,encoding="utf-8")
