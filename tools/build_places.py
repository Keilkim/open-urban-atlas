"""Build the Korean place search snapshot from Geofabrik's South Korea extract.

    python3 -m pip install osmium
    python3 tools/build_places.py south-korea-261215.osm.pbf

The search points are for navigation only. No names from residential
buildings or unclassified features, contributor metadata or raw tags.
"""
import argparse
import datetime
import json
import re
import unicodedata
from pathlib import Path

import osmium as osm


def place(tags):
    name = tags.get('name:ko') or tags.get('name')
    if not name:
        return
    name = ' '.join(unicodedata.normalize('NFC', name).split())
    if not 1 <= len(name) <= 70 or re.search(r'[<>\x00-\x1f]|://|\d{7}', name):
        return
    if tags.get('leisure') == 'park' or tags.get('boundary') == 'national_park':
        kind = '공원'
    elif tags.get('leisure') in ('garden', 'nature_reserve'):
        kind = '녹지'
    elif tags.get('natural') == 'wood' or tags.get('landuse') == 'forest':
        kind = '숲'
    elif tags.get('place') in ('city', 'town', 'county', 'province', 'state'):
        kind = '도시'
    elif tags.get('place') in ('suburb', 'quarter', 'neighbourhood', 'city_block', 'borough'):
        kind = '동네'
    elif tags.get('place') in ('village', 'hamlet', 'locality'):
        kind = '마을'
    elif tags.get('place') == 'square':
        kind = '광장'
    elif tags.get('railway') in ('station', 'halt'):
        kind = '역'
    elif tags.get('natural') == 'peak':
        kind = '산'
    elif tags.get('amenity') in ('school', 'college', 'university'):
        kind = '학교'
    elif tags.get('amenity') in ('marketplace', 'townhall', 'library', 'theatre', 'arts_centre') or \
            tags.get('tourism') in ('museum', 'attraction', 'theme_park', 'zoo', 'viewpoint'):
        kind = '명소'
    elif tags.get('leisure') in ('stadium', 'sports_centre'):
        kind = '체육시설'
    else:
        return
    return name, kind


def extract(path):
    # A bounding box centre is enough to position the viewport. Resolve the
    # outer ways of park relations without building a world-sized area cache.
    areas, members = [], set()
    for r in osm.FileProcessor(path, osm.osm.RELATION).with_filter(osm.filter.KeyFilter('name', 'name:ko')):
        info = place(r.tags)
        if not info or r.tags.get('type') not in ('multipolygon', 'boundary'):
            continue
        ways = [m.ref for m in r.members if m.type == 'w' and m.role in ('outer', '')]
        if ways:
            areas.append((info, ways))
            members.update(ways)
    rows, boxes = set(), {}

    def add(info, lat, lon):
        if 32 < lat < 39.5 and 124 < lon < 132.5:
            rows.add((*info, round(lat, 5), round(lon, 5)))

    def middle(info, box):
        w, s, e, n = box
        add(info, (s+n)/2, (w+e)/2)

    def envelope(coords):
        west, south, east, north = 180, 90, -180, -90
        for w, s, e, n in coords:
            west, south = min(west, w), min(south, s)
            east, north = max(east, e), max(north, n)
        if west <= east and south <= north:
            return west, south, east, north

    def coords(way):
        for p in way.nodes:
            if p.location.valid():
                yield p.lon, p.lat, p.lon, p.lat

    data = osm.FileProcessor(path, osm.osm.NODE | osm.osm.WAY).with_locations('sparse_mem_array')
    # The location handler runs before the tag filter. Keep untagged relation
    # members by passing ways through the filter regardless of their tags.
    tagged = osm.filter.KeyFilter('name', 'name:ko')
    tagged.enable_for(osm.osm.NODE)
    for obj in data.with_filter(tagged):
        info = place(obj.tags)
        if obj.is_node():
            if info and obj.location.valid():
                add(info, obj.location.lat, obj.location.lon)
        elif info or obj.id in members:
            box = envelope(coords(obj))
            if box and obj.id in members:
                boxes[obj.id] = box
            if box and info:
                middle(info, box)
    for info, ways in areas:
        box = envelope(boxes[w] for w in ways if w in boxes)
        if box:
            middle(info, box)
    return sorted(rows)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('file', type=Path)
    parser.add_argument('--output', type=Path, default=Path(__file__).resolve().parents[1]/'api/_places.json')
    args = parser.parse_args()
    with osm.io.Reader(str(args.file), osm.osm.NOTHING) as stream:
        timestamp = stream.header().get('osmosis_replication_timestamp')
    date = datetime.date.fromisoformat(timestamp[:10])
    rows = extract(str(args.file))
    if len(rows) < 1000:
        raise ValueError('Check the South Korea extract before replacing the index')
    data = dict(date=date.isoformat(), attribution='© OpenStreetMap contributors · https://www.openstreetmap.org/copyright',
                license='ODbL 1.0 · https://opendatacommons.org/licenses/odbl/1-0/',
                source='https://download.geofabrik.de/asia/south-korea.html', rows=rows)
    args.output.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':'))+'\n', encoding='utf-8')
    print(date, len(rows), 'places')


if __name__ == '__main__':
    main()
