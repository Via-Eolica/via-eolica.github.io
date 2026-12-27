"""Package the approved Via Eolica logo for the existing site and PWA.
The master artwork is maintained once in assets; derivatives are only
resized/cropped for platform icon requirements. PWA identity is preserved.
"""
from pathlib import Path
import base64
import json
import re
import shutil
from PIL import Image, ImageOps

LOGO_NAME = "via-eolica-logo-20261227.webp"
MARK_NAME = "via-eolica-brand-mark-256.png"
TAGLINE = "GIS AND WIND ENERGY"
MASTER = Path(__file__).resolve().parent / "assets" / "via-eolica-logo.webp"

def install_branding(dest, html, master=MASTER):
    dest = Path(dest)
    icons = dest / "icons"
    assets = dest / "assets"
    icons.mkdir(parents=True, exist_ok=True)
    assets.mkdir(parents=True, exist_ok=True)
    with Image.open(master) as source:
        artwork = source.convert("RGB")
    if artwork.size != (1254, 1254):
        raise ValueError(f"Unexpected approved artwork dimensions: {artwork.size}")
    shutil.copy2(master, assets / LOGO_NAME)
    # Full approved logo including exact inscription, with the original margins.
    for size in (180,192,512):
        out = icons / f"via-eolica-brand-{size}.png"
        artwork.resize((size,size), Image.Resampling.LANCZOS).save(out, optimize=True)
        shutil.copy2(out, icons / f"via-eolica-{size}.png")
        shutil.copy2(out, icons / ("apple-touch-icon.png" if size==180 else f"icon-{size}.png"))
    # Android maskable canvas: retain the complete artwork in the central safe area.
    maskable = Image.new("RGB",(512,512),"white")
    inset = artwork.resize((380,380),Image.Resampling.LANCZOS)
    maskable.paste(inset,((512-380)//2,(512-380)//2))
    mask_file=icons/"via-eolica-brand-maskable-512.png"
    maskable.save(mask_file,optimize=True)
    shutil.copy2(mask_file,icons/"icon-maskable-512.png")
    # At tiny favicon sizes remove only the lettering area: the emblem is readable.
    emblem=artwork.crop((180,130,1145,1000))
    mark=Image.new("RGB",(256,256),"white")
    contained=ImageOps.contain(emblem,(238,238),Image.Resampling.LANCZOS)
    mark.paste(contained,((256-contained.width)//2,(256-contained.height)//2))
    mark.save(icons/MARK_NAME,optimize=True)
    for size in (32,64):
        mark.resize((size,size),Image.Resampling.LANCZOS).save(icons/f"via-eolica-brand-favicon-{size}.png",optimize=True)
    mark.save(dest/"favicon.ico",format="ICO",sizes=[(16,16),(32,32),(48,48)])
    # Keep the older favicon URL working for cached documents as well.
    payload=base64.b64encode((icons/"via-eolica-brand-favicon-64.png").read_bytes()).decode("ascii")
    (dest/"via-eolica.svg").write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><image href="data:image/png;base64,{payload}" width="64" height="64"/></svg>',encoding="utf-8")

    manifest_path=dest/"manifest.webmanifest"
    manifest=json.loads(manifest_path.read_text(encoding="utf-8"))
    identity={k:manifest.get(k) for k in ("id","start_url","scope","display")}
    manifest.update(name="Via Eolica – GIS and Wind Energy",short_name="Via Eolica",
                    description="Интерактивна GIS карта на вятърната енергия и природозащитните ограничения в България.",
                    theme_color="#eaf5f2",background_color="#eaf5f2")
    manifest["icons"]=[
        {"src":f"icons/via-eolica-brand-{size}.png","sizes":f"{size}x{size}","type":"image/png","purpose":"any"}
        for size in (192,512)
    ]+[{"src":"icons/via-eolica-brand-maskable-512.png","sizes":"512x512","type":"image/png","purpose":"maskable"}]
    assert identity=={k:manifest.get(k) for k in identity}
    manifest_path.write_text(json.dumps(manifest,ensure_ascii=False,indent=2),encoding="utf-8")

    # Remove earlier app/browser icon declarations, not other attribution or links.
    html=re.sub(r'<link\b[^>]*\brel=["\'][^"\']*\bicon\b[^"\']*["\'][^>]*>',"",html,flags=re.I)
    html=re.sub(r'(<link\b[^>]*\brel=["\']manifest["\'][^>]*\bhref=["\'])[^"\']+(["\'])',r'\g<1>manifest.webmanifest?v=via-eolica-brand-20261227\g<2>',html,count=1,flags=re.I)
    html=html.replace('name="apple-mobile-web-app-title" content="Дрон зони"','name="apple-mobile-web-app-title" content="Via Eolica"')
    links=f"""<link rel="icon" type="image/png" sizes="32x32" href="icons/via-eolica-brand-favicon-32.png">
<link rel="icon" type="image/png" sizes="64x64" href="icons/via-eolica-brand-favicon-64.png">
<link rel="apple-touch-icon" sizes="180x180" href="icons/via-eolica-brand-180.png">
<meta property="og:image" content="https://via-eolica.github.io/assets/{LOGO_NAME}">
<meta property="og:image:alt" content="VIA EOLICA — {TAGLINE}">
<meta name="twitter:image" content="https://via-eolica.github.io/assets/{LOGO_NAME}">
<meta name="twitter:image:alt" content="VIA EOLICA — {TAGLINE}">
<style>
#panel>.phead{{align-items:center;gap:6px;min-height:44px}}
#veBrand{{display:flex;align-items:center;gap:7px;min-width:0;margin-right:auto;flex:1;color:var(--fg,#142b3c);line-height:1.15}}
#veBrand img{{width:43px;height:43px;object-fit:contain;flex:0 0 43px;border-radius:6px;background:#fff}}
#veBrand span{{display:flex;flex-direction:column;min-width:0}}
#veBrand strong{{font-size:13px;font-weight:800;letter-spacing:.045em;white-space:nowrap}}
#veBrand small{{font-size:8px;font-weight:650;letter-spacing:.025em;white-space:nowrap;color:var(--accent,#138b83)}}
@media(max-width:360px){{#veBrand img{{width:36px;height:36px;flex-basis:36px}}#veBrand{{gap:5px}}#veBrand strong{{font-size:12px}}#veBrand small{{font-size:7px}}}}
</style>
"""
    anchor='<div class="phead">'
    if html.count(anchor)!=1 or "</head>" not in html:
        raise ValueError("Brand header anchor missing or ambiguous")
    badge=f'<div id="veBrand" aria-label="VIA EOLICA — {TAGLINE}"><img width="43" height="43" alt="" src="icons/{MARK_NAME}"><span><strong>VIA EOLICA</strong><small>{TAGLINE}</small></span></div>'
    html=html.replace(anchor,anchor+badge,1).replace("</head>",links+"</head>",1)
    if 'manifest.webmanifest?v=via-eolica-brand-20261227' not in html:
        raise ValueError("PWA manifest link not updated")
    return html
