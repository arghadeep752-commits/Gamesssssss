#!/usr/bin/env python3
"""After setup: exercises the agent through the portal API (screen size,
clipboard, open Unity Hub) and records the results."""
import json, os, subprocess, sys, time, urllib.request

RESULTS = sys.argv[1]
BASE = 'http://127.0.0.1:8080'
out = []

def api(path, body=None):
    req = urllib.request.Request(BASE + path, data=None if body is None else json.dumps(body).encode(),
                                 headers={'Content-Type': 'application/json', 'X-CloudPC': '1'},
                                 method='GET' if body is None else 'POST')
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r)

LATENCY = []


def command(cmd, args, wait=30):
    t0 = time.time()
    cid = api('/api/command', {'cmd': cmd, 'args': args})['id']
    end = t0 + wait
    while time.time() < end:
        r = api('/api/command/' + cid)
        if r.get('done'):
            LATENCY.append((cmd, time.time() - t0))
            return r['result']
        time.sleep(0.25)
    LATENCY.append((cmd, None))
    return None

def shot(tag):
    path = os.path.join(RESULTS, 'shots', 'check-%s.png' % tag)
    subprocess.run([sys.executable, os.path.join(os.path.dirname(__file__), 'vncshot.py'), '127.0.0.1:5900', path], timeout=120)

def check(name, ok, detail=''):
    out.append('%s %s %s' % ('PASS' if ok else 'FAIL', name, detail))
    print(out[-1], flush=True)

st = api('/api/status')
agent = st.get('agent') or {}
setup = st.get('setup') or {}
check('setup finished', setup.get('state') in ('done',), json.dumps(setup.get('steps')))
check('unity editor installed', bool((agent.get('unity') or {}).get('editor')), json.dumps(agent.get('unity')))
check('unity hub installed', bool((agent.get('unity') or {}).get('hub')))
# The agent looks for installed apps every 20 s; setup may have finished
# just now, so give it a moment to notice the last ones.
want = ('vscode', 'git', '7zip', 'edge')
for _ in range(15):
    apps = agent.get('apps') or {}
    if all(apps.get(a) == 'installed' for a in want):
        break
    time.sleep(3)
    agent = api('/api/status').get('agent') or {}
apps = agent.get('apps') or {}
for a in ('vscode', 'git', '7zip', 'edge'):
    check('app %s' % a, apps.get(a) == 'installed', apps.get(a) or 'missing')
check('agent lists screen sizes', len(agent.get('modes') or []) > 2, ', '.join((agent.get('modes') or [])[:12]))

# The agent picks the closest size the display driver offers (1600x900 may not
# be one); the screen must end up at the size it reports.
r = command('resolution', {'w': 1600, 'h': 900})
time.sleep(6)
st = api('/api/status')
scr = (st.get('agent') or {}).get('screen') or {}
msg = str((r or {}).get('message') or '')
want = '%dx%d' % (scr.get('w', 0), scr.get('h', 0))
check('screen size (closest to 1600x900)', bool(r and r.get('ok')) and (want in msg or scr.get('w') == 1600), '%s -> %s' % (r, scr))
shot('1600x900')
r = command('resolution', {'w': 1366, 'h': 768})
time.sleep(4)

r = command('clipboard', {'text': 'Cloud PC clipboard test'})
check('clipboard to Windows', bool(r and r.get('ok')), str(r))

r = command('timezone', {'iana': 'Asia/Kolkata', 'offset': 330})
check('time zone', bool(r and r.get('ok')), str(r))

r = command('open', {'app': 'unityhub'})
check('open Unity Hub', bool(r and r.get('ok')), str(r))
time.sleep(75)
shot('unity-hub')

r = command('open', {'app': 'vscode'})
check('open VS Code', bool(r and r.get('ok')), str(r))
time.sleep(25)
shot('vscode')

slow = [(c, t) for c, t in LATENCY if t is None or t > 8]
check('commands reach Windows quickly', not slow,
      ', '.join('%s %s' % (c, 'no answer' if t is None else '%.1fs' % t) for c, t in LATENCY))

with open(os.path.join(RESULTS, 'checks.txt'), 'w') as f:
    f.write('\n'.join(out) + '\n')
sys.exit(0 if all(l.startswith('PASS') for l in out) else 1)
