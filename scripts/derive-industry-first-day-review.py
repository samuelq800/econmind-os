"""Offline source-only first-day refinery scope. Never authorizes execution."""
import argparse
from collections import Counter
from decimal import Decimal
from pathlib import Path
import hashlib
import json
import os
import zipfile

ARCHIVE = "2101f72431484957742d087070dd434b8c78c09ff994e723ca7e61e6ec52ad72"
REGISTRAR = "53f233e12a9398bd6b54fb85b0c19046ed76a864fcc369d1ea42b4a9fb06af9b"
DOMESTIC = "2b8e6102479031314ca91560a81f485edb671ab74d233c70e1da40da0be32a09"
POLICY = "99ede2cbf1bb7b04d3fe5d99cf101c47ed055b2e12b8ca9080cfc2a43b3d086c"
ADOPTION = "8d5fb70a2b2250201d623aa7898a95d48540083d6fa316a1b8e920abca0fd9d6"
SCOPE = "ceafc141673a3e2080874ea22d2dbfe39e2b48fba5d36a36a2a537c4546566b5"
PREFIX = "parent/source-package/artifacts/world-balanced-candidate-v1/"
H = lambda b: hashlib.sha256(b).hexdigest()

def need(ok, why):
    if not ok:
        raise ValueError(why)

def derive(archive, registrar):
    raw = registrar.read_bytes()
    need(H(archive.read_bytes()) == ARCHIVE, "EXACT_ARCHIVE")
    need(H(raw) == REGISTRAR, "EXACT_REGISTRAR")
    p = json.loads(raw)
    records = [x for x in json.loads(p["checksumsText"]) if x["path"] == "data/domestic-access.json"]
    need(len(records) == 1 and records[0]["sha256"] == DOMESTIC, "EXACT_DOMESTIC_MANIFEST")
    with zipfile.ZipFile(archive) as z:
        name = PREFIX + "data/domestic-access.json"
        need(z.namelist().count(name) == 1, "EXACT_PATH")
        domestic = z.read(name)
    need(H(domestic) == DOMESTIC and len(domestic) == records[0]["bytes"], "EXACT_DOMESTIC")
    d = json.loads(domestic)
    f = json.loads(p["originals"]["facilities"])
    recipes = json.loads(p["originals"]["recipes"])
    r = {i: c["countryId"] for c in p["countries"] for i in c["expectedFacilityIds"]}
    need(len(r) == 238 and len(p["countries"]) == 70, "EXACT_ROSTER")
    need(sum(x.get("id") == "SCENARIO-RECIPE-REFINED_FUEL" and x.get("commodityId") == "REFINED_FUEL" for x in recipes) == 1, "EXACT_RECIPE")
    qualified = []
    for x in f:
        if not (x["id"] in r and x.get("projectId") == "PROJECT-15" and x.get("constructionStatusProposal") == "OPENING_EXISTING_ASSET" and x.get("scenarioRole") == "OPENING_PORTFOLIO" and x.get("aggregateFacility") is True and str(x.get("conditionFraction")) == "1" and x.get("recipeId") == "SCENARIO-RECIPE-REFINED_FUEL"):
            continue
        matches = [v for v in d if v.get("fromId") == x["id"] and v.get("countryId") == x["countryId"]]
        need(len(matches) == 1, "EXACT_DOMESTIC_SITE")
        a = matches[0]
        need(a["id"] == "DOM-" + x["id"] and a["status"] == "NOT_SURVEYED_NOT_OPERATIONAL" and a["mode"] == "DOMESTIC_ACCESS_SURVEY" and Decimal(str(a["capacityTonnesDayProposal"])) > 0 and type(a["distanceKmEstimate"]) in (int, float) and a["distanceKmEstimate"] >= 0, "EXACT_BOUNDED_DOMESTIC")
        qualified.append({"countryId": r[x["id"]], "facilityId": x["id"], "domesticAccessId": a["id"], "distanceKmEstimate": a["distanceKmEstimate"]})
    countries = {x["countryId"] for x in qualified}
    need(len(qualified) == len(countries) == 21 and sum(x["distanceKmEstimate"] == 0 for x in qualified) == 1, "EXACT_ADOPTED_SCOPE")
    scope = {"classification": "REVIEW_ONLY_ADOPTED_SOURCE_NOT_EXECUTION", "policySha256": POLICY, "adoptionSha256": ADOPTION, "domesticAccessSha256": DOMESTIC, "qualified": sorted(qualified, key=lambda x: x["countryId"]), "countriesWithoutRefinery": sorted({f"COUNTRY_{i:02d}" for i in range(1, 71)} - countries)}
    scope_bytes = json.dumps(scope, sort_keys=True, separators=(",", ":")).encode()
    need(H(scope_bytes) == SCOPE, "EXACT_SCOPE")
    return domestic, scope_bytes

def write_exclusive(path, raw):
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as f:
        f.write(raw)

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for k in ("archive", "registrar", "domestic", "scope"):
        parser.add_argument("--" + k, required=True, type=Path)
    a = parser.parse_args()
    domestic, scope = derive(a.archive, a.registrar)
    write_exclusive(a.domestic, domestic)
    write_exclusive(a.scope, scope)
    print("FIRST_DAY_EXACT_ADOPTED_SCOPE_REVIEW_ONLY", SCOPE, "21 eligible countries, 49 without eligible refinery; one original zero distance retained")
