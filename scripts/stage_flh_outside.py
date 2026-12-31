"""Reassemble verified FLH map tiles and the unmodified source ZIP for Pages."""
import hashlib
import json
from pathlib import Path


def stage_flh_outside(source_dir, destination_dir):
    source_dir = Path(source_dir)
    destination_dir = Path(destination_dir)
    manifest = json.loads((source_dir / "flh-outside-restrictions-manifest.json").read_text(encoding="utf-8"))
    destination_dir.mkdir(parents=True, exist_ok=True)
    for artifact in manifest["artifacts"]:
        target = destination_dir / artifact["name"]
        temp = target.with_name(target.name + ".tmp")
        digest = hashlib.sha256()
        size = 0
        try:
            with temp.open("wb") as out:
                for name in artifact["parts"]:
                    with (source_dir / artifact["directory"] / name).open("rb") as part:
                        for chunk in iter(lambda: part.read(1024 * 1024), b""):
                            out.write(chunk)
                            digest.update(chunk)
                            size += len(chunk)
            if size != artifact["size"] or digest.hexdigest() != artifact["sha256"]:
                raise ValueError(f"FLH artifact checksum or length mismatch: {target.name}")
            temp.replace(target)
            print(f"Verified FLH artifact: {target.name} ({size} bytes)")
        finally:
            temp.unlink(missing_ok=True)
