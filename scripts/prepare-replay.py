"""Lupine Library replay starter. Verify the ZIP before using it. See README.txt."""
import argparse
import hashlib
import json
from http.client import HTTPException
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess
import sys
from urllib.error import HTTPError
from urllib.request import build_opener, HTTPRedirectHandler

ROOT = Path(__file__).resolve().parent
MANIFEST_HASH = "__MANIFEST_SHA256__"


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def checked_path(root, name):
    path = root / name
    # Reject linked outputs, including symlinks in intermediate directories.
    current = root
    for part in Path(name).parts:
        current /= part
        if current.is_symlink():
            raise ValueError(f"Refusing a linked path for {name}")
    if path.resolve() != path or not path.is_relative_to(root):
        raise ValueError(f"Unsafe path for {name}")
    return path


def read_verified(stream, item):
    data = stream.read(item["bytes"] + 1)
    if len(data) != item["bytes"] or hashlib.sha256(data).hexdigest() != item["sha256"]:
        raise ValueError(f"Size or SHA-256 mismatch for {item['path']}. Use a clean extraction and LF files.")
    return data


def prepare(manifest, args):
    source = args.checkout.resolve(strict=True) if args.checkout else None
    opener = build_opener(NoRedirect()) if args.fetch else None
    # Validate every existing file before contacting the source. An interrupted
    # preparation can resume without replacing local files or fetching duplicates.
    missing = []
    for item in manifest["files"]:
        name = item["path"]
        dest = checked_path(ROOT, "sources/" + name)
        if dest.exists():
            if not dest.is_file():
                raise ValueError(f"Expected a regular file for {name}")
            with dest.open("rb") as stream:
                read_verified(stream, item)
            continue
        if item["included"]:
            raise ValueError(f"Missing bundled result {name}. Extract a new copy of the ZIP.")
        missing.append((item, dest))
    for item, dest in missing:
        name = item["path"]
        if source:
            original = checked_path(source, name)
            if not original.is_file():
                raise ValueError(f"Missing {name} in the supplied checkout.")
            with original.open("rb") as stream:
                data = read_verified(stream, item)
        elif opener:
            print(f"Fetching {name}", flush=True)
            try:
                with opener.open(item["url"], timeout=30) as stream:
                    if stream.status != 200 or stream.url != item["url"]:
                        raise ValueError(f"Unexpected response for {name}")
                    data = read_verified(stream, item)
            except HTTPError as error:
                raise ValueError(f"HTTP {error.code} for {name}. Retry later or use --from-checkout.") from error
            except (OSError, HTTPException) as error:
                raise ValueError(f"Download failed for {name}. Retry later or use --from-checkout.") from error
        else:
            raise ValueError(f"Missing {name}. Prepare with --fetch or --from-checkout first.")
        dest.parent.mkdir(parents=True, exist_ok=True)
        # Exclusive creation. Never replace a modified local file on retry.
        with dest.open("xb") as output:
            output.write(data)
    print(f"{manifest['id']} verified {len(manifest['files'])} files by size and SHA-256.", flush=True)


def main():
    parser = argparse.ArgumentParser(description="Check the pinned files offline by default.")
    actions = parser.add_mutually_exclusive_group()
    actions.add_argument("--fetch", action="store_true", help="Download missing files from pinned public GitHub URLs")
    actions.add_argument("--from-checkout", dest="checkout", type=Path, help="Copy missing files from a pinned Rhizo tree")
    actions.add_argument("--run", action="store_true", help="Verify offline, then run the pinned verifier and tests")
    args = parser.parse_args()
    raw = checked_path(ROOT, "manifest.json").read_bytes()
    if hashlib.sha256(raw).hexdigest() != MANIFEST_HASH:
        raise ValueError("Manifest SHA-256 mismatch. Extract a new copy of the ZIP.")
    manifest = json.loads(raw)
    if sys.version_info[:2] < tuple(manifest["python"]):
        raise ValueError("Use Python " + ".".join(map(str, manifest["python"])) + " or newer.")
    prepare(manifest, args)
    if args.run:
        # Run only verified bytes, without neighboring files or Python bytecode
        # caches that may have been added since the initial preparation.
        with TemporaryDirectory() as folder:
            for item in manifest["files"]:
                name = item["path"]
                with checked_path(ROOT, "sources/" + name).open("rb") as stream:
                    data = read_verified(stream, item)
                target = Path(folder) / name
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(data)
            for script in manifest["scripts"]:
                subprocess.run([sys.executable, "-I", "-B", script], cwd=folder, check=True)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError) as exc:
        sys.exit(f"Replay stopped. {exc}")
