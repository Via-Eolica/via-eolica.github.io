"""Build quiet, naturalistic stereo field ambience from verified species recordings.
Each soundscape is an illustrative mix, not one simultaneous field observation.
All original recordings are attributed in about.html; mixes are CC BY-SA 4.0.
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import hashlib
import json
import shutil
import subprocess
import tempfile
import urllib.request
import numpy as np

RATE = 32000
LENGTH = 72
BASE = "https://upload.wikimedia.org/wikipedia/commons/"
# original Wikimedia paths, verified SHA1, source start (seconds)
SOURCES = {
    "alauda-arvensis-field": (
        ("9/96/Eurasian_Skylark_%28Alauda_arvensis%29_%28W1CDR0001421_BD2%29.ogg", "647b9c16e9d569a1ea384fec972274d1f66f8d40", 1),
        ("0/0a/Alauda_arvensis_-_Eurasian_Skylark_XC482777.mp3", "b2ea15b67dfb7f5a52e6c98a817780ee122f1575", 1),
        ("d/d8/Alauda_arvensis_-_Eurasian_Skylark_XC484052.mp3", "31afa22b42ac09b840b617dc6e203fd118ded5c2", 1),
    ),
    "gryllus-campestris-field": (
        ("9/9c/Gryllus_campestris_-_sound.ogg", "a4e0bff18a9ae4521b55bacfcb86d6d2fdd61759", .5),
        ("3/3e/BioAcoustica_991_3_Gryllus_campestris_142r3.flac", "c27738205dc251b37581070d63ca834cda2af049", 12),
        ("3/3d/Gryllus_campestris_--_Feldgrille.webm", "051491ffb9d2f061498d87a55f5f24bad22ba889", .5),
    ),
}

def encoder():
    executable = shutil.which("ffmpeg")
    if executable:
        return executable
    import imageio_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()

def read_recording(spec, folder, ffmpeg, night):
    path, expected, start = spec
    url = BASE + path
    original = folder / path.split("/")[-1]
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "ViaEolicaGIS/1.1 (https://via-eolica.github.io/about.html; licensed audio staging)"})
        with urllib.request.urlopen(req, timeout=40) as response:
            data = response.read(35_000_001)
        if hashlib.sha1(data).hexdigest() != expected:
            raise ValueError("unexpected audio checksum")
        original.write_bytes(data)
        # Gentle low-cut reduces wind and traffic rumble, not species pitch.
        filt = "highpass=f=1400,lowpass=f=11000" if night else "highpass=f=400,lowpass=f=12000"
        command = [ffmpeg,"-nostdin","-v","error","-ss",str(start),"-i",str(original),"-t","90","-vn","-ac","1","-ar",str(RATE),"-af",filt,"-f","f32le","-"]
        pcm = np.frombuffer(subprocess.run(command,check=True,stdout=subprocess.PIPE,timeout=90).stdout,dtype="<f4").copy()
        if len(pcm)<RATE*8 or not np.isfinite(pcm).all() or np.sqrt(np.mean(pcm**2)) < .00005:
            raise ValueError("no usable call audio")
        print("Verified source:",url,flush=True)
        return (url,expected,pcm)
    except Exception as exc:
        print(f"Warning: unavailable recording {url}: {exc}",flush=True)
        return None

def soundscape(recordings, night, rate=RATE, seconds=LENGTH):
    """Use unsynchronized, distance-weighted loops and smooth periodic seams.
    No pitch shifting, artificial birdcalls or extra species are added.
    """
    if len(recordings)<2:
        raise ValueError("at least two verified, independent recordings are required")
    rng=np.random.default_rng(7639 if night else 3971)
    n=rate*seconds
    t=np.arange(n,dtype=np.float32)/n
    mix=np.zeros((n,2),dtype=np.float32)
    # Day: open field, a few clearly audible and more distant skylarks.
    # Night: many quiet cricket calls, spread out with no dominant close chirp.
    pans=[-.67,.52,-.13,.77,-.84,.22] if not night else [-.72,.59,-.25,.78,-.85,.29,-.47,.05,.91]
    weights=[.78,.65,.52,.34,.27,.25] if not night else [.49,.44,.39,.33,.31,.29,.26,.23,.21]
    for i,(pan,gain) in enumerate(zip(pans,weights)):
        raw=recordings[i%len(recordings)]
        fade=max(1,int(rate*.55))
        possible=[p for p in (12,18,24,36) if seconds%p==0 and p*rate+fade<=len(raw)]
        if not possible:
            possible=[p for p in (2,3,4,6,8) if seconds%p==0 and p*rate+fade<=len(raw)]
        if not possible: raise ValueError("recording too short for periodic overlap")
        period=rate*possible[i%len(possible)]
        start=int(rng.integers(0,len(raw)-period-fade+1))
        segment=raw[start:start+period+fade].astype(np.float32,copy=True)
        segment/=max(float(np.sqrt(np.mean(segment**2))),.0005)
        # Soft saturation only protects the mix against unexpected loud impulses.
        segment=np.clip(segment,-5,5)
        phase=(1-np.cos(np.linspace(0,np.pi,fade,dtype=np.float32)))*.5
        loop=segment[:period].copy();loop[:fade]=segment[period:period+fade]*(1-phase)+loop[:fade]*phase
        voice=np.tile(loop,n//period)
        voice=np.roll(voice,int(rng.integers(0,period)))
        # Subtle periodic level change suggests shifting listening distance.
        envelope=.73+.18*np.sin(2*np.pi*(1+i%3)*t+rng.uniform(0,2*np.pi))+.09*np.sin(2*np.pi*(3+i%4)*t+rng.uniform(0,2*np.pi))
        voice*=envelope.astype(np.float32)*gain
        mix[:,0]+=voice*np.sqrt((1-pan)/2)
        mix[:,1]+=voice*np.sqrt((1+pan)/2)
    # Quiet by design, especially at night, even on mobile where volume controls may be ignored.
    target_rms=.042 if not night else .020
    rms=float(np.sqrt(np.mean(mix**2)));peak=float(np.max(np.abs(mix)))
    if rms<=0 or peak<=0: raise ValueError("empty soundscape")
    mix*=min(target_rms/rms,.36/peak)
    return mix.astype("<f4",copy=False)

def encode(mix, target, name, ffmpeg, rate=RATE):
    for ext, codec, bitrate in (("mp3","libmp3lame","112k"),("ogg","libvorbis","96k")):
        temp=target/(name+".tmp."+ext);out=target/(name+"."+ext)
        subprocess.run([ffmpeg,"-nostdin","-v","error","-y","-f","f32le","-ar",str(rate),"-ac","2","-i","-","-c:a",codec,"-b:a",bitrate,str(temp)],input=mix.tobytes(),check=True,timeout=90)
        if temp.stat().st_size<1000: raise ValueError("empty encoded soundscape")
        temp.replace(out)

def stage(dest):
    target=Path(dest)/"assets"/"nature-audio"
    target.mkdir(parents=True,exist_ok=True)
    ffmpeg=encoder();manifest={}
    with tempfile.TemporaryDirectory() as work:
        folder=Path(work)
        for name,specs in SOURCES.items():
            night=name.startswith("gryllus")
            with ThreadPoolExecutor(max_workers=3) as pool:
                loaded=[x for x in pool.map(lambda spec:read_recording(spec,folder,ffmpeg,night),specs) if x is not None]
            mix=soundscape([x[2] for x in loaded],night)
            encode(mix,target,name,ffmpeg)
            manifest[name]={"seconds":LENGTH,"stereo":True,"license":"CC BY-SA 4.0","sources":[{"url":x[0],"sha1":x[1]} for x in loaded]}
            print(f"Staged {name}: {len(loaded)} independent source recordings, {LENGTH}s stereo field soundscape",flush=True)
    (target/"sources.json").write_text(json.dumps(manifest,indent=2),encoding="utf-8")
