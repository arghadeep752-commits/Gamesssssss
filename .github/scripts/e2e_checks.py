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

def command(cmd, args, wait=20):
    cid = api('/api/command', {'cmd': cmd, 'args': args})['id']
    end = time.time() + wait
    while time.time() < end:
        r = api('/api/command/' + cid)
        if r.get('done'):
            return r['result']
        time.sleep(1)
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
apps = agent.get('apps') or {}
for a in ('vscode', 'git', '7zip', 'edge'):
    check('app %s' % a, apps.get(a) == 'installed', apps.get(a) or 'missing')
check('agent lists screen sizes', len(agent.get('modes') or []) > 2, ', '.join((agent.get('modes') or [])[:12]))

r = command('resolution', {'w': 1600, 'h': 900})
time.sleep(6)
st = api('/api/status')
scr = (st.get('agent') or {}).get('screen') or {}
check('screen size 1600x900', bool(r and r.get('ok')) and scr.get('w') == 1600, '%s -> %s' % (r, scr))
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

with open(os.path.join(RESULTS, 'checks.txt'), 'w') as f:
    f.write('\n'.join(out) + '\n')
sys.exit(0 if all(l.startswith('PASS') for l in out) else 1)
