#!/usr/bin/env python3
"""One active receiver for connected Drive files; source URLs never enter Git.

RSA-OAEP + AES-GCM envelopes are public ciphertext. The private key exists only
in this process. Resume is based on the verified cumulative geometry manifest.
"""
from __future__ import annotations
import base64
import concurrent.futures
import csv
import gzip
import hashlib
import json
import os
import re
import shutil
import subprocess
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
import zlib
from pathlib import Path
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from build_owner_cadastre_shards import process_zip, merged

ROOT=Path.cwd()
CONFIG=json.loads((ROOT/'cadastre-session.json').read_text())
SESSION=CONFIG['session']
REPO=os.environ['GITHUB_REPOSITORY']
BRANCH=os.environ['GITHUB_REF_NAME']
TOKEN=os.environ['GH_TOKEN']
API=f'https://api.github.com/repos/{REPO}'
DATA=Path('/tmp/cadastre-connected-data')
LIMIT=80*1024*1024
ATTRIBUTION='Източник: АГКК, КАИС — Отворени данни. Преобразуване: Via Eolica.'

def run(args,**kw):
    return subprocess.run(list(map(str,args)),check=True,**kw)

def api(path,body=None,method=None,missing=False):
    request=urllib.request.Request(API+path, data=None if body is None else json.dumps(body).encode(),
      headers={'Authorization':'Bearer '+TOKEN,'Accept':'application/vnd.github+json',
               'X-GitHub-Api-Version':'2022-11-28','Content-Type':'application/json'},
      method=method)
    for attempt in range(5):
        try:
            with urllib.request.urlopen(request,timeout=60) as response:
                raw=response.read()
            return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as error:
            if missing and error.code==404:return None
            if error.code not in (429,500,502,503,504) or attempt==4:raise
            time.sleep(3*(attempt+1))

def read_public(path):
    item=api('/contents/'+path+'?ref='+urllib.parse.quote(BRANCH,safe=''),missing=True)
    if item is None:return None
    return json.loads(base64.b64decode(item['content']))

def write_status(path,obj):
    current=api('/contents/'+path+'?ref='+urllib.parse.quote(BRANCH,safe=''),missing=True)
    body={'message':'Update connected cadastral import status','branch':BRANCH,
          'content':base64.b64encode((json.dumps(obj,ensure_ascii=False)+'\n').encode()).decode()}
    if current:body['sha']=current['sha']
    api('/contents/'+path,body,'PUT')

def digest(path):
    with path.open('rb') as stream:return hashlib.file_digest(stream,'sha256').hexdigest()

def save_manifest(manifest):
    (DATA/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,separators=(',',':'))+'\n')

def publish(message):
    run(['git','-C',DATA,'add','--all'])
    changed=subprocess.check_output(['git','-C',DATA,'diff','--cached','--name-only']).decode().splitlines()
    if not changed:return
    run(['git','-C',DATA,'commit','-m',message],stdout=subprocess.DEVNULL)
    run(['git','-C',DATA,'push','origin','HEAD:'+CONFIG['data_branch']],stdout=subprocess.DEVNULL)

def tile_files(files,label):
    if not files:return []
    target=DATA/'tiles'/f'{label}.pmtiles'
    target.parent.mkdir(exist_ok=True)
    extent=None;count=0
    with tempfile.TemporaryDirectory(prefix='kais-tiles-') as temp:
        source=Path(temp)/'input.geojsonl'
        with source.open('wb') as out:
            for entry in files:
                extent=merged(extent,entry['bbox']);count+=entry['count']
                with gzip.open(DATA/entry['path'],'rb') as inp:shutil.copyfileobj(inp,out)
        command=['tippecanoe','-q','-P','-f','-Z','11','-z','14',
                 '--drop-densest-as-needed','--extend-zooms-if-still-dropping',
                 '-y','cadnum','-y','oldident','-y','ekatte','-y','AREA',
                 '-y','purptype','-y','usetype','-y','purpcode','-y','usecode',
                 '-l','cadastral_parcels','-o',target,source]
        run(command)
    if target.stat().st_size>=LIMIT:
        target.unlink()
        if len(files)<2:raise ValueError('One source shard exceeds PMTiles size limit')
        half=len(files)//2
        return tile_files(files[:half],label+'a')+tile_files(files[half:],label+'b')
    with target.open('rb') as stream:
        if stream.read(8)!=b'PMTiles\x03':raise ValueError('Invalid PMTiles v3 header')
    return [{'file':'tiles/'+target.name,'bbox':extent,'input_parcel_count':count,
             'bytes':target.stat().st_size,'sha256':digest(target),'batch':label}]

def validate_files(manifest):
    count=0
    for entry in manifest['files']:
        path=DATA/entry['path']
        if path.stat().st_size!=entry['bytes'] or digest(path)!=entry['sha256']:
            raise ValueError('Geometry integrity mismatch: '+entry['path'])
        actual=0
        with gzip.open(path,'rt',encoding='utf-8') as stream:
            for line in stream:
                obj=json.loads(line)
                if obj.get('geometry',{}).get('type') not in ('Polygon','MultiPolygon'):
                    raise ValueError('Non-polygon original geometry')
                actual+=1
        if actual!=entry['count']:raise ValueError('Geometry count mismatch')
        count+=actual
    if count!=manifest['parcel_features']:raise ValueError('National parcel count mismatch')

def fetch_source(item,directory):
    name=item['name']
    if not re.fullmatch(r'\d{5}\.zip',name):raise ValueError('Invalid archive name')
    url=urllib.parse.urlparse(item['url'])
    allowed=(url.hostname or '').endswith('.oaiusercontent.com') or (url.hostname or '').endswith('.blob.core.windows.net')
    if url.scheme!='https' or not allowed:raise ValueError('Unapproved source download host')
    path=directory/name
    # Never print the signed URL or the exception's request object.
    for attempt in range(3):
        try:
            with urllib.request.urlopen(item['url'],timeout=120) as source,path.open('wb') as out:
                shutil.copyfileobj(source,out)
            break
        except Exception:
            if attempt==2:raise RuntimeError('Source transfer failed for '+name) from None
            time.sleep(2)
    if path.stat().st_size!=item['bytes']:raise ValueError('Source size mismatch: '+name)
    with zipfile.ZipFile(path) as archive:
        if archive.testzip() is not None:raise ValueError('Broken source ZIP: '+name)
    return path

def main():
    expected={row['ekatte'] for row in csv.DictReader((ROOT/'data/cadastre/national_report.csv').open(encoding='utf-8-sig'))}
    assert len(expected)==CONFIG['source_count']==5103
    run(['git','config','user.name','Via Eolica cadastral importer'])
    run(['git','config','user.email','41898282+github-actions[bot]@users.noreply.github.com'])
    run(['git','config','gc.auto','0'])
    run(['git','fetch','--depth=1','origin',CONFIG['data_branch']],stdout=subprocess.DEVNULL)
    run(['git','worktree','add','--detach',DATA,'FETCH_HEAD'],stdout=subprocess.DEVNULL)
    manifest=json.loads((DATA/'manifest.json').read_text())
    seen={entry['ekatte'] for entry in manifest.get('archives',manifest['files'])}
    assert len(seen)==manifest['archive_count'] and seen<=expected
    validate_files(manifest)
    manifest.update({'type':'via-eolica-cadastre-v2','crs':'EPSG:4326',
        'catalog_count':5103,'ready':False,'attribution':ATTRIBUTION,
        'geometry':'full polygon coordinates, no simplification',
        'reuse_review':'https://github.com/'+REPO+'/blob/main/docs/cadastre-reuse.md'})
    manifest.setdefault('tiles',[])
    manifest.setdefault('archives',[{'ekatte':code,'status':'retained-verified-previous-import','source_sha256':None} for code in sorted(seen)])
    private=rsa.generate_private_key(public_exponent=65537,key_size=3072)
    public=private.public_key().public_bytes(serialization.Encoding.PEM,serialization.PublicFormat.SubjectPublicKeyInfo).decode()
    write_status('transfer-public.json',{'session':SESSION,'run_id':os.environ['GITHUB_RUN_ID'],
       'algorithm':'RSA-OAEP-SHA256+AES-256-GCM','public_key':public,'retained_archives':len(seen)})
    write_status('transfer-status.json',{'session':SESSION,'status':'receiving','archives':len(seen),'parcels':manifest['parcel_features']})
    if not manifest['tiles']:
        manifest['tiles']=tile_files(manifest['files'],'cadastre-batches-0001-0002')
        save_manifest(manifest);publish('Retain first 20 original archives and add visual PMTiles')
    completed=set(manifest.get('batches',[]));failed={}
    start=time.monotonic()
    while time.monotonic()-start<5*3600:
        tree=api('/git/trees/'+urllib.parse.quote(BRANCH,safe='')+'?recursive=1')['tree']
        queue={x['path']:x['sha'] for x in tree if re.fullmatch(r'transfer-queue/cadastre-batch-\d{4}\.json',x['path'])}
        pending=sorted(queue)
        handled=False
        for path in pending:
            label=Path(path).stem;tag='cadastre-orig-'+label
            if tag in completed:continue
            if failed.get(path)==queue[path]:continue
            try:
                envelope=read_public(path)
                aad=(SESSION+':'+label).encode()
                assert envelope['session']==SESSION and envelope['batch']==label
                key=private.decrypt(base64.b64decode(envelope['key']),padding.OAEP(mgf=padding.MGF1(hashes.SHA256()),algorithm=hashes.SHA256(),label=None))
                clear=AESGCM(key).decrypt(base64.b64decode(envelope['nonce']),base64.b64decode(envelope['ciphertext']),aad)
                if envelope.get('compression')=='zlib':clear=zlib.decompress(clear)
                payload=json.loads(clear)
                items=payload['items'];codes={item['name'][:-4] for item in items}
                assert 1<=len(items)<=30 and len(items)==len(codes)
                assert codes<=expected and not codes&seen, 'Duplicate or unexpected source archive'
                assert sum(item['bytes'] for item in items)<90*1024*1024
                entries=[];archive_entries=[];parcels=0
                with tempfile.TemporaryDirectory(prefix='kais-sources-') as tmp:
                    directory=Path(tmp)
                    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
                        downloaded=list(pool.map(lambda item:fetch_source(item,directory),items))
                    for source in sorted(downloaded):
                        source_hash=digest(source)
                        number=process_zip(source,DATA/'parts',entries)
                        archive_entries.append({'ekatte':source.stem,'source_bytes':source.stat().st_size,
                           'source_sha256':source_hash,'parcel_features':number,'batch':label,'status':'verified'})
                        parcels+=number;source.unlink()
                for entry in entries:
                    entry['path']='parts/'+entry['name'];entry['batch']=label
                tiles=tile_files(entries,label)
            except Exception as error:
                failed[path]=queue[path]
                run(["git","-C",DATA,"clean","-fd"],stdout=subprocess.DEVNULL)
                message=type(error).__name__+": "+str(error).split("\n")[0][:160]
                write_status("transfer-status.json",{"session":SESSION,"status":"retry-needed","batch":label,"error":message,"archives":len(seen),"retry_batches":[Path(p).stem for p in failed]})
                print("RETRY NEEDED",label,message,flush=True)
                continue
            failed.pop(path,None)
            manifest['files'].extend(entries);manifest['tiles'].extend(tiles)
            manifest['archives'].extend(archive_entries);seen.update(codes)
            manifest['archive_count']=len(seen)
            manifest['parcel_features']+=parcels
            manifest['shard_count']=len(manifest['files'])
            manifest['source_invalid_utf8_attributes']=sum(x.get('source_invalid_utf8_attributes',0) for x in manifest['files'])
            completed.add(tag);manifest['batches']=sorted(completed)
            total=sum(x['bytes'] for x in manifest['files'])+sum(x['bytes'] for x in manifest['tiles'])
            if total>=8*1024**3:raise ValueError('Derived dataset exceeds the reviewed 8 GiB guard')
            # Geometry and tiles are committed before readiness is ever set.
            save_manifest(manifest)
            publish(f'{label}: verify {len(codes)} original archives, {parcels} parcels; total {len(seen)}/5103')
            write_status('transfer-status.json',{'session':SESSION,'status':'receiving',
              'last_batch':label,'archives':len(seen),'parcels':manifest['parcel_features'],
              'shards':len(manifest['files']),'pmtiles':len(manifest['tiles']),'bytes':total,'retry_batches':[Path(p).stem for p in failed]})
            print(label,len(codes),'archives;',parcels,'parcels; total',len(seen),'/5103',flush=True)
            handled=True
        if seen==expected:
            validate_files(manifest)
            assert sum(x['input_parcel_count'] for x in manifest['tiles'])==manifest['parcel_features']
            assert len(manifest['archives'])==5103
            for entry in manifest['tiles']:
                assert digest(DATA/entry['file'])==entry['sha256']
            manifest['ready']=True
            save_manifest(manifest);publish('Validate complete 5103-archive cadastre: full geometries and PMTiles ready')
            write_status('transfer-status.json',{'session':SESSION,'status':'complete','archives':5103,
              'parcels':manifest['parcel_features'],'pmtiles':len(manifest['tiles']),'shards':len(manifest['files'])})
            print('COMPLETE: 5103 verified original archives',flush=True)
            return
        if not handled:time.sleep(10)
    raise TimeoutError('Receiver stopped after five hours; committed batches are retained')

if __name__=='__main__':main()
