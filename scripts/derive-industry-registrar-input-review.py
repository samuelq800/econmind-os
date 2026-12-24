"""Offline exact input preparation for existing Industry registrar; no SQL or runtime authority."""
import argparse
import hashlib
import json
import os
import zipfile
from pathlib import Path
from collections import Counter

ARCHIVE = "2101f72431484957742d087070dd434b8c78c09ff994e723ca7e61e6ec52ad72"
COMPACT = "9eb6da44919dd7561de63346f403458d2b0c4e7249581a8b9183e4963edb4c16"
CHECKSUMS = "88dd44478f97d2e8893a4f11b3aaf96e256bdb13248aca0d08f097fabe10d315"
PREFIX = "parent/source-package/artifacts/world-balanced-candidate-v1/"
KEYS = ("facilities", "recipes", "production-plans", "technology-proposals",
        "license-proposals", "commodity-catalog")
H = lambda b: hashlib.sha256(b if isinstance(b, bytes) else b.encode("utf8")).hexdigest()
C = lambda x: json.dumps(x, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
def require(ok, why):
    if not ok:
        raise ValueError(why)

def derive(archive, compact):
    require(H(archive.read_bytes()) == ARCHIVE, "EXACT_ARCHIVE")
    packed = compact.read_bytes()
    require(H(packed) == COMPACT, "EXACT_COMPACT_PACKET")
    proof = json.loads(packed)
    manifest = proof["manifest"]
    require(manifest["source_checksums_sha256"] == CHECKSUMS, "EXACT_SOURCE_CHECKSUMS_BINDING")
    require(manifest["world_id"] == "WORLD_POSTWAR_GCU_OPENING_20261029_V1", "EXACT_WORLD")
    require(manifest["seed_id"] == "SEED_POSTWAR_GCU_OPENING_20261029_V1", "EXACT_SEED")
    require(manifest["seed_fingerprint"] == "sha256:cd6cd0825fd8b15c13dab28f030e2df24b804d5675e132ff77715a20ec67056a", "EXACT_FINGERPRINT")
    with zipfile.ZipFile(archive) as z:
        def exact(name):
            require(z.namelist().count(PREFIX + name) == 1, "UNIQUE_ORIGINAL_" + name)
            return z.read(PREFIX + name)
        checks = exact("CHECKSUMS.json")
        require(H(checks) == CHECKSUMS, "CHECKSUM_BYTES")
        records = json.loads(checks)
        require(len({r["path"] for r in records}) == len(records), "CHECKSUM_PATHS")
        declared = {r["path"]: r for r in records}
        originals = {}
        for key in KEYS:
            name = "data/" + key + ".json"
            raw = exact(name)
            require(name in declared and H(raw) == declared[name]["sha256"] and len(raw) == declared[name]["bytes"], "ORIGINAL_" + key)
            originals[key] = raw.decode("utf8")
    facilities = [f for f in json.loads(originals["facilities"]) if f.get("recipeId") is not None]
    byid = {f["id"]: f for f in facilities}
    require(len(byid) == len(facilities) == 238, "EXACT_FACILITY_COUNT")
    countries = []
    seen = set()
    for i, row in enumerate(proof["rows"], 1):
        country = f"COUNTRY_{i:02d}"
        require(row["country_id"] == country and H(row["capsule_text"]) == row["capsule_sha256"], "EXACT_CAPSULE")
        capsule = json.loads(row["capsule_text"])
        require(capsule["countryId"] == country, "EXACT_COUNTRY")
        ids = []
        for entry in capsule["facilityMappings"]:
            key = entry["facilityId"]
            require(key in byid and key not in seen, "EXACT_UNIQUE_FACILITY")
            f = byid[key]
            require(f["countryId"] == capsule["sourceCountryId"] and f["regionId"] == entry["sourceRegionId"] and f["recipeId"] == entry["recipeId"] and f["commodityId"] == entry["commodityId"], "EXACT_MAPPING")
            seen.add(key)
            ids.append(key)
        require(ids and len(ids) == len(set(ids)), "EXACT_COUNTRY_COUNT")
        countries.append({"countryId": country, "sourceCountryId": capsule["sourceCountryId"], "expectedFacilityIds": sorted(ids)})
    require(len(countries) == 70 and seen == set(byid), "EXACT_ROSTER")
    return {
        "classification": "REVIEW_ONLY_NO_DATABASE_OR_RUNTIME_AUTHORITY",
        "worldId": manifest["world_id"],
        "seedId": manifest["seed_id"],
        "seedFingerprint": manifest["seed_fingerprint"],
        "archiveSha256": ARCHIVE,
        "compactPacketSha256": COMPACT,
        "sourceChecksumsSha256": CHECKSUMS,
        "checksumsText": checks.decode("utf8"),
        "originals": originals,
        "countries": countries,
        "registrationInputSha256": H(C(originals)),
    }

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--archive", type=Path, required=True)
    parser.add_argument("--compact", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    packet = derive(args.archive, args.compact)
    raw = C(packet).encode("utf8")
    require(H(raw) == "53f233e12a9398bd6b54fb85b0c19046ed76a864fcc369d1ea42b4a9fb06af9b", "EXACT_REGISTRAR_PACKET")
    fd = os.open(args.output, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(raw)
    print(json.dumps({
        "classification": packet["classification"],
        "countries": len(packet["countries"]),
        "facilities": sum(len(r["expectedFacilityIds"]) for r in packet["countries"]),
        "maxCountryFacilities": max(len(r["expectedFacilityIds"]) for r in packet["countries"]),
        "sourceBytes": sum(len(v.encode("utf8")) for v in packet["originals"].values()),
        "parameterBytes": len(C(packet["originals"]).encode("utf8")),
        "registrationInputSha256": packet["registrationInputSha256"],
        "packetSha256": H(raw),
        "packetBytes": len(raw),
    }, indent=2))
if __name__ == "__main__":
    main()
