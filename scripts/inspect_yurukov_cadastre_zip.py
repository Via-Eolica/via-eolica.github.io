#!/usr/bin/env python3
"""Read only ZIP central directory using anonymous HTTP Range; no 2.3 GB download."""
import collections
import io
import json
import re
import sys
import time
import urllib.request
import zipfile

URL = "https://drive.usercontent.google.com/download?id=1vOJ1zbplXvwhe_46uOAB6ddgvbftaqJe&export=download&confirm=t"
SIZE = 2279428934

class RangeFile(io.RawIOBase):
    def __init__(self):
        self.pos=0
        self.cache=b""
        self.base=-1
        self.bytes_downloaded=0
    def readable(self):return True
    def seekable(self):return True
    def tell(self):return self.pos
    def seek(self,offset,whence=0):
        self.pos=[offset,self.pos+offset,SIZE+offset][whence]
        if self.pos<0:raise OSError("negative seek")
        return self.pos
    def read(self,n=-1):
        if self.pos>=SIZE:return b""
        if n<0:n=SIZE-self.pos
        n=min(n,SIZE-self.pos)
        if not n:return b""
        out=bytearray()
        while len(out)<n:
            if not self.base<=self.pos<self.base+len(self.cache):
                self.base=(self.pos//(4*1024*1024))*(4*1024*1024)
                end=min(SIZE-1,self.base+4*1024*1024-1)
                req=urllib.request.Request(URL,headers={
                    "Range":f"bytes={self.base}-{end}",
                    "User-Agent":"Via-Eolica-GIS-metadata-check/1.0"})
                last_error=None
                for attempt in range(6):
                    try:
                        with urllib.request.urlopen(req,timeout=90) as response:
                            if response.status!=206:raise RuntimeError("HTTP Range unavailable")
                            data=response.read()
                        if len(data)!=end-self.base+1:
                            raise RuntimeError("Truncated HTTP Range response")
                        self.cache=data
                        self.bytes_downloaded+=len(data)
                        last_error=None
                        break
                    except Exception as error:
                        last_error=error
                        if attempt==5:break
                        print("Transient Range error:",error,"retry",attempt+1,flush=True)
                        time.sleep(min(2**attempt,20))
                if last_error is not None:raise last_error
                print("Range",self.base,end,"response",len(self.cache),flush=True)
            take=min(n-len(out),self.base+len(self.cache)-self.pos)
            if take<=0:raise RuntimeError("Empty HTTP Range response")
            off=self.pos-self.base
            out.extend(self.cache[off:off+take])
            self.pos+=take
        return bytes(out)

def main():
    source=RangeFile()
    with zipfile.ZipFile(source) as archive:
        entries=archive.infolist()
        print("ZIP ENTRIES",len(entries))
        print("SUM UNCOMPRESSED",sum(x.file_size for x in entries))
        print("SUM COMPRESSED",sum(x.compress_size for x in entries))
        byext=collections.Counter()
        for x in entries:
            byext[x.filename.split(".")[-1].lower() if "." in x.filename else "no-extension"]+=1
        print("EXTENSIONS",json.dumps(byext.most_common(30),ensure_ascii=False))
        print("FIRST PATHS",json.dumps([x.filename for x in entries[:45]],ensure_ascii=False))
        print("LAST PATHS",json.dumps([x.filename for x in entries[-15:]],ensure_ascii=False))
        for keyword in ["parcel","позем","имоти","buildings","сгради","ownership","собствен"]:
            matches=[x.filename for x in entries if keyword.casefold() in x.filename.casefold()]
            print("MATCH",keyword,len(matches),json.dumps(matches[:5],ensure_ascii=False))
        import statistics
        for kind in ["Имоти.geojson", "Сгради.geojson", "Самостоятелни обекти.geojson"]:
            small=sorted(
                (x for x in entries if x.filename.endswith(kind)
                 and 1000<x.file_size<500000 and x.compress_size<60000),
                key=lambda x:x.file_size,
            )
            if not small:
                print("NO SMALL SAMPLE",kind)
                continue
            sample=small[min(10,len(small)-1)]
            with archive.open(sample) as stream:
                doc=json.load(stream)
            objects=doc.get("features",[]) if isinstance(doc,dict) else []
            geom_types=collections.Counter(
                (x.get("geometry") or {}).get("type","null") for x in objects)
            attributes=collections.Counter()
            for item in objects:
                attributes.update((item.get("properties") or {}).keys())
            first=(objects[0].get("geometry") or {}).get("coordinates") if objects else None
            coord_samples=[]
            stack=[first]
            while stack and len(coord_samples)<5:
                part=stack.pop()
                if isinstance(part,(list,tuple)) and part and isinstance(part[0],(int,float)):
                    coord_samples.append([round(float(x),8) for x in part[:2]])
                elif isinstance(part,(list,tuple)):stack.extend(part)
            print("SAMPLE",json.dumps({
              "kind":kind,"filename":sample.filename,
              "uncompressed_bytes":sample.file_size,"compressed_bytes":sample.compress_size,
              "top_type":doc.get("type"),"features":len(objects),
              "geom_types":dict(geom_types),
              "properties":attributes.most_common(45),
              "coordinate_samples":coord_samples
            },ensure_ascii=False))
        print("RANGE BYTES DOWNLOADED",source.bytes_downloaded)

if __name__=="__main__":main()
