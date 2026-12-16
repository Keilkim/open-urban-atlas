"""Make the editor's small OSM sample from an XML export (no network calls).

https://api.openstreetmap.org/api/0.6/map?bbox=126.9823,37.5431,126.9870,37.5467
python3 tools/haebangchon.py map.osm > app/haebangchon.js
"""
import json
import sys
import xml.etree.ElementTree as ET

BOUNDS = [126.9823, 37.5431, 126.9870, 37.5467]
# Omit contributor metadata, names, addresses, contact details and unrelated elements.
FEATURES = set("highway building amenity shop tourism office leisure craft place public_transport".split())
TAGS = FEATURES | set("""building:levels height footway crossing crossing:markings
              incline handrail sidewalk surface lit lanes oneway width""".split())


def extract(filename):
    root = ET.parse(filename).getroot()
    bounds = root.find('bounds')
    if [float(bounds.get(k)) for k in ('minlon', 'minlat', 'maxlon', 'maxlat')] != BOUNDS:
        raise ValueError('Expected the Haebangchon map bounds')
    nodes = {}
    rows = []
    for element in root:
        if element.tag not in ('node', 'way'):
            continue
        tags = {t.get('k'): t.get('v') for t in element.findall('tag') if t.get('k') in TAGS}
        if element.tag == 'node':
            lon, lat = float(element.get('lon')), float(element.get('lat'))
            # Lossless integer offsets in OSM units of 10⁻⁷ degrees.
            points = [round((lon - BOUNDS[0]) * 1e7), round((BOUNDS[3] - lat) * 1e7)]
            nodes[element.get('id')] = points
            if not (BOUNDS[0] <= lon <= BOUNDS[2] and BOUNDS[1] <= lat <= BOUNDS[3]):
                continue
        else:
            points = [value for ref in element.findall('nd') for value in nodes[ref.get('ref')]]
        if tags.keys() & FEATURES:
            rows.append([int(element.get('id')), tags, points])
    return dict(bbox=BOUNDS, rows=rows)


if __name__ == '__main__':
    data = json.dumps(extract(sys.argv[1]), ensure_ascii=False, separators=(',', ':'))
    print('// © OpenStreetMap contributors · ODbL 1.0 · https://www.openstreetmap.org/copyright')
    print('// Generated from a Haebangchon XML extract with tools/haebangchon.py')
    print('window.ATLAS_HAEBANGCHON=' + data.replace('<', r'\u003c') + ';')
