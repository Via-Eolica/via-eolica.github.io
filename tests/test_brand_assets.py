"""Branding regression: exact source-derived icons, safe mask, and stable PWA id."""
import json
import tempfile
import unittest
from pathlib import Path
from PIL import Image, ImageChops
from brand_assets import install_branding, MASTER, LOGO_NAME, MARK_NAME, TAGLINE

class BrandingTest(unittest.TestCase):
    def test_assets_and_manifest(self):
        manifest={"id":"./","name":"Old","short_name":"Old","start_url":"./","scope":"./","display":"standalone","icons":[{"src":"icons/icon-192.png"}]}
        html='<!doctype html><html><head><link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icons/apple-touch-icon.png?v=2"><link rel="icon" href="old.svg"><meta name="apple-mobile-web-app-title" content="Дрон зони"></head><body><button id="menubtn">Menu</button><div id="panel" hidden><div class="phead"><button id="panelclose">Close</button></div></div></body></html>'
        with tempfile.TemporaryDirectory() as working:
            dest=Path(working)
            (dest/"manifest.webmanifest").write_text(json.dumps(manifest),encoding="utf-8")
            output=install_branding(dest,html)
            m=json.loads((dest/"manifest.webmanifest").read_text())
            self.assertEqual({k:m[k] for k in ("id","start_url","scope","display")},{k:manifest[k] for k in ("id","start_url","scope","display")})
            self.assertEqual(m["short_name"],"Via Eolica")
            self.assertEqual(len(m["icons"]),3)
            self.assertIn("GIS and Wind Energy",m["name"])
            self.assertIn(TAGLINE,output)
            self.assertEqual(output.count('id="veBrand"'),1)
            self.assertIn('rel="apple-touch-icon" sizes="180x180"',output)
            self.assertIn('manifest.webmanifest?v=via-eolica-brand-20261227',output)
            self.assertNotIn("old.svg",output)
            self.assertIn('id="menubtn"',output)
            self.assertIn('id="panelclose"',output)
            self.assertEqual((dest/"assets"/LOGO_NAME).read_bytes(),MASTER.read_bytes())
            with Image.open(MASTER) as source:
                image=source.convert("RGB")
                for size in (180,192,512):
                    path=dest/"icons"/f"via-eolica-brand-{size}.png"
                    with Image.open(path) as out:
                        self.assertEqual(out.size,(size,size))
                        self.assertIsNone(ImageChops.difference(out.convert("RGB"),image.resize((size,size),Image.Resampling.LANCZOS)).getbbox())
                with Image.open(dest/"icons"/"via-eolica-brand-maskable-512.png") as out:
                    self.assertEqual(out.size,(512,512)); self.assertEqual(out.getpixel((0,0)),(255,255,255))
                with Image.open(dest/"icons"/MARK_NAME) as mark:
                    self.assertEqual(mark.size,(256,256))
                for icon in m["icons"]:
                    with Image.open(dest/icon["src"]) as data:
                        self.assertEqual(f"{data.width}x{data.height}",icon["sizes"])
            for p in (dest/"favicon.ico",dest/"via-eolica.svg"):
                self.assertGreater(p.stat().st_size,100)
            print("PASS approved master, full app icons, maskable and browser icons, menu branding and unchanged PWA identity")

if __name__=="__main__":
    unittest.main()
