"""Install the verified, pre-rendered Via Eolica day/night audio mixes.

Builds use the committed mixed soundscapes rather than re-downloading source
recordings at each deployment. Provenance and checksums are in sources.json.
"""
from pathlib import Path
import hashlib
import json
import shutil

SOURCE = Path(__file__).resolve().parents[1] / "assets" / "nature-audio-mixes"
TRACKS = ("alauda-arvensis-field", "gryllus-campestris-field")
DURATIONS = {"alauda-arvensis-field": 60, "gryllus-campestris-field": 72}
AUDIO_SCRIPT_VERSION = "6"

def stage(dest):
    root = Path(dest) / "assets" / "nature-audio"
    target = root
    target.mkdir(parents=True, exist_ok=True)
    manifest_path = SOURCE / "sources.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    assert set(manifest) == set(TRACKS)
    for name in TRACKS:
        info = manifest[name]
        assert info["seconds"] == DURATIONS[name] and info["stereo"] is True
        for ext in ("mp3", "ogg"):
            filename = name + "." + ext
            source = SOURCE / filename
            data = source.read_bytes()
            expected = info["files"][ext]
            if len(data) != expected["bytes"] or hashlib.sha256(data).hexdigest() != expected["sha256"]:
                raise ValueError(f"Invalid soundscape checksum: {filename}")
            shutil.copyfile(source, target / filename)
        print(f"Verified and staged {name}: {info['seconds']}s stereo, MP3 and OGG", flush=True)
    shutil.copyfile(manifest_path, root / "sources.json")
