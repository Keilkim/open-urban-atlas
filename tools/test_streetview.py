"""python3 -B tools/test_streetview.py. No network or credentials required."""
from contextlib import redirect_stderr, redirect_stdout
from io import StringIO
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlsplit

import streetview


POINT = dict(label='야외 계단', lat=37.54123456, lon=126.98, heading=270,
             x=20, y=30, url='https://invalid.example/not-used')
TOKEN = 'mock&test'


def response(status, http=200):
    result = Mock(status=http)
    result.read.return_value = json.dumps(dict(status=status, error_message=TOKEN, pano_id='private')).encode()
    return result


class StreetView(unittest.TestCase):
    def setUp(self):
        network = patch.object(streetview, 'HTTPSConnection')
        self.connect = network.start()
        self.addCleanup(network.stop)
        self.connection = self.connect.return_value

    def run_report(self, rows, check=True, key=TOKEN, version='atlas-map-review/1'):
        output = StringIO()
        with TemporaryDirectory() as directory, patch.dict(os.environ, GOOGLE_MAPS_API_KEY=key):
            path = Path(directory) / 'review.json'
            path.write_text(json.dumps(dict(format=version, locations=rows)), encoding='utf-8')
            args = [str(path)] + (['--check'] if check else [])
            with redirect_stdout(output), redirect_stderr(output):
                code = streetview.main(args)
        text = output.getvalue()
        for unsafe in (TOKEN, 'mock%26test', 'maps.googleapis.com', 'invalid.example', 'private', '\x1b'):
            self.assertNotIn(unsafe, text)
        return code, text

    def test_offline(self):
        rows = [dict(POINT, label='\x1b]8;;https://invalid.example/')]
        code, text = self.run_report(rows, check=False)
        self.assertEqual(code, 0)
        self.assertIn('[미확인]', text)
        self.assertIn('https://www.google.com/maps/@?api=1&map_action=pano'
                      '&viewpoint=37.541235%2C126.980000&heading=270', text)
        code, text = self.run_report([POINT], key='')
        self.assertEqual(code, 1)
        self.assertIn('[미확인]', text)
        self.assertIn('https://www.google.com/maps/', text)
        self.connect.assert_not_called()

    def test_validate_before_contact(self):
        for change in [dict(lat=True), dict(lat=91), dict(lon=-181), dict(lon='invalid'),
                       dict(lat=float('nan')), dict(heading=-1), dict(heading=360)]:
            self.assertEqual(self.run_report([POINT, dict(POINT, **change)])[0], 2)
        for rows in [[POINT]*13, None, [{}], [1]]:
            self.assertEqual(self.run_report(rows)[0], 2)
        self.assertEqual(self.run_report([POINT], version='bad')[0], 2)
        self.assertEqual(self.run_report([])[0], 0)
        self.connect.assert_not_called()

    def test_metadata_only(self):
        self.connection.getresponse.side_effect = [response(s) for s in ('OK', 'ZERO_RESULTS', 'NOT_FOUND')]
        code, text = self.run_report([POINT, dict(POINT, lat=38), dict(POINT, lat=39)])
        self.assertEqual(code, 0)
        self.assertEqual(text.count('https://www.google.com/maps/'), 1)
        for status in ('OK', 'ZERO_RESULTS', 'NOT_FOUND'):
            self.assertIn('[' + status + ']', text)
        for call in self.connect.call_args_list:
            self.assertEqual(call.args, ('maps.googleapis.com',))
            self.assertGreater(call.kwargs['timeout'], 0)
        self.assertEqual(self.connection.request.call_count, 3)
        for call in self.connection.request.call_args_list:
            method, path = call.args
            self.assertEqual(method, 'GET')
            self.assertEqual(urlsplit(path).path, '/maps/api/streetview/metadata')
        self.assertEqual(parse_qs(urlsplit(self.connection.request.call_args_list[0].args[1]).query),
                         {'location': ['37.541235,126.980000'], 'key': [TOKEN]})
        self.assertEqual(self.connection.close.call_count, 3)

    def test_errors_do_not_leak(self):
        self.connection.getresponse.side_effect = [
            response('OK', 302), OSError('https://invalid.example/?key=' + TOKEN),
            response(TOKEN), response('REQUEST_DENIED')]
        code, text = self.run_report([POINT]*5)
        self.assertEqual(code, 1)
        self.assertNotIn('https://', text)
        for status in ('HTTP_ERROR', 'NETWORK_ERROR', 'INVALID_RESPONSE', 'REQUEST_DENIED', '건너뜀'):
            self.assertIn('[' + status + ']', text)
        self.assertEqual(self.connection.request.call_count, 4)


if __name__ == '__main__':
    unittest.main()
