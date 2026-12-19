"""Offline, explicit, private build. No install, network or database. No output in Pages."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tarfile
import tempfile

BASE = "12847a94468b446c0e74c93c008f848ecee9866e"
TREE = "DLU8lc0zNIPkM7rH5/e1Ks1Z8tWCGRq6g8mPowdDJpw1CFBJMU7UoJjC6PefXW7z//SSl0b2+GCw14LB+uDhng=="
EXPECTED = "af75d6030c2a85b051539e8b1b83e9b37283bebc743f3eebde08c2f06a58835d"
HERE = Path(__file__).resolve().parent


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def copy_checked_inputs(work, original):
    manifest = json.loads((HERE / "inputs.json").read_bytes())
    require(manifest["upstream"] == BASE, "Incorrect upstream version")
    for name, (size, oid) in manifest["blobs"].items():
        file = Path(name)
        require(not file.is_absolute() and ".." not in file.parts, "Unexpected path")
        data = (original / file).read_bytes()
        digest = hashlib.sha1(f"blob {len(data)}\0".encode() + data).hexdigest()
        require(size == len(data) and oid == digest, f"Source mismatch in {name}")
        dest = work / "src" / file
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)


def unpack_three(work, archive):
    # Read only the pinned npm files. Do not install, run hooks or extract links.
    require(base64.b64encode(hashlib.sha512(archive.read_bytes()).digest()).decode() == TREE,
            "Expected three@0.160.0")
    with tarfile.open(archive) as tar:
        for member in tar.getmembers():
            if not member.name.startswith("package/") or not member.isfile():
                continue
            name = member.name[len("package/"):]
            if name not in ("package.json", "LICENSE", "build/three.module.js") and not (
                name.startswith("examples/jsm/") and name.endswith(".js")
            ):
                continue
            require(not Path(name).is_absolute() and ".." not in Path(name).parts, "Unexpected path")
            dest = work / "vendor" / "three" / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(tar.extractfile(member).read())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--original", required=True, type=Path)
    parser.add_argument("--three", required=True, type=Path)
    parser.add_argument("--modules", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    output = args.output.resolve()
    require(args.output.is_absolute() and not output.exists() and not output.is_relative_to(HERE.parents[2]),
            "Choose a fresh absolute output file outside the OS tree")
    require("public" not in output.parts and "out" not in output.parts, "Private output only")
    os.umask(0o077)
    with tempfile.TemporaryDirectory(prefix="os-tv-") as tmp:
        work = Path(tmp)
        copy_checked_inputs(work, args.original)
        unpack_three(work, args.three)
        subprocess.run(["git", "apply", "--unidiff-zero", "--whitespace=error-all", str(HERE / "episode.patch")],
                       cwd=work / "src", check=True)
        subprocess.run(["node", str(HERE / "bundle.mjs"), str(args.modules.resolve())], cwd=work, check=True)
        data = (work / "release.episode").read_bytes()
        require(len(data) == 15505680 and hashlib.sha256(data).hexdigest() == EXPECTED, "Episode digest mismatch")
        with output.open("xb") as stream:
            stream.write(data)
        print(json.dumps(dict(upstream=BASE, bytes=len(data), sha256=EXPECTED)))


if __name__ == "__main__":
    main()
