"""python3 -B tools/run_browser_tests.py [filter…] [--jobs=N]
Builds the web and the offline version, then runs every tools/test_*.py in its own process, several at a time,
and lists the failures with the end of their output. A test that failed runs once more on its own at the end,
because a busy computer can stretch the time between two events; such a test is named, not hidden."""
import os, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LIMIT = 8 * 60
args = sys.argv[1:]
jobs = next((int(a[7:]) for a in args if a.startswith('--jobs=')), max(1, min(6, (os.cpu_count() or 2) // 2)))
filters = [a for a in args if not a.startswith('--')]
tests = [p.name for p in sorted((ROOT / 'tools').glob('test_*.py')) if not filters or any(f in p.name for f in filters)]
if not tests:
    sys.exit('No tests match ' + ' '.join(filters))
env = dict(os.environ, PYTHONDONTWRITEBYTECODE='1')


def run(name):
    start = time.time()
    try:
        r = subprocess.run([sys.executable, '-B', 'tools/' + name], cwd=ROOT, env=env, text=True, timeout=LIMIT,
                           stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        ok, text = r.returncode == 0, r.stdout
    except subprocess.TimeoutExpired as error:
        ok, text = False, f'no end after {LIMIT} s\n' + str(error.stdout or '')
    print('ok  ' if ok else 'FAIL', name, f'{time.time() - start:.0f}s', flush=True)
    return name, ok, text


for command in (['node', 'tools/build-web.mjs'], [sys.executable, '-B', 'tools/portable.py']):
    if subprocess.run(command, cwd=ROOT, env=env, stdout=subprocess.DEVNULL).returncode:
        sys.exit('Build failed: ' + ' '.join(command[1:]))
with ThreadPoolExecutor(jobs) as pool:
    results = list(pool.map(run, tests))
failed = []
for name, ok, text in results:
    if ok:
        continue
    print('\n'.join(text.strip().splitlines()[-6:]))
    print('--- again, alone:', name, flush=True)
    again = run(name)
    if again[1]:
        print('passed on the second try:', name)
    else:
        failed.append(name)
        print('\n'.join(again[2].strip().splitlines()[-25:]))
print(f'{len(tests) - len(failed)} passed, {len(failed)} failed' + (': ' + ', '.join(failed) if failed else ''))
sys.exit(bool(failed))
