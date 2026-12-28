#!/usr/bin/env python3
"""Losslessly extract a PMTiles v3 sub-pyramid. Existing MVT payloads are copied verbatim."""
import argparse, gzip, hashlib, json, shutil, struct, tempfile
from pathlib import Path
from collections import Counter

HEADER_SIZE=127
def require(condition,message):
    if not condition: raise ValueError(message)
def sha(path):
    with open(path,"rb") as f:return hashlib.file_digest(f,"sha256").hexdigest()
def start(z):return (4**z-1)//3

def decode_dir(payload):
    data=gzip.decompress(payload)
    pos=0
    def varint():
        nonlocal pos
        num=shift=0
        while True:
            require(pos<len(data) and shift<70,"Corrupt directory varint")
            b=data[pos];pos+=1;num|=(b&127)<<shift
            if b<128:return num
            shift+=7
    n=varint();require(0<n<1000000,"Unsupported directory size")
    ids=[];prev=0
    for _ in range(n):
        prev+=varint();ids.append(prev)
    runs=[varint() for _ in range(n)];sizes=[varint() for _ in range(n)]
    offsets=[]
    for i in range(n):
        v=varint()
        require(v or i>0,"Invalid first directory offset")
        offsets.append(offsets[-1]+sizes[i-1] if v==0 else v-1)
    require(pos==len(data),"Trailing directory bytes")
    require(all(x>0 for x in sizes),"Invalid tile length")
    return list(zip(ids,runs,sizes,offsets))

def encode_dir(entries):
    data=bytearray()
    def varint(n):
        require(n>=0,"Negative varint")
        while n>=128:data.append((n&127)|128);n>>=7
        data.append(n)
    varint(len(entries));prev=0
    for tile,run,sz,off in entries:varint(tile-prev);prev=tile
    for _,run,_,_ in entries:varint(run)
    for _,_,sz,_ in entries:varint(sz)
    prev=None
    for _,_,sz,off in entries:
        varint(0 if prev is not None and off==prev else off+1);prev=off+sz
    return gzip.compress(bytes(data),compresslevel=9,mtime=0)

class Archive:
    def __init__(self,path):
        self.path=Path(path);self.f=self.path.open("rb")
        self.header=bytearray(self.f.read(HEADER_SIZE))
        require(len(self.header)==HEADER_SIZE and self.header[:8]==b"PMTiles\x03","Not PMTiles v3")
        self.h=struct.unpack_from("<11Q",self.header,8)
        require(self.header[96]==1 and self.header[97]==2 and self.header[98]==2 and self.header[99]==1,
                "Archive must be clustered gzip-compressed MVT PMTiles")
        for i in range(0,8,2):
            o,n=self.h[i:i+2];require(o>=HEADER_SIZE and o+n<=self.path.stat().st_size,"Section bounds")
        self.entries=list(self.walk(decode_dir(self.read(self.h[0],self.h[1]))))
        require(len(self.entries)==self.h[9] and sum(x[1] for x in self.entries)==self.h[8],"Directory count mismatch")
        require(all(a[0]+a[1]<=b[0] for a,b in zip(self.entries,self.entries[1:])),"Overlapping tile IDs")
        require(len({(r[2],r[3]) for r in self.entries})==self.h[10],"Tile content count mismatch")
    def read(self,offset,length):
        self.f.seek(offset);data=self.f.read(length);require(len(data)==length,"Truncated archive");return data
    def walk(self,entries,level=0):
        require(level<4,"Unexpected directory depth")
        for id,run,size,off in entries:
            if run:
                require(off+size<=self.h[7],"Tile outside data section")
                yield (id,run,size,off)
            else:
                require(off+size<=self.h[5],"Leaf outside leaf section")
                yield from self.walk(decode_dir(self.read(self.h[4]+off,size)),level+1)
    def tile(self,entry):return self.read(self.h[6]+entry[3],entry[2])
    def metadata(self):return json.loads(gzip.decompress(self.read(self.h[2],self.h[3])))
    def close(self):self.f.close()

def select(a,z):
    cutoff=start(z+1)
    return [(id,min(run,cutoff-id),size,off) for id,run,size,off in a.entries if id<cutoff]

def extract(source,out,z):
    a=Archive(source)
    require(a.header[100]<=z<a.header[101],"Invalid overview maximum zoom")
    selected=select(a,z);require(selected,"Empty overview")
    leaves=bytearray()
    try:
        with tempfile.TemporaryFile() as tiles:
            entries=[];offsets={}
            for e in selected:
                id,n,l,o=e;key=(o,l)
                if key not in offsets:
                    offsets[key]=tiles.tell();tiles.write(a.tile(e))
                entries.append((id,n,l,offsets[key]))
            tile_len=tiles.tell()
            root=encode_dir(entries)
            if len(root)>16384-HEADER_SIZE:
                pointers=[]
                for i in range(0,len(entries),2048):
                    group=entries[i:i+2048];leaf=encode_dir(group)
                    pointers.append((group[0][0],0,len(leaf),len(leaves)));leaves.extend(leaf)
                root=encode_dir(pointers)
            require(len(root)<=16384-HEADER_SIZE,"Root directory too long")
            meta=a.metadata()
            if "maxzoom" in meta:meta["maxzoom"]=z
            for layer in meta.get("vector_layers",[]):
                if "maxzoom" in layer:layer["maxzoom"]=min(int(layer["maxzoom"]),z)
            metadata=gzip.compress(json.dumps(meta,ensure_ascii=False,separators=(",",":")).encode(),mtime=0)
            h=a.header[:];root_off=HEADER_SIZE;meta_off=root_off+len(root);leaf_off=meta_off+len(metadata);tile_off=leaf_off+len(leaves)
            struct.pack_into("<11Q",h,8,root_off,len(root),meta_off,len(metadata),leaf_off,len(leaves),tile_off,tile_len,
                             sum(e[1] for e in entries),len(entries),len(offsets))
            h[101]=z;h[118]=min(h[118],z)
            tiles.seek(0)
            with open(out,"wb") as target:
                target.write(h);target.write(root);target.write(metadata);target.write(leaves);shutil.copyfileobj(tiles,target)
        b=Archive(out)
        try:
            require(b.header[100]==a.header[100] and b.header[101]==z,"Output zoom range mismatch")
            require(len(b.entries)==len(selected),"Overview directory mismatch")
            require(b.metadata().get("vector_layers",[])[0]["id"]==a.metadata().get("vector_layers",[])[0]["id"],"Source layer changed")
            for x,y in zip(selected,b.entries):
                require(x[:3]==y[:3],"Overview tile IDs or compressed length changed")
                require(a.tile(x)==b.tile(y),"Overview compressed MVT payload differs")
            size=Path(out).stat().st_size
            print(f"PASS: {len(selected):,} entries, {sum(x[1] for x in selected):,} addressed tiles; every compressed tile byte identical; {size:,} bytes",flush=True)
            return {"source_sha256":sha(source),"overview_sha256":sha(out),"source_bytes":Path(source).stat().st_size,
              "bytes":size,"minzoom":int(a.header[100]),"maxzoom":z,"tile_entries":len(selected),
              "addressed_tiles":sum(x[1] for x in selected),"byte_identical_tiles":True}
        finally:b.close()
    finally:a.close()

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("source");p.add_argument("output");p.add_argument("--maxzoom",type=int,required=True);p.add_argument("--report",required=True)
    args=p.parse_args()
    report=extract(args.source,args.output,args.maxzoom)
    Path(args.report).write_text(json.dumps(report,indent=2)+"\n")
