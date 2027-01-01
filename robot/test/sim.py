#!/usr/bin/env python3
"""Runs the robot's real firmware in the QEMU ESP32 emulator and talks to it.

The microphone, speaker, screen and button are simulated here, and a stand-in
for the Gemini Live server checks everything the robot sends.

    pio run -d robot -e sim
    QEMU=path/to/qemu-system-xtensa python3 robot/test/sim.py [scenario ...]

Needs numpy, websockets, espeak-ng and openssl.
"""
import asyncio, base64, http.client as http_client, json, os, shutil, socket, ssl, struct, subprocess, sys, tempfile, time, traceback, urllib.parse, wave
import numpy as np, websockets

HERE = os.path.dirname(os.path.abspath(__file__))
BUILD = os.path.join(HERE, "..", ".pio", "build", "sim")
QEMU = os.environ.get("QEMU", "qemu-system-xtensa")
TMP = tempfile.mkdtemp(prefix="robot-sim-")
NAME = "generativelanguage.googleapis.com"
TURN_MS = 20


def flash_image():
    return open(f"{BUILD}/robot-firmware.bin", "rb").read().ljust(4 << 20, b"\xff")


def certificates():
    """A private authority, so the robot's certificate check is really exercised."""
    def run(*a): subprocess.run(["openssl", *a], check=True, cwd=TMP, capture_output=True)
    open(f"{TMP}/ext", "w").write(f"subjectAltName=DNS:{NAME}")
    for who in ("ca", "evil"):
        run("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", f"{who}.key", "-out", f"{who}.crt", "-days", "30", "-subj", f"/CN={who}")
        run("req", "-newkey", "rsa:2048", "-nodes", "-keyout", f"{who}-srv.key", "-out", "srv.csr", "-subj", f"/CN={NAME}")
        run("x509", "-req", "-in", "srv.csr", "-CA", f"{who}.crt", "-CAkey", f"{who}.key", "-CAcreateserial", "-days", "30", "-extfile", "ext", "-out", f"{who}-srv.crt")


def say(text, rate, voice="hi", rms=3000):
    f = tempfile.mktemp(dir=TMP, suffix=".wav")
    subprocess.check_call(["espeak-ng", "-v", voice, "-w", f, text])
    with wave.open(f) as w:
        x, r = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(float), w.getframerate()
    x = np.interp(np.arange(int(len(x) * rate / r)) * r / rate, np.arange(len(x)), x)
    return (x * rms / np.sqrt(np.mean(x[np.abs(x) > 200] ** 2))).clip(-32768, 32767).astype(np.int16)


def similarity(got, want):
    """Best normalised correlation of `want` inside `got`."""
    got, want = got.astype(float), want.astype(float)
    if len(got) < len(want):
        got = np.pad(got, (0, len(want) - len(got)))
    n = len(got) + len(want)
    c = np.fft.irfft(np.fft.rfft(got, n) * np.conj(np.fft.rfft(want, n)), n)[:len(got) - len(want) + 1]
    e = np.cumsum(np.concatenate([[0], got ** 2]))
    i = int(np.argmax(c))
    return c[i] / np.sqrt(max(1, (e[i + len(want)] - e[i])) * np.sum(want ** 2)), i


class AI:
    """Stand-in for the Gemini Live server."""
    def __init__(self, cert="ca"):
        self.sessions, self.turns, self.texts, self.errors = [], [], [], []
        self.pipe_clear = asyncio.Event()
        self.on_setup = None                 # may return (code, reason) to refuse
        self.reply = say("नमस्ते! मैं छोटू हूँ।", 24000)
        self.hold = False                    # never answer
        self.after_reply = None
        self.delay = 0.3
        self.slow_pipe = 0                   # seconds during which an interrupted answer keeps arriving
        self.ws, self.cert, self.n = None, cert, 0

    async def start(self, tls=True):
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(f"{TMP}/{self.cert}-srv.crt", f"{TMP}/{self.cert}-srv.key")
        self.server = await websockets.serve(self.run, "127.0.0.1", 0, ssl=ctx, max_size=None, ping_interval=5, ping_timeout=60)
        return self.server.sockets[0].getsockname()[1]

    async def run(self, ws):
        try:
            await self.session(ws)
        except websockets.ConnectionClosed:
            pass
        except Exception as e:
            self.errors.append(traceback.format_exc())
            raise e

    async def send(self, ws, obj):
        self.n += 1
        t = json.dumps(obj, indent=2 if self.n % 2 else None)  # the real server pretty-prints
        await ws.send(t.encode() if self.n % 3 else t)          # and uses binary frames

    async def session(self, ws):
        assert ws.request.path == "/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent", ws.request.path
        setup = json.loads(await ws.recv())["setup"]
        self.sessions.append({"setup": setup, "key": ws.request.headers.get("x-goog-api-key"), "host": ws.request.headers["host"]})
        bad = self.on_setup and self.on_setup(setup)
        if bad:
            return await ws.close(*bad)
        self.ws = ws
        await self.send(ws, {"setupComplete": {}})
        active, sound = False, []
        answer = None
        async for m in ws:
            m = json.loads(m)
            assert list(m) == ["realtimeInput"], m
            r = m["realtimeInput"]
            if "text" in r:
                self.texts.append(r["text"])
                answer = asyncio.ensure_future(self.answer(ws))
            elif "activityStart" in r:
                assert not active
                active, sound = True, []
                if answer and not answer.done():
                    answer.cancel()
                    asyncio.ensure_future(self.interrupted(ws, self.current))
            elif "activityEnd" in r:
                assert active
                active = False
                self.turns.append(np.concatenate(sound) if sound else np.zeros(0, np.int16))
                answer = asyncio.ensure_future(self.answer(ws))
            else:
                assert active, "audio outside of a turn"
                a = r["audio"]
                assert a["mimeType"] == "audio/pcm;rate=16000"
                sound.append(np.frombuffer(base64.b64decode(a["data"], validate=True), np.int16))

    def audio(self, pcm):
        d = base64.b64encode(pcm.tobytes()).decode()
        return {"serverContent": {"modelTurn": {"parts": [{"inlineData": {"mimeType": "audio/pcm;rate=24000", "data": d}}]}}}

    async def interrupted(self, ws, old):
        for i in range(self.slow_pipe * 10):
            await self.send(ws, self.audio(old[i * 6000:][:6000]))
            await asyncio.sleep(0.1)
        await self.send(ws, {"serverContent": {"interrupted": True}})
        await self.send(ws, {"serverContent": {"turnComplete": True}})
        self.pipe_clear.set()

    async def answer(self, ws):
        if self.hold:
            return
        try:
            self.current = self.reply
            await asyncio.sleep(self.delay)
            if self.slow_pipe and len(self.turns) > 1:
                await self.pipe_clear.wait()  # messages arrive in order
            for i in range(0, len(self.current), 6000):
                await self.send(ws, self.audio(self.current[i:i + 6000]))
                if self.slow_pipe:
                    await asyncio.sleep(0.1)
            await self.send(ws, {"serverContent": {"generationComplete": True}})
            await self.send(ws, {"serverContent": {"turnComplete": True}, "usageMetadata": {"totalTokenCount": 9}})
            await self.send(ws, {"sessionResumptionUpdate": {"newHandle": f"handle-{len(self.sessions)}", "resumable": True}})
            if self.after_reply:
                await self.after_reply(ws)
        except websockets.ConnectionClosed:
            pass


class Robot:
    def __init__(self, no, flash=None):
        self.no, self.sound, self.faces = no, [], []
        self.queue = np.zeros(0, np.int16)
        self.flash = f"{TMP}/flash{no}.bin"
        open(self.flash, "wb").write(flash or flash_image())
        self.w, self.linked = None, asyncio.Event()
        self.rng = np.random.default_rng(no)
        self.proc, self.http = None, 18000 + no

    async def start(self, port, key="AIzaTest", model="", ca="ca"):
        self.config = f"{port}\n{key}\n{model}\n{open(f'{TMP}/{ca}.crt').read() if ca else ''}"
        self.srv = await asyncio.start_server(self.link, "127.0.0.1", 9100 + self.no)
        self.log = open(f"{TMP}/log{self.no}.txt", "wb")
        self.proc = await asyncio.create_subprocess_exec(
            QEMU, "-nographic", "-machine", "esp32", "-drive", f"file={self.flash},if=mtd,format=raw",
            "-nic", f"user,model=open_eth,net=10.0.{self.no}.0/24,hostfwd=tcp:127.0.0.1:{self.http}-:80,hostfwd=udp:127.0.0.1:{self.http}-:53",
            "-global", "driver=timer.esp32.timg,property=wdt_disable,value=true",
            stdin=asyncio.subprocess.DEVNULL, stdout=self.log, stderr=self.log)
        await asyncio.wait_for(self.linked.wait(), 30)

    def frame(self, t, d):
        self.w.write(t + struct.pack("<H", len(d)) + d)

    async def link(self, r, w):
        self.w = w
        self.frame(b"T", b"1798702200")  # 2026-12-31 07:30 UTC, 13:00 in India
        self.frame(b"C", self.config.encode())
        self.linked.set()
        mic = asyncio.ensure_future(self.mic())
        try:
            while True:
                t, n = struct.unpack("<cH", await r.readexactly(3))
                d = await r.readexactly(n)
                if t == b"S":
                    self.sound.append(d)
                elif t == b"F":
                    self.faces.append((time.time(), d))
        except (asyncio.IncompleteReadError, ConnectionError):
            pass
        mic.cancel()

    async def mic(self):
        t = time.time()
        while True:  # 20 ms of sound every 20 ms: what is queued, over quiet room noise
            x, self.queue = self.queue[:320], self.queue[320:]
            x = np.pad(x, (0, 320 - len(x))) + self.rng.normal(0, 25, 320)
            self.frame(b"M", x.clip(-32768, 32767).astype(np.int16).tobytes())
            t += TURN_MS / 1000
            await asyncio.sleep(max(0, t - time.time()))

    def speak(self, pcm): self.queue = np.concatenate([self.queue, pcm])
    def button(self, on): self.frame(b"B", bytes([on]))
    async def press(self, sec=0.2):
        self.button(1)
        await asyncio.sleep(sec)
        self.button(0)

    def heard(self, since=0): return np.frombuffer(b"".join(self.sound[since:]), np.int16)
    def text(self): return open(f"{TMP}/log{self.no}.txt", errors="replace").read()

    def face(self):
        a = np.frombuffer(self.faces[-1][1], np.uint8).reshape(8, 128)
        return np.unpackbits(a[:, None, :], axis=1, bitorder="little").reshape(64, 128)

    async def stop(self):
        if self.proc and self.proc.returncode is None:
            self.proc.kill()
            await self.proc.wait()
        self.srv.close()


async def until(cond, sec, what):
    end = time.time() + sec
    while not cond():
        if time.time() > end:
            raise AssertionError("timed out waiting for " + what)
        await asyncio.sleep(0.05)


QUESTION = say("आज मौसम कैसा है, मुझे बताओ", 16000, rms=1500)


async def ask(r, ai, q=QUESTION, reply=True):
    """One question and answer, checked in both directions."""
    n, mark = len(ai.turns), len(r.sound)
    r.speak(q)
    await until(lambda: len(ai.turns) > n, len(q) / 16000 + 12, "the question to arrive")
    s, at = similarity(ai.turns[-1], q)
    assert s > 0.9, f"question damaged: similarity {s:.2f}"
    assert at < 16000, "too much silence before the question"
    if reply:
        want = ai.reply
        await until(lambda: np.any(r.heard(mark)) and not np.any(np.frombuffer(b"".join(r.sound[-60:]), np.int16)), len(want) / 24000 + 12, "the answer to finish")
        s, _ = similarity(r.heard(mark), want)
        assert s > 0.97, f"answer damaged: similarity {s:.2f}"
        await asyncio.sleep(0.6)


async def boot(no, ai, **kw):
    r = Robot(no)
    await r.start(await ai.start(), **kw)
    return r


async def greeted(r, ai):
    await until(lambda: ai.texts, 25, "the greeting request")
    await until(lambda: np.any(r.heard()) and not np.any(np.frombuffer(b"".join(r.sound[-60:]), np.int16)), 15, "the greeting")
    await asyncio.sleep(0.6)


async def conversation(no):
    ai = AI()
    r = await boot(no, ai)
    try:
        await greeted(r, ai)
        s, _ = similarity(r.heard(), ai.reply)
        assert s > 0.97, f"greeting damaged {s:.2f}"
        se = ai.sessions[0]
        assert se["key"] == "AIzaTest" and se["host"] == NAME and se["setup"]["model"] == "models/gemini-4-live", se
        assert se["setup"]["generationConfig"]["speechConfig"]["languageCode"] == "hi-IN"
        assert "Thursday 31 December 2026, 13:0" in json.dumps(se["setup"]), se["setup"]
        for _ in range(2):
            await ask(r, ai)
        ai.reply = np.concatenate([say("एक बार की बात है, एक जंगल में एक शेर रहता था। " * 5, 24000)])  # far more than fits in memory
        await ask(r, ai)
        assert len(ai.sessions) == 1 and len(ai.turns) == 3, (len(ai.sessions), len(ai.turns))  # never heard itself
        assert not ai.errors, ai.errors
        return f"{len(ai.reply) / 24000:.0f} s answer played intact; " + r.text().split("AI ready")[1].split("\n")[0].strip()
    finally:
        await r.stop()


async def sleep_and_resume(no):
    """The server drops an idle robot; the next question reconnects and continues the conversation."""
    ai = AI()
    r = await boot(no, ai)
    try:
        await greeted(r, ai)
        await ai.ws.close(1008, "Session closed due to client inactivity.")
        await asyncio.sleep(2)
        assert len(ai.sessions) == 1, "should rest until somebody talks"
        await ask(r, ai)
        assert ai.sessions[1]["setup"]["sessionResumption"] == {"handle": "handle-1"}
        # now the old conversation has expired on the server
        ai.on_setup = lambda s: (1008, "session not found") if s["sessionResumption"] else None
        await ai.ws.close(1001, "bye")
        await asyncio.sleep(1)
        await ask(r, ai)
        assert ai.sessions[-1]["setup"]["sessionResumption"] == {}
        ai.on_setup = None
        async def going(ws): await ai.send(ws, {"goAway": {"timeLeft": "5s"}})
        ai.after_reply = going
        n = len(ai.sessions)
        await ask(r, ai)
        ai.after_reply = None
        await ask(r, ai)
        assert len(ai.sessions) == n + 1
        assert not ai.errors, ai.errors
    finally:
        await r.stop()


async def refusals(no):
    """Wrong key, retired model, unsupported voice."""
    ai = AI()
    ai.on_setup = lambda s: (1007, "API key not valid. Please pass a valid API key.")
    r = await boot(no, ai)
    try:
        await until(lambda: "API key galat" in r.text(), 25, "the key error")
        await asyncio.sleep(5)
        assert len(ai.sessions) == 1, "must not hammer the server"
    finally:
        await r.stop()
    ai = AI()
    def picky(s):
        if s["model"] == "models/gemini-4-live":
            return 1008, "models/gemini-4-live is not found for API version v1beta, or is not supported for bidiGenerateContent."
        if "speechConfig" in s["generationConfig"]:
            return 1007, "Unsupported voice"
    ai.on_setup = picky
    r = await boot(no, ai)
    try:
        await greeted(r, ai)
        assert ai.sessions[-1]["setup"]["model"] == "models/gemini-live-1"
        await ask(r, ai)
    finally:
        await r.stop()


LONG = None  # a long answer, much of which is still on its way when it gets interrupted


async def second_thought(no):
    """The user goes on talking just as the answer begins: only the second answer may be heard."""
    ai = AI()
    r = await boot(no, ai)
    try:
        await greeted(r, ai)
        short, ai.reply, ai.slow_pipe, ai.delay = ai.reply, LONG, 5, 0.7
        mark = len(r.sound)
        r.speak(np.concatenate([QUESTION, np.zeros(16000 * 9 // 10, np.int16), QUESTION]))
        await until(lambda: len(ai.turns) == 1, 20, "the first half")
        await asyncio.sleep(0.1)  # by now the long answer has been chosen
        ai.reply = short
        await until(lambda: len(ai.turns) == 2, 20, "the second half")
        await until(lambda: np.count_nonzero(r.heard(mark)) > 0.9 * np.count_nonzero(short), 20, "the answer")
        await asyncio.sleep(2)
        s, _ = similarity(r.heard(mark), short)
        extra = np.count_nonzero(r.heard(mark)) / np.count_nonzero(short)
        assert s > 0.97 and extra < 1.1, f"similarity {s:.2f}, {extra:.1f} times as much sound"
        assert not ai.errors, ai.errors
    finally:
        await r.stop()


async def network_loss(no):
    """The network goes away in the middle of an answer and comes back."""
    ai = AI()
    r = await boot(no, ai)
    try:
        await greeted(r, ai)
        short, ai.reply = ai.reply, LONG
        mark = len(r.sound)
        r.speak(QUESTION)
        await until(lambda: np.any(r.heard(mark)), 15, "the answer to start")
        r.frame(b"N", b"\1")
        await asyncio.sleep(8)
        r.frame(b"N", b"\0")
        ai.reply = short
        await asyncio.sleep(1)
        await ask(r, ai)
        assert not ai.errors, ai.errors
    finally:
        await r.stop()


async def button(no):
    """A short press stops a long answer; another one mutes the microphone."""
    ai = AI()
    r = await boot(no, ai)
    try:
        await greeted(r, ai)
        short, ai.reply, ai.slow_pipe = ai.reply, LONG, 6
        mark = len(r.sound)
        r.speak(QUESTION)
        await until(lambda: np.count_nonzero(r.heard(mark)) > 24000, 15, "the answer to start")
        await r.press()
        await asyncio.sleep(1)
        assert not np.any(np.frombuffer(b"".join(r.sound[-40:]), np.int16)), "still talking after the button"
        # Part of the old answer is still on its way. It must not be heard again.
        ai.reply = short
        mark = len(r.sound)
        await ask(r, ai)
        extra = np.count_nonzero(r.heard(mark)) / np.count_nonzero(short)
        assert extra < 1.1, f"heard {extra:.1f} times as much as the new answer"
        ai.slow_pipe = 0
        n = len(ai.turns)
        await r.press()
        await asyncio.sleep(0.5)
        r.speak(QUESTION)
        await asyncio.sleep(len(QUESTION) / 16000 + 2)
        assert len(ai.turns) == n, "listened while muted"
        await r.press()
        await asyncio.sleep(0.5)
        await ask(r, ai)
        assert not ai.errors, ai.errors
    finally:
        await r.stop()


async def no_answer(no):
    """The server stays silent: say so, then carry on."""
    ai = AI()
    r = await boot(no, ai)
    try:
        await greeted(r, ai)
        ai.hold = True
        await ask(r, ai, reply=False)
        await until(lambda: "Jawab nahi aaya" in r.text(), 20, "the no-answer message")
        ai.hold = False
        await asyncio.sleep(1)
        await ask(r, ai)
        assert not ai.errors, ai.errors
    finally:
        await r.stop()


async def impostor(no):
    """A server with somebody else's certificate must never receive the key."""
    ai = AI("evil")
    r = await boot(no, ai)
    try:
        await until(lambda: "Internet nahi" in r.text(), 25, "the refusal")
        assert not ai.sessions
    finally:
        await r.stop()


def http(no, path, data=None, timeout=60):
    """(status, headers, body) without following redirects."""
    c = http_client.HTTPConnection("127.0.0.1", 18000 + no, timeout=timeout)
    c.request("POST" if data is not None else "GET", path, data)
    r = c.getresponse()
    return r.status, dict(r.getheaders()), r.read()


async def setup_page(no):
    """First start: fill in the form, restart, talk, and open the page again."""
    ai = AI()
    r = await boot(no, ai, key="")
    web = lambda *a: asyncio.to_thread(http, no, *a)
    try:
        await until(lambda: "setup page ready" in r.text(), 25, "the setup page")
        st, _, body = await web("/")
        assert st == 200 and body == open(f"{HERE}/../src/page.html", "rb").read(), (st, len(body))
        st, h, _ = await web("/generate_204")
        assert st == 302 and h["Location"] == "http://192.168.4.1/", h
        def lookup():
            s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            s.settimeout(5)
            s.sendto(b"\x12\x34\1\0\0\1\0\0\0\0\0\0\7android\3com\0\0\1\0\1", ("127.0.0.1", r.http))
            return s.recv(512)
        a = await asyncio.to_thread(lookup)
        assert a[:2] == b"\x12\x34" and a[-4:] == bytes([192, 168, 4, 1]), a
        state = json.loads((await web("/state"))[2])
        assert [n["s"] for n in state["nets"]] == ['Ghar ka "WiFi" & co', "<b>Cafe</b>"] and not state["hasKey"], state

        form = {"ssid": 'Ghar ka "WiFi" & co', "pass": "p&ss=wörd+1%", "key": " AIzaFromForm\n", "name": "Mötu \"5\"", "volume": "80", "tz": "330", "voice": "Kore", "lang": "hi-IN", "model": ""}
        post = lambda **k: web("/save", urllib.parse.urlencode({**form, **k}).encode())
        for bad in ({"key": ""}, {"pass": "short"}, {"ssid": ""}):
            assert (await post(**bad))[0] == 400, bad
        assert (await web("/save", b"x" * 5000))[0] == 400
        assert (await web("/update", b"hello, not firmware" * 999))[0] == 400
        assert (await post())[0] == 200
        await greeted(r, ai)
        s = ai.sessions[0]
        assert s["key"] == "AIzaFromForm" and "Mötu \"5\"" in json.dumps(s["setup"], ensure_ascii=False).replace('\\\\"', '"').replace('\\"', '"'), s
        assert s["setup"]["generationConfig"]["speechConfig"]["voiceConfig"]["prebuiltVoiceConfig"]["voiceName"] == "Kore"

        # hold BOOT: the page opens again, remembers the settings and never shows the key
        await r.press(3.6)
        await until(lambda: r.text().count("setup page ready") == 2, 25, "the setup page again")
        body = (await web("/state"))[2]
        state = json.loads(body)
        assert state["hasKey"] and state["ssid"] == form["ssid"] and state["volume"] == 80 and b"AIza" not in body and b"rd+1" not in body, state

        assert not ai.errors, ai.errors
    finally:
        await r.stop()


async def update(no):
    """New software through the setup page."""
    ai = AI()
    r = await boot(no, ai, key="AIzaFromForm")
    web = lambda *a: asyncio.to_thread(http, no, *a)
    try:
        await greeted(r, ai)
        await r.press(3.6)
        await until(lambda: "setup page ready" in r.text(), 25, "the setup page")
        # the full firmware file, as used for the very first upload
        n = len(ai.texts)
        damaged = bytearray(flash_image()[:0x10000 + 300000])
        assert (await web("/update", bytes(damaged)))[0] == 400, "accepted half a file"
        full = open(f"{BUILD}/robot-firmware.bin", "rb").read()
        st, _, body = await web("/update", full)
        assert st == 200, body
        await until(lambda: "Loaded app from partition at offset 0x200000" in r.text(), 20, "the new software")
        await until(lambda: len(ai.texts) > n, 25, "the greeting of the new software")
        assert ai.sessions[-1]["key"] == "AIzaFromForm"
        assert not ai.errors, ai.errors
    finally:
        await r.stop()


SCENARIOS = [conversation, sleep_and_resume, refusals, button, second_thought, network_loss, no_answer, impostor, setup_page, update]


async def main():
    global LONG
    certificates()
    LONG = say("एक दो तीन चार पाँच छह सात आठ नौ दस। " * 12, 24000)
    names = {s.__name__: s for s in SCENARIOS}
    todo = [names[n] for n in sys.argv[1:]] or SCENARIOS  # naming one several times runs it several times
    slots = asyncio.Semaphore(max(1, os.cpu_count() or 1))
    failed = 0

    async def one(i, s):
        nonlocal failed
        await slots.acquire()
        t = time.time()
        try:
            note = await s(10 + i)
            print(f"PASS {s.__name__} ({time.time() - t:.0f} s) {note or ''}", flush=True)
        except Exception as e:
            failed += 1
            where = [f"{f.name}:{f.lineno}" for f in traceback.extract_tb(e.__traceback__)][1:]
            print(f"FAIL {s.__name__} after {time.time() - t:.0f} s: {type(e).__name__}: {e}\n  at {' > '.join(where)}\n  log: {TMP}/log{10 + i}.txt", flush=True)
            if not isinstance(e, AssertionError):
                traceback.print_exc()
        finally:
            slots.release()
    await asyncio.gather(*(one(i, s) for i, s in enumerate(todo)))
    if os.environ.get("KEEP"):
        print("logs in", TMP)
    elif not failed:
        shutil.rmtree(TMP)
    sys.exit(failed)


if __name__ == "__main__":
    asyncio.run(main())
