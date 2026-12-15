#!/usr/bin/env python3
"""One-time READ-ONLY import of owner's ORIGINAL KAIS ZIPs to GitHub.

Requires temporary Google service-account reader permission to the private
Drive folder and two temporary Actions secrets, never public Drive sharing.
The finished geographical data products are hosted on GitHub alone. Remove
the secrets and revoke sharing immediately after successful import.
"""
import csv
import hashlib
import json
import os
import re
import subprocess
import sys
import time
import zipfile
from pathlib import Path
from urllib.parse import quote

from google.oauth2 import service_account
from google.auth.transport.requests import AuthorizedSession

API="https://www.googleapis.com/drive/v3/files"
MAX_BATCH=48*1024*1024

def git(*args):
    subprocess.run(["git",*args],check=True)

def read_report(path):
    with open(path,encoding="utf-8-sig",newline="") as f:rows=list(csv.DictReader(f))
    codes={r["ekatte"] for r in rows}
    if len(codes)!=len(rows) or len(codes)!=5103:
        raise ValueError("Invalid source catalog: expected 5103 unique EKATTEs")
    return codes

def main():
    folder_id=os.environ["OWNER_DRIVE_FOLDER_ID"].strip()
    if not re.fullmatch(r"[a-zA-Z0-9_-]{10,}",folder_id):
        raise ValueError("Invalid Google Drive folder ID")
    auth_info=json.loads(os.environ["OWNER_DRIVE_SERVICE_ACCOUNT_JSON"])
    creds=service_account.Credentials.from_service_account_info(
        auth_info,scopes=["https://www.googleapis.com/auth/drive.readonly"])
    session=AuthorizedSession(creds)
    expected=read_report(os.environ.get("CADASTRE_REPORT","data/cadastre/national_report.csv"))
    root=Path(os.environ.get("ARCHIVES_DIR","/tmp/original-kais/archives"))
    root.mkdir(parents=True,exist_ok=True)
    found={}
    page=None
    while True:
        params={"q":f"'{folder_id}' in parents and trashed = false",
                "fields":"nextPageToken,files(id,name,size,mimeType)",
                "pageSize":"1000","supportsAllDrives":"true",
                "includeItemsFromAllDrives":"true"}
        if page:params["pageToken"]=page
        response=session.get(API,params=params,timeout=90)
        response.raise_for_status()
        data=response.json()
        for item in data.get("files",[]):
            name=item["name"]
            if not re.fullmatch(r"\d{5}\.zip",name):continue
            if name in found:raise ValueError("Duplicate Drive source file "+name)
            found[name]=item
        page=data.get("nextPageToken")
        if not page:break
    codes={name[:-4] for name in found}
    if codes!=expected:
        raise RuntimeError(f"Drive folder inventory differs from official report: "+
                           f"{len(expected-codes)} missing / {len(codes-expected)} extra")
    print("Validated inventory:",len(found),"original source ZIPs",flush=True)
    git("config","user.name","github-actions[bot]")
    git("config","user.email","41898282+github-actions[bot]@users.noreply.github.com")
    pending=[];size=0;downloaded=0
    def push_pending():
        nonlocal pending,size
        if not pending:return
        git("add","--",*[str(Path("archives")/x) for x in pending])
        git("commit","-m",f"Transfer {len(pending)} original cadastral ZIPs from owner private archive")
        git("push","origin","source-cadastre-original")
        print("Committed",len(pending),"ZIPs to GitHub staging",flush=True)
        pending=[];size=0
    for i,name in enumerate(sorted(found),1):
        info=found[name]
        dest=root/name
        expected_size=int(info["size"])
        if dest.exists() and dest.stat().st_size==expected_size:
            # Previously uploaded archives are already in this Git checkout.
            # Verify their ZIP content instead of downloading again.
            with zipfile.ZipFile(dest) as z:
                if z.testzip() is not None:raise ValueError("Existing ZIP corrupt: "+name)
            continue
        temp=dest.with_name(name+".part")
        last_error=None
        for attempt in range(5):
            try:
                url=API+"/"+quote(info["id"],safe="")
                with session.get(url,params={"alt":"media"},stream=True,timeout=150) as r:
                    r.raise_for_status()
                    sha=hashlib.sha256()
                    with temp.open("wb") as target:
                        for chunk in r.iter_content(chunk_size=1024*1024):
                            if chunk:sha.update(chunk);target.write(chunk)
                if temp.stat().st_size!=expected_size:
                    raise ValueError("Downloaded ZIP length mismatch: "+name)
                with zipfile.ZipFile(temp) as z:
                    if z.testzip() is not None:raise ValueError("Invalid ZIP: "+name)
                temp.rename(dest)
                last_error=None
                break
            except Exception as exc:
                last_error=exc
                temp.unlink(missing_ok=True)
                if attempt<4:time.sleep(min(2**attempt,12))
        if last_error:raise last_error
        downloaded+=1
        pending.append(name);size+=expected_size
        if size>=MAX_BATCH:push_pending()
        if i%100==0:print("Checked",i,"/",len(found),"source files",flush=True)
    push_pending()
    files={p.stem for p in root.glob("*.zip") if re.fullmatch(r"\d{5}",p.stem)}
    if files!=expected:raise RuntimeError("Not all original ZIPs are in Git staging")
    print("TRANSFER COMPLETE:",len(files),"original ZIP archives on GitHub;",
          downloaded,"newly downloaded, no public Drive sharing",flush=True)

if __name__=="__main__":main()
