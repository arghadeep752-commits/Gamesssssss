#!/usr/bin/env python3
"""Tests for the robot's portable code. Needs gcc, numpy, websockets and espeak-ng.

Run: python3 robot/test/test_core.py
"""
import asyncio, base64, ctypes as C, json, os, random, subprocess, sys, tempfile, threading, unittest, wave
import numpy as np, websockets

HERE = os.path.dirname(os.path.abspath(__file__))
CORE = os.path.join(HERE, "..", "components", "core")
TMP = tempfile.mkdtemp()
so = os.path.join(TMP, "core.so")
subprocess.check_call(["gcc", "-shared", "-fPIC", "-O1", "-g", "-Wall", "-Wextra", "-Werror", "-fsanitize=undefined",
                       "-fno-sanitize-recover=all", "-I", os.path.join(CORE, "include"), "-o", so, os.path.join(HERE, "shim.c")]
                      + [os.path.join(CORE, f) for f in sorted(os.listdir(CORE)) if f.endswith(".c")] + ["-lm"])
L = C.CDLL(so)


def msg(text, step=1 << 20):
    d = text.encode() if isinstance(text, str) else text
    pcm, log = np.zeros(len(d) + 64, np.int16), C.create_string_buffer(65536)
    n = L.t_msg(d, len(d), step, pcm.ctypes.data_as(C.c_void_p), log)
    return n, pcm[:max(n, 0)], log.value.decode().splitlines()


def audio(pcm):
    return {"inlineData": {"mimeType": "audio/pcm;rate=24000", "data": base64.b64encode(pcm.tobytes()).decode()}}


class Messages(unittest.TestCase):
    def test_audio_any_split(self):
        rng = np.random.default_rng(1)
        a, b = (rng.integers(-32768, 32767, n, np.int16) for n in (4801, 333))
        m = json.dumps({"serverContent": {"modelTurn": {"role": "model", "parts": [audio(a), {"text": "x"}, audio(b)]},
                                          "turnComplete": True}, "usageMetadata": {"totalTokenCount": 5, "x": [1, [2, {"data": "zz"}], None]}})
        for s in (1, 2, 3, 7, 127, 128, 129, 1000, 1 << 20):
            for text in (m, m.replace("/", "\\/"), m.replace("=", "\\u003d"), json.dumps(json.loads(m), indent=2)):
                n, pcm, log = msg(text, s)
                self.assertTrue(np.array_equal(pcm, np.concatenate([a, b])), s)
                self.assertEqual(log, [f"TURN_DONE@{len(a) + len(b)}"])

    def test_key_order(self):
        pcm = np.arange(50, dtype=np.int16)
        m = {"serverContent": {"turnComplete": True, "modelTurn": {"parts": [audio(pcm)]}}}
        self.assertEqual(msg(json.dumps(m))[2], ["TURN_DONE@0"])

    def test_events(self):
        for m, want in [({"setupComplete": {}}, ["READY@0"]),
                        ({"setupComplete": {"sessionId": "a"}}, ["READY@0"]),
                        ({"goAway": {"timeLeft": "50s"}}, ["GO_AWAY@0"]),
                        ({"serverContent": {"interrupted": True}}, ["INTERRUPTED@0"]),
                        ({"serverContent": {"interrupted": False}}, []),
                        ({"serverContent": {"generationComplete": True}}, ["TURN_DONE@0"]),
                        ({"sessionResumptionUpdate": {"newHandle": "h-1_2=", "resumable": True}}, ["RESUME:h-1_2=@0"]),
                        ({"sessionResumptionUpdate": {"resumable": True, "newHandle": "h"}}, ["RESUME:h@0"]),
                        ({"sessionResumptionUpdate": {"newHandle": "h", "resumable": False}}, []),
                        ({"sessionResumptionUpdate": {"newHandle": "h" * 300, "resumable": True}}, []),
                        ({"error": {"code": 400, "message": "bad \"x\" \nनमस्ते 🙂"}}, ['ERROR:bad "x" ', "नमस्ते 🙂@0"]),
                        ({"error": {"message": "e" * 900}}, ["ERROR:" + "e" * 255 + "@0"]),
                        ({"other": {"setupComplete": {}, "goAway": {}}}, []), ([], []), ({}, [])]:
            for s in (1, 5, 9999):
                self.assertEqual(msg(json.dumps(m), s)[2], want)

    def test_malformed(self):
        for t in ('{"a"', '{"a":}', '{"a":1,}x', '[1}', '{"a":"\\x"}', '}', '{"a":"\\uZZZZ"}', "[" * 50, '{} {}', '{"a" 1}'):
            n, _, log = msg(t)
            self.assertEqual(log, [], t)
        rnd = random.Random(3)
        good = json.dumps({"serverContent": {"modelTurn": {"parts": [audio(np.arange(99, dtype=np.int16))]}, "turnComplete": True}})
        for _ in range(20000):  # must never crash or write out of bounds
            b = bytearray(good.encode())
            for _ in range(rnd.randint(1, 6)):
                b[rnd.randrange(len(b))] = rnd.randrange(256)
            msg(bytes(b), rnd.randint(1, 60))

    def test_builders(self):
        o = C.create_string_buffer(8192)
        sys_text = 'Naam "Chhotu"\n\\ नमस्ते\t!'
        n = L.t_setup(o, 8192, b"gemini-4-live", b"Puck", b"hi-IN", sys_text.encode(), b'h"1')
        s = json.loads(o.raw[:n])["setup"]
        self.assertEqual(s["model"], "models/gemini-4-live")
        self.assertEqual(s["systemInstruction"]["parts"][0]["text"], sys_text)
        self.assertEqual(s["generationConfig"], {"responseModalities": ["AUDIO"], "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": "Puck"}}, "languageCode": "hi-IN"}})
        self.assertEqual(s["sessionResumption"], {"handle": 'h"1'})
        self.assertTrue(s["realtimeInputConfig"]["automaticActivityDetection"]["disabled"])
        n = L.t_setup(o, 8192, b"m", b"", b"", b"x", None)
        self.assertEqual(json.loads(o.raw[:n])["setup"]["sessionResumption"], {})
        for cap in range(1, 420):
            k = L.t_setup(o, cap, b"m", b"", b"en", b'"' * 20, None)
            self.assertTrue(k == 0 or json.loads(o.raw[:k]))
        for k in (1, 2, 3, 1600):
            pcm = np.random.default_rng(k).integers(-32768, 32767, k, np.int16)
            n = L.t_audio(o, 8192, pcm.ctypes.data_as(C.c_void_p), k)
            a = json.loads(o.raw[:n])["realtimeInput"]["audio"]
            self.assertEqual((base64.b64decode(a["data"]), a["mimeType"]), (pcm.tobytes(), "audio/pcm;rate=16000"))
        self.assertEqual(L.t_audio(o, 100, pcm.ctypes.data_as(C.c_void_p), 1600), 0)
        n = L.t_text(o, 8192, b'say "hi"')
        self.assertEqual(json.loads(o.raw[:n]), {"realtimeInput": {"text": 'say "hi"'}})


class WebSocket(unittest.TestCase):
    def serve(self, handler, out, chunk=700, **kw):
        ready, box = threading.Event(), {}

        def run():
            async def main():
                box["stop"], box["loop"] = asyncio.Event(), asyncio.get_running_loop()
                async with websockets.serve(handler, "127.0.0.1", 0, max_size=None, **kw) as s:
                    box["port"] = s.sockets[0].getsockname()[1]
                    ready.set()
                    await box["stop"].wait()
            asyncio.run(main())
        t = threading.Thread(target=run)
        t.start()
        ready.wait()
        inp, st, code, reason = C.create_string_buffer(1 << 22), C.c_int(), C.c_int(), C.create_string_buffer(200)
        n = L.t_ws(box["port"], b"/ws/x?y=1", "".join(m + "\n" for m in out).encode(), inp, chunk, C.byref(st), C.byref(code), reason)
        box["loop"].call_soon_threadsafe(box["stop"].set)
        t.join()
        return n, inp.value.decode(), st.value, code.value, reason.value.decode()

    def test_roundtrip(self):
        out = ["a", "b" * 125, "c" * 126, "d" * 5000, "e" * 65535]
        big = "z" * 200000
        seen = []

        async def h(ws):
            self.assertEqual((ws.request.path, ws.request.headers["X-Test"]), ("/ws/x?y=1", "1"))
            for _ in out:
                seen.append(await ws.recv())
            await (await ws.ping(b"hello"))               # client must answer
            await ws.send(["frag", "", "ment", "ed"])     # fragmented message
            await ws.send(b"binary")
            await ws.send(big)
            await ws.send("")
            await ws.close(1007, "API key not valid. Please pass a valid API key.")
        for chunk in (1, 13, 700, 4096):
            seen.clear()
            r = self.serve(h, out, chunk)
            self.assertEqual(seen, out)
            self.assertEqual(r, (5 - 1, "\n".join(["fragmented", "binary", big, "", ""]), 101, 1007, "API key not valid. Please pass a valid API key."))

    def test_early_data_and_refusal(self):
        async def h(ws):
            await ws.send("first")
        self.assertEqual(self.serve(h, [])[:4], (1, "first\n", 101, 1000))
        r = self.serve(h, [], process_request=lambda c, q: c.respond(403, "no"))
        self.assertEqual((r[0], r[2]), (-1, 403))


def speech(text, voice="hi", speed=150, level=3000):
    f = os.path.join(TMP, "s.wav")
    subprocess.check_call(["espeak-ng", "-v", voice, "-s", str(speed), "-w", f, text])
    w = wave.open(f)
    x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(float)
    t = np.arange(0, len(x) * 16000 // w.getframerate()) * w.getframerate() / 16000
    x = np.interp(t, np.arange(len(x)), x)
    return x * level / np.sqrt(np.mean(x[np.abs(x) > 200] ** 2))


def vad(x):
    x = np.clip(x, -32768, 32767).astype(np.int16)
    ev = np.zeros(1000, np.int32)
    n = L.t_vad(x.ctypes.data_as(C.c_void_p), len(x), ev.ctypes.data_as(C.c_void_p), None)
    return [int(e) / 16000 for e in ev[:n]]


rng = np.random.default_rng(7)
S = 16000


def quiet(sec, rms=30):
    return rng.normal(0, rms, int(sec * S))


def fan(sec, rms):
    n = rng.normal(0, 1, int(sec * S))
    f = np.fft.rfft(n) / np.maximum(1, np.fft.rfftfreq(len(n), 1 / S) / 200)
    n = np.fft.irfft(f, len(n))
    t = np.arange(len(n)) / S
    n = n / n.std() + 0.5 * np.sin(2 * np.pi * 100 * t)
    return n * rms / n.std()


class Voice(unittest.TestCase):
    PHRASES = [("नमस्ते, तुम कैसे हो?", "hi"), ("आज मौसम कैसा है", "hi"), ("what is the capital of India", "en-gb"), ("haan", "en-gb"),
               ("मुझे एक छोटी सी कहानी सुनाओ जिसमें एक शेर और एक चूहा हो", "hi")]

    def check(self, noise, level, label):
        for text, v in self.PHRASES:
            for speed in (120, 170):
                s = speech(text, v, speed, level)
                x = np.concatenate([np.zeros(3 * S), s, np.zeros(3 * S)])
                x = x + noise(len(x) / S)[:len(x)]
                ev = vad(x)
                self.assertEqual(len(ev), 2, (label, text, speed, ev))
                self.assertLess(ev[0] - 0.6, 3.12, (label, text, "start of speech would be cut off"))
                end = 3 + len(s) / S
                self.assertTrue(end - 0.35 < ev[1] < end + 1.3, (label, text, ev, end))

    def test_quiet_room(self): self.check(lambda t: quiet(t), 3000, "quiet")
    def test_soft_voice(self): self.check(lambda t: quiet(t), 400, "soft")
    def test_with_fan(self): self.check(lambda t: fan(t, 250), 1500, "fan")
    def test_loud_voice(self): self.check(lambda t: quiet(t), 12000, "loud")

    def test_ignores_noise(self):
        t = np.arange(20 * S) / S
        self.assertEqual(vad(quiet(60)), [])
        self.assertEqual(vad(fan(60, 1500)), [])
        self.assertEqual(vad(np.concatenate([quiet(5), fan(20, 2000), quiet(5)])), [])  # fan switched on
        x = quiet(20)
        for k in range(0, len(x) - 800, S // 2):  # claps and key presses
            x[k:k + 800] += rng.normal(0, 9000, 800) * np.exp(-np.arange(800) / 120)
        self.assertEqual(vad(x), [])
        hum = np.concatenate([quiet(3), 1500 * np.sin(2 * np.pi * 150 * t) + quiet(20)])  # a steady tone may fool it once, not for long
        ev = vad(hum)
        self.assertLessEqual(len(ev), 2)
        self.assertTrue(not ev or ev[1] < 7, ev)

    def test_two_sentences(self):
        a = speech("नमस्ते")
        ev = vad(np.concatenate([quiet(2), a + quiet(len(a) / S)[:len(a)], quiet(2.5), a + quiet(len(a) / S)[:len(a)], quiet(2)]))
        self.assertEqual(len(ev), 4)

    def test_long_monologue_is_cut(self):
        s = np.tile(speech("यह एक बहुत लंबी कहानी है और यह चलती रहेगी"), 30)[:50 * S]
        ev = vad(np.concatenate([quiet(2), s + quiet(50)]))
        self.assertLess(ev[1] - ev[0], 30.1)


class Helpers(unittest.TestCase):
    def test_ulaw(self):
        for s in list(range(-32768, 32768, 37)) + [32767, -1, 0, 1]:
            self.assertLessEqual(abs(L.t_ulaw(s) - s), max(8, abs(s) * 0.04), s)

    def test_store(self): self.assertEqual(L.t_store(), 0)

    def test_mic_channels(self):
        n = 320 * 200
        s = (np.sin(np.arange(n) * 0.2) * 20000 + 90000 + rng.normal(0, 300, n)).astype(np.int64)  # 24-bit with DC offset
        for ch in (0, 1):
            x = np.zeros((n, 2), np.int32)
            x[:, ch] = s * 256
            out, alive = np.zeros(n, np.int16), C.c_int()
            got = L.t_mic(x.ctypes.data_as(C.c_void_p), out.ctypes.data_as(C.c_void_p), n, C.byref(alive))
            self.assertEqual((got, alive.value), (ch, 1))
            tail = out[-S:].astype(float)
            self.assertLess(abs(tail.mean()), 5)
            self.assertAlmostEqual(np.abs(tail).max(), 20000 / 16, delta=120)
        for v in (0, -1 * 256, 123456 * 256):  # nothing connected, or a stuck data line
            x = np.full((n, 2), v, np.int32)
            L.t_mic(x.ctypes.data_as(C.c_void_p), out.ctypes.data_as(C.c_void_p), n, C.byref(alive))
            self.assertEqual(alive.value, 0)

    def test_form(self):
        o = C.create_string_buffer(64)
        b = "ssid=My+Home%26%C3%A9&pass=a%2Bb%3D%25&key=&xkey=9&bad=%zz%4".encode()
        for k, v in {"ssid": "My Home&é", "pass": "a+b=%", "key": "", "xkey": "9", "bad": "%zz%4"}.items():
            self.assertEqual(L.t_form(b, k.encode(), o, 64), 1)
            self.assertEqual(o.value.decode(), v)
        self.assertEqual(L.t_form(b, b"id", o, 64), 0)
        L.t_form(b, b"ssid", o, 4)
        self.assertEqual(o.value, b"My ")
        L.t_html(b"<a href=\"x\">'&", o, 64)
        self.assertEqual(o.value, b"&lt;a href=&quot;x&quot;&gt;&#39;&amp;")


if __name__ == "__main__":
    unittest.main()
