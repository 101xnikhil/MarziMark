"""Build the distributable from an explicit list of runtime assets."""
import json
import os
from pathlib import Path
import tempfile
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]


def build():
    manifest = json.loads((ROOT / "manifest.json").read_text())
    project = json.loads((ROOT / "package.json").read_text())
    if manifest["version"] != project["version"]:
        raise ValueError("Extension and package versions must match")
    action = manifest["action"]
    assets = {"manifest.json", action["default_popup"], "popup.js", "popup.css"}
    assets.update({"practice/checkout.html", "practice/checkout.css", "practice/checkout.js"})
    assets.update(manifest["icons"].values())
    assets.update(action["default_icon"].values())
    for script in manifest["content_scripts"]:
        assets.update(script["js"])
        assets.update(script["css"])

    output = ROOT / "dist"
    output.mkdir(exist_ok=True)
    archive = output / f'MarziMark-{manifest["version"]}.zip'
    with tempfile.NamedTemporaryFile(dir=output, delete=False) as temp:
        staging = Path(temp.name)
    try:
        with ZipFile(staging, "w") as package:
            for name in sorted(assets):
                entry = ZipInfo(name)
                entry.external_attr = 0o100644 << 16
                package.writestr(entry, (ROOT / name).read_bytes(), ZIP_DEFLATED)
        os.replace(staging, archive)
    finally:
        staging.unlink(missing_ok=True)
    print(archive)


if __name__ == "__main__":
    build()
