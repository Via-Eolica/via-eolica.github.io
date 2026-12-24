"""Exercise the published crawler configuration with no map/runtime changes."""
import sys
import tempfile
from pathlib import Path
from urllib.robotparser import RobotFileParser

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from scripts.apply_crawl_policy import META, set_robots_meta, stage_crawl_policy

root=Path(__file__).resolve().parents[1]
robots=RobotFileParser()
robots.parse((root/"robots.txt").read_text().splitlines())
for agent in ("GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Google-Extended", "SomeNewCrawler"):
    for path in ("/", "/data/example.geojson", "/wind-projects.js"):
        assert not robots.can_fetch(agent, "https://via-eolica.github.io"+path), (agent,path)
fixture='<!doctype html><html><head><title>Map</title><meta name="robots" content="index, follow"><meta name="description" content="Map"></head><body><script src="map.js"></script></body></html>'
with tempfile.TemporaryDirectory() as tmp:
    site=Path(tmp)
    (site/"index.html").write_text(fixture)
    (site/"about.html").write_text(fixture)
    (site/"data").mkdir()
    data=site/"data"/"layer.geojson"
    data.write_bytes(b'{"type":"FeatureCollection","features":[]}')
    stage_crawl_policy(site,root/"robots.txt")
    result=(site/"index.html").read_text()
    assert result.count(META)==1
    assert "index, follow" not in result
    assert '<title>Map</title>' in result
    assert '<meta name="description" content="Map">' in result
    assert '<script src="map.js"></script>' in result
    assert data.read_bytes()==b'{"type":"FeatureCollection","features":[]}'
    assert set_robots_meta(result)==result
    assert (site/"robots.txt").read_bytes()==(root/"robots.txt").read_bytes()
    (site/"data"/"wind-osm-audit.json").write_text("{}")
    try:
        stage_crawl_policy(site,root/"robots.txt")
    except ValueError as exc:
        assert "wind-osm-audit.json" in str(exc)
    else:
        raise AssertionError("Raw working wind audit input was not rejected")
print("PASS: named and wildcard robots opt-out; noindex policy; runtime data unchanged; work-file exposure guard")
