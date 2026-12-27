import gzip, hashlib, json, sys, tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from partition_physical_admin import partition, sha_file
from partition_physical_blocks import feature_bbox

def test():
    with tempfile.TemporaryDirectory() as d:
        src=Path(d)/"source";src.mkdir()
        registry={"year":2025,"archive_sha256":"test-registry","provinces":{"VAR":{"name":"Варна"},"DOB":{"name":"Добрич"}},
                  "municipalities":{"VAR06":{"province":"VAR","name":"Варна"},"DOB17":{"province":"DOB","name":"Добрич"}},
                  "lands":{"10135":{"province":"VAR","municipality":"VAR06","name":"Варна"},
                           "72624":{"province":"DOB","municipality":"DOB17","name":"Добрич"}}}
        def f(code,i,x):
            return {"type":"Feature","properties":{"PHBIDENT":f"{code}-{i}","EKATTE":"87374","USAGEBUL":"Гори","original_value":"a","value":None},
                    "geometry":{"type":"Polygon","coordinates":[[[x,43],[x+0.021,43],[x+0.021,43.2],[x,43]]]}}
        objects=[f("10135",1,27.8),f("72624",2,27.9),f("10135",3,27.95)]
        data=[(json.dumps(x,ensure_ascii=False,separators=(",",":"))+"\n").encode() for x in objects]
        entries=[]
        for i, group in enumerate([[0,1],[2]]):
            path=src/f"g0139_0215.geojsonl.gz" if i==0 else src/"g0140_0215.geojsonl.gz"
            with gzip.open(path,"wb") as s:
                for j in group:s.write(data[j])
            boxes=[feature_bbox(objects[j]["geometry"]) for j in group]
            bbox=[min(x[0] for x in boxes),min(x[1] for x in boxes),max(x[2] for x in boxes),max(x[3] for x in boxes)]
            entries.append({"name":path.name,"bytes":path.stat().st_size,"sha256":sha_file(path),"bbox":bbox,"count":len(group)})
        manifest={"schema":"via-eolica-original-geometry-partitioned-v1","source":"test","source_original_flatgeobuf_sha256":"test-sha","total_features":3,"simplified":False,"attribute":"USAGEBUL","crs":"EPSG:4326","files":entries}
        (src/"manifest.json").write_text(json.dumps(manifest))
        stats={"source_commit":"test-commit","source_original_flatgeobuf_sha256":"test-sha","source_features":3,"assignment":"PHBIDENT-prefix","duplicates":0,"invalid_identifier_count":0,"raw_ekatte_counts":{"87374":3},"raw_ekatte_mismatch_count":3,
               "lands":{"10135":{"n":2,"a":1000,"classes":[["Гори",2,1000]]},"72624":{"n":1,"a":500,"classes":[["Гори",1,500]]}}}
        kw=dict(expected_count=3,source_sha="test-sha",source_commit="test-commit",registry_sha="test-registry",max_raw=max(len(x) for x in data)+10)
        out=Path(d)/"out";m=partition(src,registry,stats,out,**kw)
        assert m["land_count"]==2 and m["total_features"]==3 and m["province_count"]==2 and m["municipality_count"]==2
        assert len(m["files"])==3 and not m["simplified"]
        output=[]
        for item in m["files"]:
            assert item["sha256"]==sha_file(out/item["name"])
            with gzip.open(out/item["name"],"rb") as s:
                output.extend(s.readlines())
        assert sorted(output)==sorted(data)
        assert any("/VAR/VAR06/10135/" in item["name"] for item in m["files"])
        catalog=json.loads((out/"catalog.json").read_text())
        assert catalog["lands"]["10135"]["count"]==2
        assert catalog["lands"]["10135"]["bbox"]==[27.8,43,27.971,43.2]
        registry["lands"].pop("72624")
        try:partition(src,registry,stats,Path(d)/"bad",**kw)
        except ValueError as ex:assert "Unrecognised EKATTE" in str(ex)
        else:raise AssertionError("Unrecognised EKATTE must fail")
        print("PASS lossless repartition, multiple parts, full bbox, raw EKATTE preservation, invalid EKATTE rejection")
if __name__=="__main__":test()
