#!/usr/bin/env python3
"""Normalize the official 2025 NSI EKATTE archive into an administrative hierarchy."""
import argparse, hashlib, json, re, zipfile
from pathlib import Path
def obj_keys(obj):return {str(k).strip().lower():v for k,v in obj.items()}
def text(x):return str(x).strip() if x is not None else ""
def read_table(z,target):
    files=[n for n in z.namelist() if Path(n).stem.lower()==target.lower() and n.lower().endswith(".json")]
    if len(files)!=1:raise ValueError(f"{target}: found {files}; archive entries: {z.namelist()}")
    raw=z.read(files[0])
    try: data=json.loads(raw.decode("utf-8-sig"))
    except UnicodeDecodeError:data=json.loads(raw.decode("cp1251"))
    if isinstance(data,dict):
        arrays=[v for v in data.values() if isinstance(v,list)]
        if len(arrays)!=1:raise ValueError(f"Unknown wrapper for {target}: {list(data)}")
        data=arrays[0]
    if not isinstance(data,list) or not data or not isinstance(data[0],dict):raise ValueError("Invalid table "+target)
    print(target,len(data),list(data[0]),flush=True)
    rows=[obj_keys(r) for r in data]
    return [r for r in rows if not ("дата и час на изготвяне на справката" in r and "данните са актуални към" in r)]
def get(r,*keys):
    for k in keys:
        if k in r and text(r[k]):return text(r[k])
    return ""
def build(path,source_url):
    with zipfile.ZipFile(path) as z:
        atte=read_table(z,"ek_atte");obl=read_table(z,"ek_obl");obst=read_table(z,"ek_obst")
    provinces={};municipalities={};lands={}
    for r in obl:
        code=get(r,"oblast","obl","code");name=get(r,"name","name_bg","oblast_name")
        if not re.fullmatch(r"[A-Z]{3}",code) or not name:raise ValueError(f"Invalid NSI oblast record keys {list(r)}")
        provinces[code]={"name":name,"en":get(r,"name_en","name_lat","transliteration")}
    for r in obst:
        code=get(r,"obstina","obst","obshtina","municipality","code");name=get(r,"name","name_bg","obstina_name")
        if not re.fullmatch(r"[A-Z]{3}\d{2}",code) or code[:3] not in provinces or not name:raise ValueError(f"Invalid NSI municipality record keys {list(r)}")
        municipalities[code]={"name":name,"en":get(r,"name_en","name_lat","transliteration"),"province":code[:3]}
    for r in atte:
        code=get(r,"ekatte").zfill(5);province=get(r,"oblast","obl");municipality=get(r,"obstina","obshtina","obst","municipality")
        name=get(r,"name","name_bg");kind=get(r,"t_v_m","tv_m","type","kind","tvm")
        if not re.fullmatch(r"\d{5}",code) or not name or code in lands or province not in provinces or municipality not in municipalities or municipalities[municipality]["province"]!=province:raise ValueError(f"Invalid NSI settlement {code}: {list(r)} / {province} / {municipality}")
        lands[code]={"name":(kind+" "+name).strip(),"en":get(r,"name_en","name_lat","transliteration"),"province":province,"municipality":municipality}
    if len(provinces)!=28 or len(municipalities)!=265 or len(lands)<5000:raise ValueError("Incomplete NSI 2025 registry")
    print("PASS NSI registry:",len(provinces),len(municipalities),len(lands),flush=True)
    return {"schema":"via-eolica-nsi-ekatte-v1","year":2025,"source":source_url,"archive_sha256":hashlib.sha256(path.read_bytes()).hexdigest(),"provinces":provinces,"municipalities":municipalities,"lands":lands}
if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--archive",type=Path,required=True);p.add_argument("--url",required=True);p.add_argument("--output",type=Path,required=True)
    a=p.parse_args();a.output.parent.mkdir(parents=True,exist_ok=True);a.output.write_text(json.dumps(build(a.archive,a.url),ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
