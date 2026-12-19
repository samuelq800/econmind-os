"""Offline review check; never stages, opens a socket or deploys. Run with the #203 source root."""
from hashlib import sha256
from pathlib import Path
import argparse
import json
import stat

ROOT = Path(__file__).resolve().parent
PIN = "af75d6030c2a85b051539e8b1b83e9b37283bebc743f3eebde08c2f06a58835d"
SITE = "https://econmind.group"
LENGTH = 15505680
CONF = ROOT / "wrangler.review.json"

def require(value, what):
    if not value:
        raise SystemExit("HOLD " + what)

def digest(path):
    return sha256(path.read_bytes()).hexdigest()

def source(path, expected):
    require(digest(path) == expected, path.name + " SHA-256 mismatch")
    return path.read_text(encoding="utf-8").splitlines(keepends=True)

def config(config):
    expected = {
        "name": "econmind-os-beta-christmas-203", "main": "worker.mjs",
        "compatibility_date": "2026-12-10", "compatibility_flags": ["fetch_redirect_error"],
        "workers_dev": False, "preview_urls": False, "observability": {"enabled": False},
        "routes": [{"pattern": SITE + p, "zone_name": "econmind.group"}
                   for p in ("/beta/christmas", "/beta/christmas/check")],
        "assets": {"directory": "./private-assets", "binding": "ASSETS", "run_worker_first": True,
                   "html_handling": "none", "not_found_handling": "none"},
        "vars": {"ECONMIND_BETA_CHRISTMAS_ASSET_TAG": "bd0c1d97e4c306384314288bb45b62b4",
                 "ECONMIND_BETA_ENABLED": "false", "ECONMIND_BETA_SITE_ORIGIN": SITE},
    }
    require(json.dumps(config, sort_keys=True) == json.dumps(expected, sort_keys=True),
            "not the reviewed disabled configuration")

def verify(root, episode=None, staged=False):
    node = root / "infra/beta"
    s = source(node / "server.mjs", "813baacffadeb2c51ade0e3adfb014a1274071ec4f438631b1cb9e3e5ae95b5b")
    c = source(node / "christmas.mjs", "a42c8d1ce2df945974f423aaca726808f09fb5ca65df4f4ff64545ef39997962")
    worker = (ROOT / "worker.mjs").read_text()
    for block in ("".join(s[7:17]), "".join(s[40:67]), "".join(c[6:12]).replace("export ", "")):
        require(worker.count(block) == 1, "source guard drift")
    require(f"const SIZE = {LENGTH};" in worker and PIN in worker, "wrong release pin")
    require(worker.count("env.ASSETS.fetch(") == 1 and
            worker.index("await isAuthorized(token, account)") < worker.index("env.ASSETS.fetch("),
            "asset read must follow live authorization")
    require('method: check ? "HEAD" : "GET"' in worker and "new FixedLengthStream(SIZE)" in worker and
            not any(k in worker for k in (".arrayBuffer(", ".tee(", "crypto.subtle.digest(", "caches.")),
            "unreviewed transfer or caching")
    config(json.loads(CONF.read_text()))
    print("PASS OS #203 pinned input bytes; matching guard, headers and release window; two exact review routes")
    folder = ROOT / "private-assets"
    if staged:
        require(not folder.is_symlink() and folder.is_dir(), "private asset directory required")
        files = list(folder.iterdir())
        require(len(files) == 1 and files[0].name == PIN + ".episode", "exactly one pinned member required")
        episode = files[0]
    else:
        require(not folder.exists() and not folder.is_symlink(), "unexpected asset directory in source review")
    if episode is not None:
        meta = episode.lstat()
        require(stat.S_ISREG(meta.st_mode) and meta.st_size == LENGTH <= 25 * 1024 * 1024 and
                digest(episode) == PIN, "asset type, size or digest mismatch")
        print("PASS private member SHA-256 and size 15505680/26214400")
    print("HOLD disabled review configuration only; no Git Builds, route ownership or live grants established")

if __name__ == "__main__":
    a = argparse.ArgumentParser(description=__doc__)
    a.add_argument("source", type=Path)
    g = a.add_mutually_exclusive_group()
    g.add_argument("--episode", type=Path, help="read original file without staging it")
    g.add_argument("--staged", action="store_true", help="require the existing one-file directory")
    args = a.parse_args()
    verify(args.source, args.episode, args.staged)
