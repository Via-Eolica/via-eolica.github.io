"""Choose an audio/Info-only patch only when the exact deployed base is reusable.

Every other change, absent or expired artifact, manual dispatch or uncertain
comparison falls back to the existing complete build.
"""
import json
import os
import subprocess
from pathlib import Path

AUDIO = {
    "about.html", "scene-nature-audio.js",
    "scripts/stage_nature_audio.py", "scripts/mix_nature_park.py",
    "tests/nature-audio-unit.cjs", "tests/nature-audio.cjs",
    "assets/nature-audio-mixes/sources.json",
    "assets/nature-audio-mixes/alauda-arvensis-field.mp3",
    "assets/nature-audio-mixes/alauda-arvensis-field.ogg",
    "assets/nature-audio-mixes/gryllus-campestris-field.mp3",
    "assets/nature-audio-mixes/gryllus-campestris-field.ogg",
}
# One-time introduction of the patch workflow and its shared version constant.
# Never permit arbitrary later build/workflow edits through the audio-only path.
MIGRATION_BASE = "67fb38bffc0d3145b363fe0f02074640f7714966"
MIGRATION = {".github/workflows/pages.yml", "build_map_mosv.py",
             "scripts/select_pages_scope.py", "scripts/patch_pages_audio.py"}

# One-time private GPS UI migration from the verified deployed public package.
# Precisely four code/test files, never any telemetry or other data.
PRIVATE_BASE = "4b89ec3d24a4ad520ee1e85fd2c7438555ee1aab"
PRIVATE_BEFORE = PRIVATE_BASE
PRIVATE_FILES = {"wind-parcels.js", "tests/wind-parcels-maplibre.cjs",
    "scripts/select_pages_scope.py", "scripts/patch_pages_private_parcels.py"}

# One-time data-only publication, based on the verified previous successful public package.
# The failed full build changed only the new FLH artifacts and their staging code.
FLH_BASE = "725db5bcf36a188df9692670fc9e968bb9eaeed1"
FLH_FAILED = "764dc2b7a9f04f42d26daf7cb6dc648e31769ac1"
FLH_FILES = {
    "build_map_mosv.py", "scripts/stage_flh_outside.py",
    "data/flh-outside-restrictions.pmtiles", "data/flh-outside-restrictions-manifest.json",
    ".github/workflows/pages.yml", "scripts/select_pages_scope.py",
    "scripts/patch_pages_flh.py", "tests/flh-published-data.cjs",
} | {f"data/flh-outside-restrictions-parts/part-{i:03d}" for i in range(1, 11)} | {
    f"data/flh-outside-restrictions-source-parts/part-{i:03d}" for i in range(1, 8)
}

def eligible(paths, before):
    allowed = AUDIO | (MIGRATION if before == MIGRATION_BASE else set())
    return bool(paths) and bool(paths & AUDIO) and paths <= allowed

def gh(path):
    return json.loads(subprocess.check_output(["gh", "api", path], text=True))

def git(*args):
    return subprocess.check_output(["git", *args], text=True).strip()

def select(event, before, head, repo):
    if event != "push" or not before or before == "0"*40:
        return "full", "", "non-incremental event"
    try:
        if before == FLH_FAILED:
            try:
                git("cat-file", "-t", FLH_BASE)
            except subprocess.CalledProcessError:
                git("fetch", "--no-tags", "--depth=1", "origin", FLH_BASE)
            changed = set(git("diff", "--name-only", FLH_BASE, head).splitlines())
            if changed == FLH_FILES:
                runs = gh(f"repos/{repo}/actions/workflows/pages.yml/runs?branch=main&status=success&per_page=20")
                # Only patch the most recent successfully deployed Pages package, never an older map.
                latest = next((r for r in runs.get("workflow_runs", []) if r.get("head_branch") == "main" and r.get("conclusion") == "success"), None)
                if latest and latest.get("head_sha") == FLH_BASE:
                    rid = str(latest["id"])
                    artifacts = gh(f"repos/{repo}/actions/runs/{rid}/artifacts?name=github-pages&per_page=20")
                    if any(a.get("name") == "github-pages" and a.get("expired") is False
                           and a.get("workflow_run", {}).get("head_sha") == FLH_BASE
                           for a in artifacts.get("artifacts", [])):
                        return "flh-data", rid, f"exact deployed base for FLH-only patch {rid}"
            return "full", "", "FLH patch base or exact changed-file set unavailable"
        if before == PRIVATE_BEFORE:
            try:
                git("cat-file", "-t", PRIVATE_BASE)
            except subprocess.CalledProcessError:
                git("fetch", "--no-tags", "--depth=1", "origin", PRIVATE_BASE)
            changed = set(git("diff", "--name-only", PRIVATE_BASE, head).splitlines())
            if changed == PRIVATE_FILES:
                runs = gh(f"repos/{repo}/actions/workflows/pages.yml/runs?head_sha={PRIVATE_BASE}&status=success&per_page=20")
                for run in runs.get("workflow_runs", []):
                    if run.get("head_sha") != PRIVATE_BASE or run.get("head_branch") != "main" or run.get("conclusion") != "success":
                        continue
                    rid = str(run["id"])
                    artifacts = gh(f"repos/{repo}/actions/runs/{rid}/artifacts?name=github-pages&per_page=20")
                    if any(a.get("name") == "github-pages" and a.get("expired") is False
                           and a.get("workflow_run", {}).get("head_sha") == PRIVATE_BASE
                           for a in artifacts.get("artifacts", [])):
                        return "private-parcels", rid, f"exact deployed base for private GPS UI patch {rid}"
            return "full", "", "private patch base or exact changed-file set unavailable"
        try:
            git("cat-file", "-t", before)
        except subprocess.CalledProcessError:
            git("fetch", "--no-tags", "--depth=1", "origin", before)
        paths = set(git("diff", "--name-only", before, head).splitlines())
        if not eligible(paths, before):
            return "full", "", "changes outside the audio/Info allowlist"
        runs = gh(f"repos/{repo}/actions/workflows/pages.yml/runs?head_sha={before}&status=success&per_page=20")
        for run in runs.get("workflow_runs", []):
            if run.get("head_sha") != before or run.get("head_branch") != "main" or run.get("conclusion") != "success":
                continue
            rid = str(run["id"])
            artifacts = gh(f"repos/{repo}/actions/runs/{rid}/artifacts?name=github-pages&per_page=20")
            if any(a.get("name") == "github-pages" and a.get("expired") is False
                   and a.get("workflow_run", {}).get("head_sha") == before
                   for a in artifacts.get("artifacts", [])):
                return "audio", rid, f"exact previous Pages artifact from successful run {rid}"
        return "full", "", "previous successful Pages artifact unavailable or expired"
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as exc:
        return "full", "", f"could not safely identify a reusable base: {type(exc).__name__}"

if __name__ == "__main__":
    mode, rid, reason = select(os.environ["GITHUB_EVENT_NAME"], os.environ.get("BEFORE",""),
                               os.environ["GITHUB_SHA"], os.environ["GITHUB_REPOSITORY"])
    print("Publish scope:", mode, "-", reason, flush=True)
    with Path(os.environ["GITHUB_OUTPUT"]).open("a", encoding="utf-8") as f:
        f.write(f"mode={mode}\nbase_run={rid}\n")

