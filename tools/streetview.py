"""List map review links locally. --check queries Street View metadata only.

https://developers.google.com/maps/documentation/streetview/metadata
"""
import argparse
from contextlib import closing
from http.client import HTTPException, HTTPSConnection
import json
import os
import re
import sys
from urllib.parse import urlencode


def read_points(path):
    with open(path, 'rb') as stream:
        raw = stream.read(1_000_001)
    if len(raw) > 1_000_000:
        raise ValueError()
    data = json.loads(raw.decode('utf-8-sig'))
    if not isinstance(data, dict) or data.get('format') != 'atlas-map-review/1':
        raise ValueError()
    rows = data.get('locations')
    if not isinstance(rows, list) or len(rows) > 12:
        raise ValueError()
    points = []
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError()
        lat, lon, heading = row.get('lat'), row.get('lon'), row.get('heading')
        for value, bound in [(lat, 90), (lon, 180)]:
            if type(value) not in (int, float) or not -bound <= value <= bound:
                raise ValueError()
        if type(heading) is not int or not 0 <= heading < 360:
            raise ValueError()
        # Ignore supplied URLs entirely. Do not echo terminal controls or free text.
        label = row.get('label')
        if not isinstance(label, str) or not re.fullmatch(r'[가-힣0-9 ()×m]{1,48}', label):
            label = '확인 지점'
        points.append((label, f'{lat:.6f},{lon:.6f}', heading))
    return points


def metadata(location, key):
    # HTTPSConnection does not follow redirects. Never print exception
    # messages, raw API responses, or the request path containing the key.
    try:
        query = urlencode({'location': location, 'key': key})
        with closing(HTTPSConnection('maps.googleapis.com', timeout=8)) as conn:
            conn.request('GET', '/maps/api/streetview/metadata?' + query)
            response = conn.getresponse()
            if response.status in (401, 403):
                return 'REQUEST_DENIED'
            if response.status == 429:
                return 'OVER_QUERY_LIMIT'
            if response.status != 200:
                return 'HTTP_ERROR'
            payload = json.loads(response.read(16_384))
        status = payload.get('status') if isinstance(payload, dict) else None
        if status in ('OK', 'ZERO_RESULTS', 'NOT_FOUND', 'OVER_QUERY_LIMIT',
                      'REQUEST_DENIED', 'INVALID_REQUEST', 'UNKNOWN_ERROR'):
            return status
        return 'INVALID_RESPONSE'
    except (OSError, HTTPException):
        return 'NETWORK_ERROR'
    except (ValueError, RecursionError):
        return 'INVALID_RESPONSE'


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument('report', help='지도 편집기에서 내려받은 검토 JSON')
    parser.add_argument('--check', action='store_true',
                        help='GOOGLE_MAPS_API_KEY 환경 변수와 지점 좌표로 Google에 주변 영상 유무 조회')
    args, extra = parser.parse_known_args(argv)
    if extra:
        parser.error('파일 경로와 --check 옵션만 사용할 수 있습니다.')
    try:
        points = read_points(args.report)
    except (OSError, ValueError, RecursionError):
        print('지도 검토 JSON 형식과 위치 정보(최대 12곳)를 확인하세요.', file=sys.stderr)
        return 2
    if not points:
        print('확인할 지점이 없습니다.')
        return 0
    key = os.environ.get('GOOGLE_MAPS_API_KEY', '').strip() if args.check else ''
    if args.check and not key:
        print('GOOGLE_MAPS_API_KEY가 없어 조회하지 않았습니다.', file=sys.stderr)
    if key:
        print('OK는 주변에 스트리트 뷰 영상이 있는 지점입니다. 시설은 링크에서 확인하세요.')
    failed = stopped = False
    for index, (label, location, heading) in enumerate(points, 1):
        status = '미확인'
        if key:
            status = '건너뜀' if stopped else metadata(location, key)
            if status not in ('OK', 'ZERO_RESULTS', 'NOT_FOUND'):
                failed = True
            if status in ('REQUEST_DENIED', 'OVER_QUERY_LIMIT'):
                stopped = True
        print(f'{index:02d}  {label}  [{status}]')
        if not key or status == 'OK':
            params = urlencode({'api': 1, 'map_action': 'pano', 'viewpoint': location, 'heading': heading})
            print('    https://www.google.com/maps/@?' + params)
    return 1 if failed or (args.check and not key) else 0


if __name__ == '__main__':
    sys.exit(main())
