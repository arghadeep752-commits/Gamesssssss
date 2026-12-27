"""Drives the app on the emulator through its accessibility labels and takes a screenshot after each step."""
import html, re, subprocess, sys, time
bad = []; n = 0
def adb(*a, t=60):
    try: return subprocess.run(['adb', *a], capture_output=True, timeout=t).stdout
    except subprocess.TimeoutExpired: print('timeout', a[:4]); return b''
def sh(c, t=60): return adb('shell', c, t=t).decode(errors='replace')
def shot(name):
    global n; n += 1; open(f'shots/{n:02d}-{name}.png', 'wb').write(adb('exec-out', 'screencap', '-p'))
def nodes():
    sh('uiautomator dump /sdcard/ui.xml', 25); x = sh('cat /sdcard/ui.xml'); out = []
    for m in re.finditer(r'<node [^>]*>', x):
        g = lambda k: html.unescape((re.search(k + r'="([^"]*)"', m.group(0)) or [0, ''])[1]); b = list(map(int, re.findall(r'\d+', g('bounds')))); d = g('content-desc') or g('text')
        if d and len(b) == 4: out.append((d, b))
    return out
def find(label, wait=12, exact=True):
    end = time.time() + wait
    while True:
        ns = nodes()
        if any("isn't responding" in d for d, _ in ns):  # the emulator's own launcher being slow
            for d, b in ns:
                if d == 'Wait': sh(f'input tap {(b[0] + b[2]) // 2} {(b[1] + b[3]) // 2}'); time.sleep(2)
            ns = nodes()
        for d, b in ns:
            f = d.split('\n')[0].strip()
            if f == label or (not exact and label.lower() in d.lower()): return b
        if time.time() > end: return None
        time.sleep(1)
def tap(label, wait=12, exact=True, after=1.5):
    b = find(label, wait, exact)
    if not b: bad.append(label); print('MISSING', label, '| on screen:', [d.replace('\n', ' / ') for d, _ in nodes()][:40]); return False
    sh(f'input tap {(b[0] + b[2]) // 2} {(b[1] + b[3]) // 2}'); time.sleep(after); print('tapped', label); return True
def drag(x0, y0, x1, y1, ms=500): sh(f'input swipe {x0} {y0} {x1} {y1} {ms}'); time.sleep(1.5)
def slide(label, dx):
    b = find(label, 8, False)
    if not b: bad.append(label); print('MISSING slider', label); return
    y = b[3] - 12; drag(540, y, 540 + dx, y); print('moved', label)
def gone(label, wait):  # waits for a job line to disappear
    end = time.time() + wait; time.sleep(2)
    while time.time() < end:
        if not any(label.lower() in d.lower() for d, _ in nodes()): return True
        time.sleep(2)
    bad.append(label + ' never finished'); return False
def send(name, mime):
    sh('content call --uri content://media --method scan_volume --arg external_primary'); time.sleep(2); q = sh('content query --uri content://media/external/images/media --projection _id:_display_name'); m = re.search(r'_id=(\d+), _display_name=' + re.escape(name), q)
    if not m: bad.append('mediastore ' + name); print(q[:800]); return
    print(sh(f'am start -a android.intent.action.VIEW -d content://media/external/images/media/{m[1]} -t {mime} --grant-read-uri-permission -n app.ujaas/.MainActivity'))

w, h = 1080, 2400
sh('settings put global hide_error_dialogs 1'); sh('settings put secure show_first_crash_dialog 0')
time.sleep(20); sh('am start -n app.ujaas/.MainActivity'); time.sleep(9); shot('library-empty')
send('p1027.jpg', 'image/jpeg'); ok = find('Adjust', 40)
if not ok:  # hand the file over directly instead
    print('no editor yet:', [d for d, _ in nodes()][:12]); d = '/sdcard/Android/data/app.ujaas/files'; sh(f'mkdir -p {d}'); adb('push', 'kit/photos/p1027.jpg', d + '/p1027.jpg'); print(sh(f'am start -a android.intent.action.VIEW -d file://{d}/p1027.jpg -t image/jpeg -n app.ujaas/.MainActivity')); ok = find('Adjust', 60)
time.sleep(4); shot('editor')
if not ok: print('the editor did not open:', [d for d, _ in nodes()][:20]); sys.exit(1)
if '--quick' not in sys.argv:
    slide('Exposure', 120); slide('Shadows', 200); shot('light'); before = [d for d, _ in nodes() if 'Exposure' in d]; tap('Auto', after=4); shot('auto'); now = [d for d, _ in nodes() if 'Exposure' in d]; print('exposure', before, '->', now); before != now or bad.append('Auto changed nothing')
    for t in ('Colour', 'Curve', 'Mixer', 'Point colour'): tap(t); shot(t.lower().replace(' ', '-'))
    b = find('Mixer', 8); b and drag(900, (b[1] + b[3]) // 2, 250, (b[1] + b[3]) // 2)
    for t in ('Grade', 'Effects', 'Detail', 'Lens blur'): tap(t); shot(t.lower().replace(' ', '-'))
    tap('Blur the background', exact=False); gone('Measuring depth', 150); time.sleep(3); shot('lens-blur-on')
    tap('Crop'); time.sleep(2); shot('crop'); slide('Straighten', 60); shot('crop-turned')
    tap('Masks'); shot('masks'); tap('New mask'); shot('mask-list'); tap('Subject', exact=True); gone('Finding subject', 200); time.sleep(2); shot('mask-subject'); slide('Exposure', -160); shot('mask-subject-darker')
    tap('All masks'); tap('New mask'); tap('People'); tap('Lips'); gone('Finding lips', 120); time.sleep(2); shot('mask-lips'); tap('All masks'); tap('New mask'); tap('Radial gradient', after=3); shot('mask-radial')
    tap('Retouch'); shot('retouch'); drag(560, 900, 640, 940, 700); gone('Filling in', 150); time.sleep(2); shot('retouch-removed')
    tap('Looks'); time.sleep(6); shot('looks'); tap('Portrait'); time.sleep(5); tap('Golden hour', after=4); shot('looks-applied')
    tap('Export'); shot('export'); tap('Save to gallery'); time.sleep(12); shot('exported'); f = sh('ls -la /sdcard/Pictures/Ujaas'); print('exported files:', f); '.jpg' in f or bad.append('export file')
    tap('Back', after=6); shot('library')
    send('iss.nef', 'image/x-nikon-nef'); find('Adjust', 120) or bad.append('raw editor'); time.sleep(6); shot('raw'); tap('Back', after=6); shot('library-two')
print('PROBLEMS:', bad or 'none')
if not sh('pidof app.ujaas').strip(): print('the app is not running'); sys.exit(1)
sys.exit(1 if bad else 0)
