"""Read-only consistency checks for the draft bundle. Python 3.9+, standard library."""
import csv
import hashlib
import json
import math
import re
import sys
from pathlib import Path
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
VERSION = "0.1.0"
VIEWS = ("45", "135", "225", "315")
SVG = "{http://www.w3.org/2000/svg}"
JUNCTION, CROSSING = "road.intersection.four_way", "crossing.assembly"


def require(ok, message):
    if not ok:
        raise ValueError(message)


def unique(rows, key):
    result = {}
    for row in rows:
        ident = row[key]
        require(isinstance(ident, str) and ident and ident not in result, f"{key} 누락 또는 중복 {ident!r}")
        result[ident] = row
    return result


def json_object(pairs):
    obj = dict(pairs)
    require(len(obj) == len(pairs), "JSON 키 중복")
    return obj


def number(n):
    return type(n) in (int, float) and math.isfinite(n)


def parse(text):
    def finite(token):
        n = float(token)
        require(number(n), f"유한하지 않은 숫자 {token}")
        return n
    return json.loads(text, object_pairs_hook=json_object, parse_float=finite, parse_constant=finite)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def table(name):
    with (ROOT / "data" / (name + ".csv")).open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f, strict=True))


def vector(v, size):
    return isinstance(v, list) and len(v) == size and all(map(number, v))


def attribute(value, spec):
    kind, limits = spec["type"], spec["values_or_range"]
    if kind.endswith("[]"):
        return isinstance(value, list) and all(attribute(v, dict(spec, type=kind[:-2])) for v in value)
    if kind == "enum":
        return value in limits.split("|")
    if kind == "int":
        return type(value) is int and value >= (0 if limits == ">=0" else 1)
    if kind == "number":
        return number(value) and 0 <= value <= 180
    if kind == "bool":
        return type(value) is bool
    return kind == "text" and isinstance(value, str) and bool(value.strip())


def design(meta, tax, attributes):
    code = meta["categoryCode"]
    d = meta["design"]
    require(d["unit"] == "mm" and d["basis"] == "designed", f"{code} 설계 단위·근거")
    labels = d["attributes"]
    require(set(labels) == set(tax["required_attributes"].split("|")), f"{code} 필수 속성 불일치")
    for key, label in labels.items():
        v = label["value"]
        if v is None:
            valid = label["status"] == label["basis"] == "unknown"
        else:
            valid = (label["status"] == "known" and label["basis"] == "designed"
                     and attribute(v, attributes[key]))
        require(valid, f"{code} 속성 형식·판정 오류 {key}")
    return {key: v["value"] for key, v in labels.items()}


def check_svg(path, view):
    require(digest(path) == view["sha256"], f"{path} 뷰 해시 불일치")
    root = ET.fromstring(path.read_bytes())
    box = [float(n) for n in root.attrib["viewBox"].split()]
    require(root.tag == SVG + "svg" and vector(box, 4) and min(box[2:]) > 0
            and box == view["bounds"], f"{path} SVG viewBox 오류")
    roles, shapes = set(), 0
    for elem in root.iter():
        a = elem.attrib
        roles.update(a[k] for k in ("data-fill", "data-stroke") if k in a)
        for k in ("width", "height", "stroke-width", "font-size"):
            if k in a:
                require(number(float(a[k])) and float(a[k]) > 0, f"{path} SVG {k} 오류")
        if "transform" in a:
            matrix = re.fullmatch(r"matrix\(([^)]+)\)", a["transform"])
            require(matrix and vector([float(n) for n in matrix[1].split()], 6), f"{path} 변환 행렬")
        if elem.tag in (SVG + "polygon", SVG + "polyline"):
            points = [float(x) for x in re.split(r"[,\s]+", a["points"].strip())]
            minimum = 6 if elem.tag == SVG + "polygon" else 4
            require(len(points) >= minimum and len(points) % 2 == 0 and all(map(number, points)),
                    f"{path} SVG 꼭짓점 오류")
            shapes += 1
    require(shapes, f"{path} 빈 SVG")
    return roles


def check_asset(folder, meta, tax, pilot, palette, embedded):
    code = meta["categoryCode"]
    require(meta["photoProtocol"] == tax["photo_protocol"]
            and meta["lineageGroupId"] and meta["rotationPolicy"] == "fourWay", f"{code} 증빙·계보·회전")
    require(meta["plannedProductionId"] == pilot.get("production_id") and meta["productionId"] == "A02"
            and meta["sourceModule"] in ("art/street.js", "art/city.js", "art/mobility.js", "art/more-city.js",
                                          "art/more-ground.js", "art/more-mobility.js", "art/traffic.js",
                                          "art/metro.js", "art/sidewalk.js", "art/avenue.js", "art/construction.js",
                                          "art/landmark.js", "art/people.js", "art/mountain.js")
            and (ROOT / meta["sourceModule"]).is_file(), f"{code} 제작 출처")
    dims = meta["design"]["dimensions"]
    require(vector(dims, 3) and min(dims) > 0 and len(meta["footprint"]) >= 3
            and all(vector(p, 2) for p in meta["footprint"])
            and meta["anchors"]["origin"] == [0, 0, 0]
            and all(vector(p, 3) for p in meta["anchors"].values()), f"{code} 크기·점유 영역·앵커")
    policy = meta["stretchPolicy"]
    require(policy["mode"] == "fixed" or (policy["mode"] == "tile" and policy["axis"] == "x"
            and policy["stepMm"] == dims[0] and 1 <= policy["min"] <= policy["max"]), f"{code} 반복 규칙")
    rights = parse((folder / "LICENSES.json").read_text(encoding="utf-8"))
    purposes = ("training", "embedding", "rag", "generationReference", "redistribution")
    require(rights["source"] == "original-procedural-drawing" and rights["contentLicense"] is None
            and rights["rightsReview"] == rights["privacyReview"] == "pending"
            and rights["aiUse"] == dict.fromkeys(purposes, "unknown"), f"{code} 공개·AI 판정 오류")
    require(set(meta["views"]) == set(embedded) == set(VIEWS), f"{code} 방향 누락")
    roles, files = set(), {"asset.json", "LICENSES.json"}
    for angle, view in meta["views"].items():
        filename = f"views/{angle.zfill(3)}.svg"
        require(view["file"] == filename, f"{code} 뷰 경로 {angle}")
        files.add(filename)
        roles.update(check_svg(folder / filename, view))
        svg = (folder / filename).read_text(encoding="utf-8")
        require(embedded[angle] == svg.split(">", 1)[1].rsplit("</svg>", 1)[0],
                f"{code} {angle}° SVG와 앱 내장 그림 불일치")
        view["url"] = (folder / filename).relative_to(ROOT).as_posix()
    require(sorted(roles) == meta["semanticRoles"] and roles <= palette.keys(), f"{code} 색상 역할 불일치")
    manifest = folder / "checksums.sha256"
    expected = "".join(f"{digest(folder / f)}  {f}\n" for f in sorted(files))
    require(manifest.read_bytes() == expected.encode(), f"{code} 체크섬 목록 또는 해시 불일치")
    return digest(manifest)


def instances(group, rows, valid_codes):
    require(rows, f"{group} 빈 배치 목록")
    objects = unique(rows, "instanceId")
    for ident, obj in objects.items():
        require(obj["code"] in valid_codes and vector(obj["position"], 3)
                and number(obj["rotation"]) and obj["rotation"] in (0, 90, 180, 270),
                f"{group} {ident} 코드·위치·회전 오류")
        opts = obj["options"]
        require(isinstance(opts, dict) and number(opts.get("widthMm", 1)) and opts.get("widthMm", 1) > 0
                and all(type(opts.get(k, False)) is bool for k in ("signals", "unmarked")),
                f"{group} {ident} 입력 오류")
    return objects


def check_recipe(meta, asset_codes, hashes, labels):
    code = meta["categoryCode"]
    require(meta["generator"] == "app/recipes.js" and digest(ROOT / meta["generator"]) == meta["generatorSha256"],
            f"{code} 생성기 해시 불일치")
    if code in (CROSSING, JUNCTION):
        width = meta["inputs"]["widthMm"]
        require(width in meta["widthChoicesMm"] and type(meta["inputs"]["signals"]) is bool, f"{code} 조합 입력")
    if code == CROSSING:
        require(labels["crossingWidthMm"] == width and len(labels["approachTypes"]) == 2, f"{code} 폭·접속부")
    elif code.startswith("road.intersection."):
        require(labels["armCount"] == len(labels["laneCounts"]) == (3 if code.endswith("three_way") else 4), f"{code} 갈래 수")
    parts = instances(code, meta.pop("parts"), asset_codes)
    deps = {p["code"] for p in parts.values()}
    if code == JUNCTION:
        deps.add(CROSSING)
    require(meta["dependencies"] == {d: hashes[d] for d in deps}, f"{code} 의존성 목록 또는 해시 불일치")
    require(all(i.startswith(p["owner"] + "/") for i, p in parts.items()), f"{code} 조합 소유자")
    relations = meta.pop("relations")
    require(relations, f"{code} 관계 목록 누락")
    for rel in relations:
        require(rel["a"] in parts and rel["b"] in parts and rel["a"] != rel["b"]
                and rel["basis"] == "generated" and rel["type"] in {
                    "connected", "attached", "adjacent", "guides-to", "pedestrian-access", "accompanies"},
                f"{code} 관계 참조 오류 {rel}")


def app_data(name, variable):
    raw = (ROOT / "app" / name).read_text(encoding="utf-8").strip()
    prefix = f"window.{variable}="
    require(raw.startswith(prefix) and raw.endswith(";"), f"{name} 데이터 형식")
    return parse(raw[len(prefix):-1])


def main():
    cat = app_data("catalog.js", "ATLAS")
    embedded = app_data("views.js", "VIEWS")
    for name in ("taxonomy", "pilot", "attributes", "sources"):
        require(cat[name] == table(name), f"앱과 {name}.csv 불일치")
    tax = unique(cat["taxonomy"], "code")
    attr = unique(cat["attributes"], "key")
    pilot = unique(cat["pilot"], "code")
    members = unique(table("draft-members"), "role")
    p0 = {c for c, t in tax.items() if t["priority"] == "P0"}
    assets = {c for c in tax if tax[c]["kind"] == "asset"}
    recipes = {c for c in tax if tax[c]["kind"] == "recipe"}
    concepts = {c for c in assets if tax[c]["photo_protocol"] == "concept_only"}
    view_count = len(assets) * len(VIEWS)
    require(assets | recipes == set(tax) and (len(assets - concepts), len(concepts), len(recipes)) == (128, 10, 12),
            "초안의 현장 확인 대상·창작 도안·조합 수 불일치")
    require(set(embedded) == assets, "앱 내장 그림 목록 불일치")
    require(len(p0) == 30 and p0 - assets == {CROSSING, JUNCTION}
            and p0 == set(pilot) and set(tax) == set(cat["items"]) == set(members), "분류·앱·대장 불일치")
    require({int(r["order"]) for r in members.values()} == set(range(1, len(tax) + 1)), "대장 순번 오류")
    for folder, pattern, expected in (("assets", "asset.json", len(assets)), ("assets", "*.svg", view_count),
                                      ("recipes", "recipe.json", len(recipes))):
        require(len(list((ROOT / folder).rglob(pattern))) == expected, f"{folder}/{pattern} 파일 수 오류")
    hashes = {}
    for code in sorted(assets) + sorted(recipes):
        kind, member = tax[code]["kind"], members[code]
        ident = member["memberId"]
        require(re.fullmatch("[A-Z0-9_-]+", ident), f"{code} ID 형식")
        folder = ROOT / (kind + "s") / ident / VERSION
        path = folder / (kind + ".json")
        meta = parse(path.read_text(encoding="utf-8"))
        require("taxonomyVersion" in meta and "design" in meta, f"{code} 분류 버전 또는 설계 속성 누락")
        concept = tax[code]["photo_protocol"] == "concept_only"
        require(meta[kind + "Id"] == ident and meta["categoryCode"] == code and meta["nameKo"] == tax[code]["name_ko"]
                and meta["version"] == meta["taxonomyVersion"] == VERSION and meta["state"] == "draft"
                and meta["published"] is False and meta["verification"] == ("concept" if concept else "unverified")
                and meta["evidenceIds"] == [], f"{code} 식별자·버전·초안 판정 오류")
        labels = design(meta, tax[code], attr)
        if kind == "asset":
            hashes[code] = check_asset(folder, meta, tax[code], pilot.get(code, {}), cat["colors"], embedded[code])
        else:
            check_recipe(meta, assets, hashes, labels)
            hashes[code] = digest(path)
        require(member["memberType"] == kind and member["setType"] == "work"
                and member["setId"] == ("SET-CONCEPT" if concept else "SET-KR-DRAFT")
                and member["setVersion"] == member["memberVersion"] == VERSION and member["required"] == "true"
                and member["reviewStatus"] == "pending" and member["memberSha256"] == hashes[code],
                f"{code} 대장 설정·해시 오류")
        require(cat["items"][code] == dict(meta, sha256=hashes[code]), f"{code} 앱 카탈로그 불일치")
    scene = parse((ROOT / "scenes/intersection.json").read_text(encoding="utf-8"))
    require(scene["publication"]["status"] == "draft" and scene["schemaVersion"] == scene["rendererVersion"] == VERSION
            and scene["sceneId"] and str(scene["view"]) in VIEWS and type(scene["seed"]) is int
            and scene["style"] == cat["colors"], "장면 설정 오류")
    objects = instances(scene["sceneId"], scene["objects"], set(tax))
    for ident, obj in objects.items():
        require(obj["version"] == VERSION and obj["sha256"] == hashes[obj["code"]], f"{ident} 장면 참조 해시 오류")
    require(scene == cat["scene"], "장면과 앱 카탈로그 불일치")
    print(f"PASS • 분류 {len(tax)}건 | 에셋 {len(assets)}종 | SVG {view_count}개 | 조합 {len(recipes)}종 | 장면 객체 {len(objects)}개")


if __name__ == "__main__":
    try:
        main()
    except (OSError, TypeError, ValueError, KeyError, IndexError, AttributeError, OverflowError, ET.ParseError, csv.Error) as exc:
        sys.exit(f"FAIL • {exc}")
