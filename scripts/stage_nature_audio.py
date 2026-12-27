"""Stage original verified CC BY-SA wildlife recordings for the deployed website.
Audio is not GIS data; download errors must not block deployment of the map.
"""
from pathlib import Path
import hashlib
import shutil
import subprocess
import urllib.request

TRACKS = (
    ("alauda-arvensis", "https://upload.wikimedia.org/wikipedia/commons/9/96/Eurasian_Skylark_%28Alauda_arvensis%29_%28W1CDR0001421_BD2%29.ogg", "647b9c16e9d569a1ea384fec972274d1f66f8d40"),
    ("gryllus-campestris", "https://upload.wikimedia.org/wikipedia/commons/9/9c/Gryllus_campestris_-_sound.ogg", "a4e0bff18a9ae4521b55bacfcb86d6d2fdd61759"),
)

def stage(dest):
    target = Path(dest) / "assets" / "nature-audio"
    target.mkdir(parents=True, exist_ok=True)
    ffmpeg = shutil.which("ffmpeg")
    for name, url, expected in TRACKS:
        ogg = target / (name + ".ogg")
        mp3 = target / (name + ".mp3")
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "ViaEolicaGIS/1.0 (https://via-eolica.github.io/about.html; licensed audio staging)"})
            with urllib.request.urlopen(request, timeout=15) as response:
                data = response.read(3_000_001)
            if not data.startswith(b"OggS") or hashlib.sha1(data).hexdigest() != expected:
                raise ValueError("unexpected audio checksum or format")
            ogg.write_bytes(data)
            if ffmpeg:
                temp_mp3 = target / (name + ".tmp.mp3")
                subprocess.run([ffmpeg, "-nostdin", "-v", "error", "-y", "-i", str(ogg), "-vn", "-ac", "1", "-ar", "44100", "-af", "loudnorm=I=-26:TP=-6:LRA=12", "-b:a", "80k", str(temp_mp3)], check=True, timeout=90)
                temp_mp3.replace(mp3)
            print("Verified wildlife audio:", name)
        except Exception as exc:
            (target / (name + ".tmp.mp3")).unlink(missing_ok=True)
            print(f"Warning: {name} staging failed ({exc}); the player has licensed Wikimedia source fallback.")
