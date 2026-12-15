#!/usr/bin/env python3
"""Publish verified original-source cadastral geometry to an INDEPENDENT repo.

Never stores original ZIP files in Git. Guards against GitHub's 100 MiB blob
limit, 2 GiB push limit, excessive repo size and aggressive push frequency.
Publishes manifest.json (ready:true) only after all geographic files upload.
"""
import argparse
import hashlib
import json
import os
import re
import subprocess
import time
from pathlib import Path

MIB=1024**2
BATCH_LIMIT=48*MIB
FILE_LIMIT=90*MIB
TOTAL_LIMIT=8*1024**3
PUSH_INTERVAL_SECONDS=12
BRANCH="cadastre-original"

def call(*args, cwd=None, capture=False):
    result=subprocess.run(args,cwd=cwd,check=True,text=True,
                          stdout=subprocess.PIPE if capture else None,
                          stderr=subprocess.PIPE if capture else None)
    return result.stdout.strip() if capture else None

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--data",type=Path,required=True)
    parser.add_argument("--repository",required=True)
    parser.add_argument("--source-repository",default="Via-Eolica/via-eolica.github.io")
    args=parser.parse_args()
    target=args.repository.strip()
    if not re.fullmatch(r"[a-zA-Z0-9_.-]+/[a-zA-Z0-9_.-]+",target):
        raise SystemExit("Data repository must be owner/repo, not a URL")
    if target.lower()==args.source_repository.lower():
        raise SystemExit("REFUSED: repository for geographic data must be separate from Via Eolica website")
    if "GH_TOKEN" not in os.environ or not os.environ["GH_TOKEN"].strip():
        raise SystemExit("Missing dedicated data-repository GitHub token")
    # gh repo view also verifies that a real target repository exists.
    details=json.loads(call("gh","repo","view",target,"--json","nameWithOwner,isPrivate",capture=True))
    if details["nameWithOwner"].lower()!=target.lower():
        raise SystemExit("GitHub repository mismatch")
    if details["isPrivate"]:
        raise SystemExit("Public website cannot load browser GIS shards from private data repo")
    root=args.data.resolve()
    m=json.loads((root/"manifest.json").read_text(encoding="utf-8"))
    if m.get("schema")!="via-eolica-owner-cadastre-v1" or not m.get("ready"):
        raise SystemExit("REFUSED: incomplete/unverified original-source national cadastre")
    if m.get("archive_count")!=5103 or m.get("expected_archives")!=5103:
        raise SystemExit("REFUSED: requires all 5,103 independent original archives")
    parts=m.get("files",[])
    if m.get("shard_count")!=len(parts) or not parts:
        raise SystemExit("REFUSED: geographic index incomplete")
    if m.get("parcel_features")!=sum(x["count"] for x in parts):
        raise SystemExit("REFUSED: parcel counts do not match")
    total=0
    for part in parts:
        name=part["name"]
        if not re.fullmatch(r"k_\d{5}_\d{4}\.geojsonl\.gz",name):
            raise SystemExit("Invalid shard filename")
        f=root/name
        if not f.is_file() or f.stat().st_size!=part["bytes"]:
            raise SystemExit("Missing/truncated original geometry shard: "+name)
        if part["bytes"]>=FILE_LIMIT:
            raise SystemExit("GitHub 100 MiB blob limit guard on: "+name)
        with f.open("rb") as stream:
            sha=hashlib.file_digest(stream,"sha256").hexdigest()
        if sha!=part["sha256"]:raise SystemExit("Shard checksum failure: "+name)
        total+=part["bytes"]
    if total+(root/"manifest.json").stat().st_size>=TOTAL_LIMIT:
        raise SystemExit("Data exceeds GitHub repository safety threshold of 8 GiB")
    print("Validated separate geographic data target",target,
          len(parts),"shards",total,"bytes; NO original ZIPs",flush=True)
    call("git","init","-b",BRANCH,cwd=root)
    call("git","config","user.name","github-actions[bot]",cwd=root)
    call("git","config","user.email","41898282+github-actions[bot]@users.noreply.github.com",cwd=root)
    call("git","config","core.compression","0",cwd=root)
    call("git","remote","add","origin",f"https://github.com/{target}.git",cwd=root)
    call("gh","auth","setup-git")
    # Always make a clean, distinct branch. A rerun MUST NOT rewrite the
    # published ready manifest or accumulate the old full Git history.
    existing=subprocess.run(["git","ls-remote","--exit-code","--heads","origin",BRANCH],
                            cwd=root,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
    if existing.returncode==0:
        raise SystemExit("DATA ALREADY PUBLISHED. Aborting to avoid duplicate Git history.")
    if existing.returncode!=2:
        raise SystemExit("Could not verify whether data branch already exists: "+existing.stderr)
    batches=[];current=[];current_bytes=0
    for part in parts:
        if current and current_bytes+part["bytes"]>BATCH_LIMIT:
            batches.append(current);current=[];current_bytes=0
        current.append(part["name"]);current_bytes+=part["bytes"]
    if current:batches.append(current)
    # Refuse too many commits/pushes without a separate storage strategy.
    if len(batches)>500:
        raise SystemExit("Too many data batches; use releases/object storage instead")
    last_push=0
    for i,batch in enumerate(batches,1):
        for name in batch:call("git","add","--",name,cwd=root)
        call("git","commit","-m",f"Publish original cadastral polygons batch {i}/{len(batches)}",cwd=root)
        elapsed=time.monotonic()-last_push if last_push else PUSH_INTERVAL_SECONDS
        if elapsed<PUSH_INTERVAL_SECONDS:time.sleep(PUSH_INTERVAL_SECONDS-elapsed)
        call("git","push","-u","origin",BRANCH,cwd=root)
        last_push=time.monotonic()
        if i%10==0 or i==len(batches):
            print("Published batch",i,"/",len(batches),flush=True)
    # Publish ready=true manifest LAST.
    call("git","add","manifest.json",cwd=root)
    call("git","commit","-m","Activate checksum-verified complete original national cadastre",cwd=root)
    elapsed=time.monotonic()-last_push if last_push else PUSH_INTERVAL_SECONDS
    if elapsed<PUSH_INTERVAL_SECONDS:time.sleep(PUSH_INTERVAL_SECONDS-elapsed)
    call("git","push","origin",BRANCH,cwd=root)
    print("PUBLISHED: complete GitHub-only national original cadastral data",target,
          "branch",BRANCH,"total",total,"bytes",flush=True)

if __name__=="__main__":main()
