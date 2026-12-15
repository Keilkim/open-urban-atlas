"""Exercise the portable SQL export using Node and an in-memory SQLite database."""
from collections import defaultdict
from copy import deepcopy
import json
from pathlib import Path
import sqlite3
import subprocess

ROOT = Path(__file__).resolve().parents[1]
EXPORT = """
require('./app/sql.js')
const data=JSON.parse(require('node:fs').readFileSync(0,'utf8'))
const before=JSON.stringify(data)
const sql=AtlasSQL.export(data)
if(JSON.stringify(data)!==before||AtlasSQL.export(data)!==sql)throw Error('Unstable export')
process.stdout.write(sql)
"""


def export(datasets):
    # Preserve CR and LF separately across subprocess boundaries.
    return subprocess.check_output(['node', '-e', EXPORT], cwd=ROOT,
                                   input=json.dumps(datasets).encode()).decode()


def checked_db(sql):
    db = sqlite3.connect(':memory:')
    db.executescript('PRAGMA foreign_keys=ON; CREATE TABLE unrelated (n INTEGER); INSERT INTO unrelated VALUES(47);')
    db.executescript(sql)
    assert not db.in_transaction and not db.execute('PRAGMA foreign_key_check').fetchall()
    assert db.execute('SELECT * FROM unrelated').fetchall() == [(47,)]
    return db


def fixtures():
    command = ['node', 'tools/analyze.mjs']
    files = ['scenes/station.json', 'scenes/layers.json', 'scenes/intersection.json']
    data = json.loads(subprocess.check_output([*command, '--json', *files], cwd=ROOT))
    sql = subprocess.check_output([*command, *files], cwd=ROOT).decode()
    assert sql == export(data)
    db = checked_db(sql)
    for dataset in data:
        key, graph = dataset['key'], dataset['graph']
        owners = {n['id']: n['ownerId'] for n in graph['nodes']}
        links, neighbours = set(), defaultdict(set)
        for edge in graph['edges']:
            a, b = owners[edge['a']], owners[edge['b']]
            if a != b:
                links.add((a, b, edge['type']))
                neighbours[a].add(b)
                neighbours[b].add(a)
        assert set(db.execute('SELECT source_id,target_id,relation_type FROM atlas_links WHERE scene_key=?', (key,))) == links
        degrees = dict(db.execute('SELECT node_id,degree FROM atlas_degree WHERE scene_key=?', (key,)))
        assert degrees == {owner: len(neighbours[owner]) for owner in set(owners.values())}
        assert db.execute('SELECT count(*) FROM atlas_nodes WHERE scene_key=?', (key,)).fetchone()[0] == len(owners)
        assert db.execute('SELECT count(*) FROM atlas_edges WHERE scene_key=?', (key,)).fetchone()[0] == len(graph['edges'])
    db.close()


def synthetic():
    label = "서울 '역'🏙️ {atlas0} \\'\n\\echo TEXT\r\n.print TEXT\r; SELECT 42; --"
    options = {'title': label, 'escapes': '\\' * 2000, 'nested': [1, None, 2]}
    a = dict(id='a', ownerId='a', kind='object', code='drawing.1', name=label,
             position=[-15.0625, 21, 150], rotation=270, options=options)
    b = dict(a, id='b', ownerId='b', options={}, name='b')
    part = dict(b, id='b/seat', kind='part')
    logical = dict(id='a/tip', ownerId='a', kind='logical', position=None,
                   rotation=None, options=None, version=None, sha256=None)
    edge = dict(a=logical['id'], b=part['id'], type='connected', basis='geometry')
    edges = [edge, edge, dict(edge, a='a'), dict(edge, a='a', b='b', type='adjacent'),
             dict(edge, a='b', b='a'), dict(edge, a='b')]
    # A child before its parent and enough roots to cross an INSERT boundary.
    roots = [dict(b, id=str(i), ownerId=str(i)) for i in range(251)]
    graph = dict(sceneId='shared', schemaVersion='0.1', rendererVersion='0.1',
                 nodes=[logical, part, *roots, a, b], edges=edges)
    data = [dict(key=label, graph=graph), dict(key='other', graph=dict(graph, nodes=[a], edges=[])),
            dict(key='empty', graph=dict(graph, nodes=[], edges=[]))]
    sql = export(data)
    assert '\\echo' not in sql and '\n.print' not in sql
    db = checked_db(sql)
    assert db.execute('SELECT count(*) FROM atlas_scenes').fetchone() == (3,)
    row = db.execute("SELECT name,x_mm,y_mm,z_mm,rotation_deg,options_json FROM atlas_objects WHERE scene_key=? AND node_id='a'", (label,)).fetchone()
    assert row[:5] == (label, -15.0625, 21, 150, 270) and json.loads(row[5]) == options
    assert db.execute("SELECT x_mm,y_mm,z_mm,rotation_deg,options_json,version,sha256 FROM atlas_nodes WHERE kind='logical'").fetchone() == (None,) * 7
    assert db.execute('SELECT count(*) FROM atlas_edges').fetchone() == (5,)
    assert db.execute('SELECT count(*) FROM atlas_links').fetchone() == (3,)
    assert db.execute('SELECT degree,count(*) FROM atlas_degree GROUP BY degree ORDER BY degree').fetchall() == [(0, 252), (1, 2)]
    for statement in [
        'INSERT INTO atlas_nodes SELECT * FROM atlas_nodes LIMIT 1',
        'INSERT INTO atlas_edges SELECT * FROM atlas_edges LIMIT 1',
        "INSERT INTO atlas_edges VALUES ('other','a','b','connected','geometry')",
        "UPDATE atlas_nodes SET owner_id='missing' WHERE kind='part'",
        "UPDATE atlas_nodes SET owner_id='b/seat' WHERE kind='logical'",
        "UPDATE atlas_nodes SET owner_id='b' WHERE node_id='a'",
    ]:
        try:
            db.execute(statement)
        except sqlite3.IntegrityError:
            db.rollback()
        else:
            raise AssertionError(statement)
    # Re-import must stop before modifying any existing snapshots.
    try:
        db.executescript(sql)
    except sqlite3.OperationalError as exc:
        assert 'already exists' in str(exc)
        db.rollback()
    else:
        raise AssertionError('Existing tables were overwritten')
    assert db.execute('SELECT count(*) FROM atlas_edges').fetchone() == (5,)
    db.close()

    broken = []
    for change in [dict(ownerId='missing'), dict(ownerId='b/seat'), dict(id='a'),
                   dict(name='invalid\0'), dict(position=[0, "0); SELECT 42;", 0])]:
        bad = deepcopy(data)
        bad[0]['graph']['nodes'][0].update(change)
        broken.append(bad)
    broken.extend([data + data[:1], [dict(key='test', graph=dict(graph, nodes=[a], edges=[edge]))]])
    subprocess.run(['node', '-e', """
        require('./app/sql.js')
        const assert=require('node:assert/strict')
        for(const data of JSON.parse(require('node:fs').readFileSync(0,'utf8')))
          assert.throws(()=>AtlasSQL.export(data))
    """], cwd=ROOT, input=json.dumps(broken).encode(), check=True)


if __name__ == '__main__':
    fixtures()
    synthetic()
    print('PASS · SQLite · scene keys, object links, degree, safe text, batch inserts, uniqueness and references')
