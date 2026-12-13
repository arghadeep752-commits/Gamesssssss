#!/usr/bin/env python3
"""Cloud PC e2e, life of the PC after setup.

  stay      Windows keeps running past the one-hour mark. An evaluation copy
            that is not activated turns itself off about an hour after it
            starts, so this proves the online activation worked.
  shutdown  Windows is shut down from inside; the container must start it
            again by itself and the portal must come back (no codespace
            restart, no manual start.sh).

usage: e2e_lifecycle.py RESULTS stay|shutdown
"""
import datetime, json, os, subprocess, sys, time, urllib.request

RESULTS, MODE = sys.argv[1], sys.argv[2]
BASE = 'http://127.0.0.1:8080'
lines = []


def note(msg):
    line = time.strftime('%H:%M:%S  ') + msg
    print(line, flush=True)
    lines.append(line)


def api(path, body=None):
    req = urllib.request.Request(BASE + path, data=None if body is None else json.dumps(body).encode(),
                                 headers={'Content-Type': 'application/json', 'X-CloudPC': '1'},
                                 method='GET' if body is None else 'POST')
    with urllib.request.urlopen(req, timeout=20) as r:
        return json.load(r)


def status():
    try:
        return api('/api/status')
    except Exception as e:
        return {'phase': 'portal-unreachable', 'title': str(e)}


def container():
    out = subprocess.run(['docker', 'inspect', '-f', '{{.RestartCount}}|{{.State.Status}}|{{.State.StartedAt}}',
                          'cloudpc-windows'], capture_output=True, text=True).stdout.strip()
    parts = (out.split('|') + ['', '', ''])[:3]
    return {'restarts': int(parts[0] or 0), 'state': parts[1], 'started': parts[2]}


def finish(ok, summary):
    note(('PASS ' if ok else 'FAIL ') + summary)
    with open(os.path.join(RESULTS, 'lifecycle-%s.txt' % MODE), 'w') as f:
        f.write('\n'.join(lines) + '\n')
    sys.exit(0 if ok else 1)


if MODE == 'stay':
    s = status()
    started = (s.get('setup') or {}).get('started')
    try:
        t0 = datetime.datetime.fromisoformat(started.replace('Z', '+00:00')[:26] + '+00:00' if started else '').timestamp()
    except Exception:
        t0 = time.time()
    until = t0 + 72 * 60
    c0 = container()
    note('Windows first started about %d min ago; watching it until the 72-minute mark (%d min from now)'
         % ((time.time() - t0) / 60, max(0, (until - time.time()) / 60)))
    note('licence now: %s' % json.dumps((s.get('agent') or {}).get('license')))
    bad = 0
    while time.time() < until:
        time.sleep(60)
        s, c = status(), container()
        if c['restarts'] != c0['restarts'] or c['state'] != 'running':
            finish(False, 'Windows turned itself off at %d min (container restarts %d -> %d, %s). Licence: %s'
                   % ((time.time() - t0) / 60, c0['restarts'], c['restarts'], c['state'],
                      json.dumps((s.get('agent') or {}).get('license'))))
        if s.get('phase') != 'ready':
            bad += 1
            note('not ready: %s - %s' % (s.get('phase'), s.get('title')))
    lic = (status().get('agent') or {}).get('license') or {}
    finish(lic.get('status') == 1 and bad <= 2,
           'Windows stayed on for 72 minutes; licence %s' % json.dumps(lic))

elif MODE == 'shutdown':
    c0 = container()
    try:
        r = api('/api/command', {'cmd': 'shutdown', 'args': {}})
        note('asked Windows to shut down: %s' % json.dumps(r))
    except Exception as e:
        finish(False, 'could not send the shutdown command: %s' % e)
    t0 = time.time()
    while time.time() - t0 < 300:
        c = container()
        if c['restarts'] > c0['restarts']:
            note('Windows stopped and the container started it again after %d s' % (time.time() - t0))
            break
        time.sleep(3)
    else:
        finish(False, 'the container did not start Windows again within 5 minutes: %s' % json.dumps(container()))
    last = None
    while time.time() - t0 < 20 * 60:
        s = status()
        line = '%s - %s' % (s.get('phase'), s.get('title'))
        if line != last:
            note(line)
            last = line
        beat = (s.get('agent') or {}).get('time') or 0
        if s.get('phase') == 'ready' and beat > t0 + 5:
            finish(True, 'the PC was back and ready %d s after Windows shut down (agent heartbeat is new)' % (time.time() - t0))
        if s.get('phase') == 'ready' and beat <= t0 + 5:
            note('portal says ready, but the last agent heartbeat is from before the shutdown')
        time.sleep(5)
    finish(False, 'the PC did not get ready again within 20 minutes')
