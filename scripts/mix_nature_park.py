"""Historical 72-second day/night ambience generator from local inputs.

The active 60-second filtered daytime preview supersedes its day output.
Do not overwrite the approved active audio files with this legacy generator.

Inputs: the two Andy_Gardner recordings supplied by the project owner and the
previously published 72-second CC BY-SA cricket soundscape (OGG).
No synthesized sounds, pitch shifting, or changes to playback/map logic.
"""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import numpy as np

RATE = 32000
LENGTH = 72
DAY = "alauda-arvensis-field"
NIGHT = "gryllus-campestris-field"
BIRD_FILTER = "highpass=f=650:p=2,highpass=f=650:p=2,lowpass=f=10500,afftdn=nr=9:nf=-48:tn=1:gs=5"
PARK_FILTER = "highpass=f=38:p=2,lowpass=f=7500"

def digest(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()

def decode(path, filters=None):
    cmd = ["ffmpeg", "-nostdin", "-v", "error", "-i", str(path), "-vn", "-ac", "2", "-ar", str(RATE)]
    if filters:
        cmd.extend(["-af", filters])
    cmd.extend(["-f", "f32le", "-"])
    data = np.frombuffer(subprocess.run(cmd, check=True, stdout=subprocess.PIPE).stdout, dtype="<f4").copy()
    pcm = data.reshape(-1, 2)
    if len(pcm) < RATE or not np.isfinite(pcm).all():
        raise ValueError(f"Invalid audio: {path}")
    return pcm

def rms(pcm):
    return float(np.sqrt(np.mean(pcm**2)))

def level(pcm, target):
    return pcm * (target / max(rms(pcm), 1e-8))

def circular(raw, seconds, start, fade=1.5):
    """Cosine overlap at the cycle seam; exact period in samples."""
    n = round(seconds * RATE)
    f = round(fade * RATE)
    i = round(start * RATE)
    clip = raw[i:i+n+f].copy()
    if len(clip) != n+f:
        raise ValueError("Source too short for the requested period")
    phase = (0.5 - 0.5 * np.cos(np.linspace(0, np.pi, f, dtype=np.float32)))[:, None]
    clip[:f] = clip[n:n+f] * (1 - phase) + clip[:f] * phase
    return clip[:n]

def chorus(bird):
    primary = circular(bird, LENGTH, 10)
    # Quieter offset calls from the same real recording suggest distant birds;
    # no artificial calls and no other recordings are introduced.
    mono = primary.mean(axis=1)
    result = primary.copy()
    for seconds, pan, gain in ((17.3, -.65, .25), (39.7, .60, .18)):
        voice = np.roll(mono, int(seconds*RATE)) * gain
        result[:, 0] += voice * np.sqrt((1-pan)/2)
        result[:, 1] += voice * np.sqrt((1+pan)/2)
    return result

def combine(nature, park, nature_target, park_target, overall):
    a = level(nature, nature_target)
    b = level(park, park_target)
    # A gentle soft knee protects against rare microphone/rain impulses without
    # reducing the level of the entire soundscape or obscuring the quieter park.
    a = level(.24 * np.tanh(a / .24), nature_target)
    b = level(.18 * np.tanh(b / .18), park_target)
    mixed = .36 * np.tanh((a + b) / .36)
    mixed *= min(overall / rms(mixed), .48 / float(np.max(np.abs(mixed))))
    return mixed.astype("<f4")

def encode(data, destination, track):
    encoded = {}
    for ext, codec, bitrate in (("mp3","libmp3lame","96k"), ("ogg","libvorbis","88k")):
        path = destination / (track + "." + ext)
        subprocess.run(["ffmpeg","-nostdin","-v","error","-y","-f","f32le","-ar",str(RATE),"-ac","2","-i","-","-c:a",codec,"-b:a",bitrate,str(path)],input=data.tobytes(),check=True)
        proof = decode(path)
        # Some formats include encoder padding. Validate the actual decodable length and peak.
        assert abs(len(proof)/RATE - LENGTH) < .12 and rms(proof) > .005 and np.max(np.abs(proof)) < .6
        encoded[ext] = {"sha256": digest(path), "bytes": path.stat().st_size}
    print(track, "RMS", round(20*np.log10(rms(data)), 2), "dBFS; peak", round(20*np.log10(np.max(np.abs(data))), 2), "dBFS")
    return encoded

def main():
    parser = argparse.ArgumentParser()
    for arg in ("skylark","park","crickets","previous_manifest","output"):
        parser.add_argument(arg, type=Path)
    p = parser.parse_args()
    p.output.mkdir(parents=True, exist_ok=True)
    bird_original = decode(p.skylark)
    bird = decode(p.skylark, BIRD_FILTER)
    park_raw = decode(p.park, PARK_FILTER)
    crickets = decode(p.crickets)
    assert len(crickets) == LENGTH * RATE, "Expected the existing 72s cricket track"
    # The park signal retains blade swoosh and audible harmonics; low-cut removes
    # sub-bass microphone rumble and loop overlap avoids hard jumps.
    park = np.tile(circular(park_raw, 36, 12, 2), (2,1))
    day = combine(chorus(bird), park, .037, .017, .042)
    night = combine(crickets, park, .018, .010, .020)
    park_source = {"title":"wind turbine blades","recordist":"Andy_Gardner","url":"https://freesound.org/people/Andy_Gardner/sounds/132724/","supplied_upload":"https://pixabay.com/sound-effects/film-special-effects-wind-turbine-blades-34566/","license":"CC0 (original Freesound recording)","input_sha256":digest(p.park)}
    bird_source = {"title":"skylark.wav","recordist":"Andy_Gardner","url":"https://freesound.org/people/Andy_Gardner/sounds/277149/","supplied_upload":"https://pixabay.com/sound-effects/nature-skylark-57122/","license":"CC0 (original Freesound recording)","input_sha256":digest(p.skylark)}
    original = json.loads(p.previous_manifest.read_text(encoding="utf-8"))
    manifest = {
        DAY: {"seconds": LENGTH, "stereo": True, "license": "CC BY-SA 4.0 (Via Eolica mix; original source recordings CC0)","sources":[bird_source,park_source],"processing":"low-cut and moderate FFT noise reduction, offset copies, stereo mix, cosine loop seams","files":encode(day,p.output,DAY)},
        NIGHT: {"seconds": LENGTH, "stereo": True, "license":"CC BY-SA 4.0", "sources":original[NIGHT]["sources"]+[park_source],"previous_cricket_mix_sha256":digest(p.crickets),"processing":"existing cricket mix retained, added quieter turbine background, cosine loop seams","files":encode(night,p.output,NIGHT)}
    }
    (p.output/"sources.json").write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print("Skylark raw and filtered RMS:", round(20*np.log10(rms(bird_original)),2), round(20*np.log10(rms(bird)),2), "dBFS")
    print("Verified output:",p.output)

if __name__ == "__main__":
    main()
