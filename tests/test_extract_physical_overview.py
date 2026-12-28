import gzip,json,struct,tempfile,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from extract_physical_overview import Archive,encode_dir,extract,start
with tempfile.TemporaryDirectory() as d:
 d=Path(d);src=d/"source.pmtiles";dst=d/"overview.pmtiles"
 tiles=[gzip.compress(b"tile one",mtime=0),gzip.compress(b"tile two",mtime=0),gzip.compress(b"tile three",mtime=0)]
 entries=[(start(5),1,len(tiles[0]),0),(start(11),2,len(tiles[1]),len(tiles[0])),(start(12),1,len(tiles[2]),len(tiles[0])+len(tiles[1]))]
 root=encode_dir(entries);meta=gzip.compress(json.dumps({"vector_layers":[{"id":"physical_blocks","minzoom":5,"maxzoom":12,"fields":{"PHBIDENT":"String","USAGEBUL":"String"}}]}).encode())
 h=bytearray(127);h[:8]=b"PMTiles\x03";off=127+len(root)+len(meta)
 struct.pack_into("<11Q",h,8,127,len(root),127+len(root),len(meta),off,0,off,sum(map(len,tiles)),4,3,3)
 h[96:102]=bytes([1,2,2,1,5,12]);h[118]=8
 src.write_bytes(h+root+meta+b"".join(tiles))
 r=extract(src,dst,11);a=Archive(dst)
 assert r["addressed_tiles"]==3 and len(a.entries)==2 and a.header[101]==11
 assert a.tile(a.entries[0])==tiles[0] and a.tile(a.entries[1])==tiles[1]
 assert a.metadata()["vector_layers"][0]["fields"]["PHBIDENT"]=="String"
 a.close()
 print("PASS subset preserves tile bytes, ID run lengths, layer attributes and zoom.")
