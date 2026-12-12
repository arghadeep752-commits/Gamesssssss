#!/usr/bin/env python3
"""Waits for the Cloud PC to finish its first-start setup, printing progress
and saving a screenshot of the Windows screen every few minutes.
usage: e2e_wait.py RESULTS_DIR MAX_MINUTES [ready-only]"""
import json, os, subprocess, sys, time, urllib.request

RESULTS = sys.argv[1]
MAX_MIN = float(sys.argv[2])
QUICK = len(sys.argv) > 3 and sys.argv[3] == 'ready-only'
SHOTS = os.path.join(RESULTS, 'shots')
os.makedirs(SHOTS, exist_ok=True)

def status():
    try:
        with urllib.request.urlopen('http://127.0.0.1:8080/api/status', timeout=15) as r:
            s = json.load(r)
            s['_via'] = 'port'
            return s
    except Exception as e:
        err = str(e)
    try:  # the published port failed: ask from inside the container
        out = subprocess.run(['docker', 'exec', 'cloudpc-windows', 'curl', '-s', '--max-time', '10',
                              'http://127.0.0.1:8080/api/status'], capture_output=True, text=True, timeout=30).stdout
        s = json.loads(out)
        s['_via'] = 'inside (published port failed: %s)' % err[:80]
        return s
    except Exception:
        pass
    return {'phase': 'portal-unreachable', 'title': err, 'detail': '', 'progress': None, '_via': 'none'}

def shot(tag):
    path = os.path.join(SHOTS, '%s-%s.png' % (time.strftime('%H%M%S'), tag))
    r = subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), 'vncshot.py'), '127.0.0.1:5900', path],
                       capture_output=True, text=True, timeout=120)
    print('   screenshot:', (r.stdout or r.stderr).strip()[:200], flush=True)

start = time.time()
last = None
last_shot = 0
timeline = []
while True:
    s = status()
    mins = (time.time() - start) / 60
    line = '%6.1f min  %-12s %s - %s%s  [via %s]' % (mins, s.get('phase'), s.get('title'), s.get('detail'),
                                           '' if s.get('progress') is None else ' (%d%%)' % round(s['progress'] * 100),
                                           s.get('_via'))
    if line[12:] != (last or '')[12:]:
        print(line, flush=True)
        timeline.append(line)
        last = line
    phase = s.get('phase')
    windows_up = (s.get('windows') or {}).get('running')
    if windows_up and time.time() - last_shot > (120 if QUICK else 300):
        shot(phase or 'unknown')
        last_shot = time.time()
    setup_state = ((s.get('setup') or {}).get('state') or '')
    if phase == 'ready' and (QUICK or setup_state in ('done', 'error')):
        print('READY after %.1f min (setup: %s)' % (mins, setup_state), flush=True)
        shot('ready')
        break
    if phase == 'error':
        print('ERROR: %s' % s.get('error'), flush=True)
        break
    if mins > MAX_MIN:
        print('TIMEOUT after %.1f min' % mins, flush=True)
        break
    time.sleep(30)

with open(os.path.join(RESULTS, 'timeline%s.txt' % ('-restart' if QUICK else '')), 'w') as f:
    f.write('\n'.join(timeline) + '\n')
with open(os.path.join(RESULTS, 'status%s.json' % ('-restart' if QUICK else '')), 'w') as f:
    json.dump(status(), f, indent=2)
s = status()
ok = s.get('phase') == 'ready'
sys.exit(0 if ok else 1)
