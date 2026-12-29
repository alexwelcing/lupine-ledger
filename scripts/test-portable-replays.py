"""Exercise the downloadable ZIPs in clean folders. Never fetch upstream data in CI."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from urllib.parse import urlparse
from zipfile import ZipFile

DIST = Path(__file__).resolve().parents[1] / "dist"
CATALOG = json.loads((DIST / "data/evidence.v1.json").read_bytes())
PINS = {
    "FCC-ALLOY-01": ("21ac5a11a99910c423b13d59d790b105d35744c898f60fe1c6966efdcc35b8c1", 22, 688336),
    "public-replay-2026-12-28": ("a06bbf6cccfaa2f9fe005eab8982904c7545c2c700c84e10f1cd858086a11cd9", 9, 5743518),
}


def local(url):
    assert url.startswith("https://library.lupine.science/")
    return (DIST / urlparse(url).path.lstrip("/")).read_bytes()


def sha(data):
    return hashlib.sha256(data).hexdigest()


def check(kit, temp):
    starter = kit["starter"]
    name = kit["id"].lower()
    manifest = local(starter["manifest"])
    assert (sha(manifest), starter["fetchFiles"], starter["fetchBytes"]) == PINS[kit["id"]]
    assert sha(manifest) == starter["manifestSha256"]
    files = json.loads(manifest)["files"]
    included, = [f for f in files if f["included"]]
    assert len(files) == len({f["path"] for f in files}) == starter["fetchFiles"] + 1
    assert sum(f["bytes"] for f in files if not f["included"]) == starter["fetchBytes"]
    assert all(f["url"].startswith("https://raw.githubusercontent.com/alexwelcing/lupine-rhizo/") for f in files)
    assert {f["path"]: f["sha256"] for f in files}.items() >= {
        i["path"]: i["sha256"] for i in kit.get("inputs", [])
    }.items()
    data = local(starter["url"])
    assert (len(data), sha(data)) == (starter["bytes"], starter["sha256"])
    archive = temp / "starter.zip"
    archive.write_bytes(data)
    members = ["README.txt", "LICENSE.txt", "prepare.py", "manifest.json", "sources/" + included["path"]]
    with ZipFile(archive) as z:
        assert z.testzip() is None
        assert sorted(z.namelist()) == sorted(name + "/" + m for m in members)
        assert all(info.external_attr >> 16 == 0o100644 for info in z.infolist())
        z.extractall(temp)
    root = temp / name
    assert (root / "manifest.json").read_bytes() == manifest
    bundled = root / "sources" / included["path"]
    assert bundled.read_bytes() == local(kit["record"])
    assert sha(bundled.read_bytes()) == kit["recordSha256"] == included["sha256"]

    def refused(reason, *args):
        result = subprocess.run([sys.executable, "-I", "-B", "prepare.py", *args],
                                cwd=root, capture_output=True, timeout=10)
        assert result.returncode and reason in result.stderr.decode(), result.stderr
        assert not result.stdout, result.stdout

    refused("Missing")
    refused("Missing", "--run")
    refused("Missing", "--from-checkout", str(temp))
    if sys.platform != "win32":
        link = root / "sources/data"
        link.symlink_to(temp, target_is_directory=True)
        refused("linked path", "--run")
        link.unlink()
    bundled.unlink()
    refused("Missing bundled result", "--run")
    bundled.write_bytes(b"!" + local(kit["record"])[1:])
    refused("SHA-256 mismatch", "--from-checkout", str(temp))
    assert bundled.read_bytes().startswith(b"!")
    (root / "manifest.json").write_bytes(manifest + b" ")
    refused("Manifest SHA-256 mismatch", "--run")


if __name__ == "__main__":
    assert {r["id"] for r in CATALOG["replays"]} == set(PINS)
    for replay in CATALOG["replays"]:
        with TemporaryDirectory() as tmp:
            check(replay, Path(tmp))
