"""Run python3 -B tools/test_postgres.py with Node and local PostgreSQL server tools.

A new cluster uses a private Unix socket and no TCP listener. The test needs
neither a running service nor database credentials.
"""
from contextlib import contextmanager
from pathlib import Path
from shutil import which
import subprocess
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]


@contextmanager
def private_postgres():
    initdb = which('initdb')
    if not initdb:
        raise SystemExit('Put the PostgreSQL server bin directory on PATH (initdb, pg_ctl, postgres, psql).')
    bindir = Path(initdb).resolve().parent
    with TemporaryDirectory(prefix='atlas-pg-', dir='/tmp') as tmp:
        # Keep paths short for Unix sockets, with a private directory even
        # when another local server uses exactly the same port number.
        home = Path(tmp).resolve()
        data = home / 'data'
        user, port = 'atlas_smoke', '55432'
        env = {'HOME': str(home), 'TMPDIR': str(home), 'LC_ALL': 'C',
               'PGCLIENTENCODING': 'UTF8', 'PATH': f'{bindir}:/usr/bin:/bin'}

        def run(name, *args, sql=None):
            return subprocess.run([bindir / name, *args], check=True, cwd=home, env=env,
                                  input=sql, encoding='utf-8', stdout=subprocess.PIPE).stdout.strip()

        def run_sql(sql):
            return run('psql', '-X', '-w', '-qAt', '-v', 'ON_ERROR_STOP=1',
                       '-h', home, '-p', port, '-U', user, '-d', 'postgres', sql=sql)

        run('initdb', '-D', data, '-U', user, '--no-locale', '-E', 'UTF8', '--no-sync',
            '--auth-local=trust', '--auth-host=reject')
        try:
            options = f"-h '' -k {home} -p {port} -c unix_socket_permissions=0700"
            run('pg_ctl', '-D', data, '-l', home / 'server.log', '-o', options, '-w', 'start')
            if run_sql("SELECT current_setting('listen_addresses')='' AND inet_server_addr() IS NULL;") != 't':
                raise RuntimeError('Expected a private Unix socket with TCP disabled')
            if Path(run_sql('SHOW data_directory;')).resolve() != data:
                raise RuntimeError('Unexpected cluster directory')
            yield run_sql
        finally:
            if (data / 'postmaster.pid').exists():
                run('pg_ctl', '-D', data, '-m', 'fast', '-w', 'stop')


def check(run_sql):
    assert run_sql('SELECT count(*) FROM atlas_scenes;') == '2'
    counts = run_sql('SELECT scene_key, count(*) FROM atlas_objects GROUP BY scene_key ORDER BY scene_key;')
    assert counts.splitlines() == ['layers|14', 'station|32'], counts
    # Raw relations can address generated child parts. Collapsed links must
    # instead address the owning placements, always within the same snapshot.
    for edges, nodes in [('atlas_edges', 'atlas_nodes'), ('atlas_links', 'atlas_objects')]:
        dangling = run_sql(f"""
            SELECT count(*) FROM {edges} e
            LEFT JOIN {nodes} a ON a.scene_key=e.scene_key AND a.node_id=e.source_id
            LEFT JOIN {nodes} b ON b.scene_key=e.scene_key AND b.node_id=e.target_id
            WHERE a.node_id IS NULL OR b.node_id IS NULL;
        """)
        assert dangling == '0', (edges, dangling)
    links = int(run_sql('SELECT count(*) FROM atlas_links;'))
    degree = run_sql('SELECT count(*), count(*) FILTER (WHERE degree > 0) FROM atlas_degree;')
    total, linked = map(int, degree.split('|'))
    assert links > 0 and total == 46 and 0 < linked <= total, (links, degree)
    return f'{links} links, {linked}/{total} objects with neighbours, no dangling references'


if __name__ == '__main__':
    sql = subprocess.check_output(['node', 'tools/analyze.mjs', 'scenes/station.json', 'scenes/layers.json'],
                                  cwd=ROOT, encoding='utf-8')
    with private_postgres() as run_sql:
        run_sql(sql)
        result = check(run_sql)
    print(f'PASS · isolated PostgreSQL · 2 scenes, {result}')
