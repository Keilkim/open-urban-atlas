"""Generate app/outlines.js from the projected polygon and polyline artwork.

Rebuild after tools/build_pack.py, from the project root:
  python3 -m venv /tmp/atlas-outlines
  /tmp/atlas-outlines/bin/python -m pip install shapely==2.0.7
  /tmp/atlas-outlines/bin/python tools/build_outlines.py

Only the generator needs Shapely. All path data is in the original SVG coordinate
system. Polygon indices include unstroked polygons and exclude all other tags.
"""
import json
import math
import subprocess
from pathlib import Path
from xml.etree import ElementTree as ET

from shapely import LineString, Polygon, line_merge, make_valid, union_all

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "app"
ANGLES = ("45", "135", "225", "315")
# Projected paving joints and surface decoration are not structural members.
LINE_ONLY = {"traffic_control.marking.safety_zone", "utility.wire", "micro_detail.paving_crack"}
SLABS = {"road.straight", "road.lane.bus", "road.lane.bike", "road.alley", "road.curve"}
STRUCTURAL = {"building.rooftop.antenna", "building.rooftop.railing", "building.awning",
              "traffic_control.signal.pole", "transit.subway_entrance", "building.construction"}
# A frame of thick bars is lined on its inner side too.
FRAMES = {"street_furniture.swing"}


def parts(geometry, kind):
    if geometry.is_empty:
        return
    if geometry.geom_type == kind:
        yield geometry
    elif hasattr(geometry, "geoms"):
        for item in geometry.geoms:
            yield from parts(item, kind)


def coord(v):
    # The original projector rounds to one tenth of a millimetre.
    return f"{v:.1f}".removesuffix(".0") if abs(v) >= .05 else "0"


def path(line, closed=False):
    points = []
    for x, y in line.coords:
        pair = f"{coord(x)} {coord(y)}"
        if not points or pair != points[-1]:
            points.append(pair)
    if len(points) > 1 and points[-1] == points[0]:
        points.pop()
        closed = True
    if len(points) < (3 if closed else 2):
        return ""
    return "M" + points[0] + "L" + " ".join(points[1:]) + ("Z" if closed else "")


def structural_line(code, elem):
    width = float(elem.get("stroke-width", 0))
    if code in LINE_ONLY or code == "street_furniture.planter":  # narrow flower stems
        return width
    if (code in STRUCTURAL or code.startswith(("people.", "vehicle.", "street_furniture.", "landscape."))):
        return width if width >= 24 else 0
    return 0


def outline(code, body):
    root = ET.fromstring(body)
    shapes, strokes = [], {}
    index = 0
    for elem in root.iter():
        if elem.tag in ("g", "text"):
            continue
        if elem.tag not in ("polygon", "polyline") or elem.get("transform"):
            raise ValueError(f"{code}: unsupported SVG element {elem.tag}")
        points = [tuple(map(float, xy.split(","))) for xy in elem.attrib["points"].split()]
        if elem.tag == "polyline":
            width = structural_line(code, elem)
            if width:
                shapes.append(LineString(points).buffer(width / 2, quad_segs=4))
            continue
        poly = Polygon(points)
        if elem.get("stroke", "none") != "none" and float(elem.get("stroke-width", 1)) > 0:
            strokes[index] = LineString(points + [points[0]])
        index += 1
        # A lane stripe sits a few mm above its slab. Exclude that paint from the
        # silhouette, but keep stand-alone marking assets such as crossing.zebra.
        if code in SLABS and elem.get("data-fill") != "roadFill":
            continue
        if elem.get("fill") == "none" or float(elem.get("opacity", 1)) <= 0:
            continue
        shapes.extend(parts(poly if poly.is_valid else make_valid(poly), "Polygon"))

    merged = union_all(shapes)
    # Fill interior rings, then union again so pieces fully inside a hole do
    # not leave a second outside line (e.g. spokes and wheel hubs).
    def rings(g):
        return [g.exterior, *(g.interiors if code in FRAMES else ())]

    shells = [Polygon(rings(g)[0], rings(g)[1:]) for g in parts(merged, "Polygon") if g.area > .01]
    solid = union_all(shells)
    if solid.is_empty:
        raise ValueError(f"{code}: no silhouette")
    exterior = union_all([ring for g in parts(solid, "Polygon") for ring in rings(g)])
    # Use the full precision silhouette for line removal. A polygon touching
    # the silhouette at only a vertex must not lose its other line segments.
    clip = exterior.buffer(1, quad_segs=3)
    thin = exterior.buffer(.005, quad_segs=2)
    inner = {}
    for i, boundary in strokes.items():
        if not clip.intersects(boundary) or boundary.intersection(thin).length < .5:
            continue
        rest = line_merge(boundary.difference(clip))
        inner[i] = "".join(path(line) for line in parts(rest, "LineString") if line.length > .1)
    x0, y0, x1, y1 = solid.bounds
    tolerance = min(3, max(.1, math.hypot(x1-x0, y1-y0) * .00038))
    outline_d = "".join(path(ring, True) for g in parts(solid.simplify(tolerance), "Polygon") for ring in rings(g))
    if not outline_d:
        raise ValueError(f"{code}: no outline after simplification")
    return outline_d, inner


def main():
    source = (APP / "views.js").read_text(encoding="utf-8").strip()
    if not source.startswith("window.VIEWS=") or not source.endswith(";"):
        raise ValueError("views.js format")
    views = json.loads(source[len("window.VIEWS="):-1])
    outlines, edges = {}, {}
    for code, drawings in views.items():
        if set(drawings) != set(ANGLES):
            raise ValueError(f"Missing view for {code}")
        outlines[code], edges[code] = {}, {}
        for angle in ANGLES:
            outlines[code][angle], edges[code][angle] = outline(code, drawings[angle])

    data = "".join(f"window.{key}=" + json.dumps(obj, separators=(",", ":")) + ";\n"
                   for key, obj in (("OUTLINES", outlines), ("INNER_EDGES", edges)))
    (APP / "outlines.js").write_text(data, encoding="utf-8")
    subprocess.run(["node", str(ROOT / "tools" / "build_shelterparts.js")], cwd=ROOT, check=True)
    print(f"{len(views)} assets, {len(views)*4} views, {len(data.encode()):,} bytes")


if __name__ == "__main__":
    main()
