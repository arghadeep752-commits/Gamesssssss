#!/usr/bin/env python3
"""Cloud PC e2e: the Windows agent updates itself from the portal.

Raises the version in the agent.ps1 the portal serves (the bind-mounted
repo), then waits for the agent in Windows to download it, check it,
restart itself and answer a command again over the portal link.
usage: e2e_update.py RESULTS
"""
import json, os, re, sys, time, urllib.request

RESULTS = sys.argv[1]
BASE = 'http://127.0.0.1:8080'
AGENT = os.path.join(os.environ.get('GITHUB_WORKSPACE', '.'), 'cloudpc', 'oem', 'agent.ps1')
lines = []


def note(msg):
    line = time.strftime('%H:%M:%S  ') + msg
    print(line, flush=True)
    lines.append(line)


def finish(ok, summary):
    note(('PASS ' if ok else 'FAIL ') + summary)
    with open(os.path.join(RESULTS, 'update.txt'), 'w') as f:
        f.write('\n'.join(lines) + '\n')
    sys.exit(0 if ok else 1)


def api(path, body=None):
    req = urllib.request.Request(BASE + path, data=None if body is None else json.dumps(body).encode(),
                                 headers={'Content-Type': 'application/json', 'X-CloudPC': '1'},
                                 method='GET' if body is None else 'POST')
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r)


src = open(AGENT, 'rb').read()
m = re.search(rb"\$AgentVersion = '([0-9.]+)'", src)
if not m:
    finish(False, 'no $AgentVersion in agent.ps1')
old = m.group(1).decode()
new = old + '.1'
open(AGENT, 'wb').write(src.replace(m.group(0), ("$AgentVersion = '%s'" % new).encode()))
note('the portal now offers agent %s (Windows runs %s)' % (new, (api('/api/status').get('agent') or {}).get('version')))

t0 = time.time()
while time.time() - t0 < 10 * 60:
    a = api('/api/status').get('agent') or {}
    if a.get('version') == new and a.get('alive'):
        note('Windows runs agent %s after %d s' % (new, time.time() - t0))
        break
    time.sleep(5)
else:
    finish(False, 'the agent did not update within 10 minutes (still %s)' % (api('/api/status').get('agent') or {}).get('version'))

t1 = time.time()
cid = api('/api/command', {'cmd': 'clipboard', 'args': {'text': 'after the update'}})['id']
while time.time() - t1 < 30:
    r = api('/api/command/' + cid)
    if r.get('done'):
        finish(bool((r.get('result') or {}).get('ok')), 'agent %s updated itself and answered a command in %.1f s' % (new, time.time() - t1))
    time.sleep(0.5)
finish(False, 'the updated agent did not answer a command within 30 s')
