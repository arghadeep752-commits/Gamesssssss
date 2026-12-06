#!/usr/bin/env python3
"""Moulika's voice-overs, sound effects and chase music, made with ElevenLabs.

    ELEVENLABS_API_KEY=... python3 tools/voice/make_voices.py OUT_DIR

The lines live in game/data/voice_lines.json (Hindi text for the voices, English subtitles for the game).
Everything made is kept on the `ragini-ci` release as voice_pack.zip, so a build only asks ElevenLabs for lines
that are new or changed. Without a key the pack on the release is used as it is (the game shows subtitles for
any line that has no recording).

The key is read from the environment and is never printed.
"""
import hashlib
import io
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
REPO = os.environ.get("GITHUB_REPOSITORY", "arghadeep752-commits/gamesssssss")
API = "https://api.elevenlabs.io"
KEY = os.environ.get("ELEVENLABS_API_KEY", "").strip()
TTS_MODEL = "eleven_multilingual_v2"

SAMPLES = {
    "moulika": "बच्चों, ध्यान से सुनो। इस स्कूल के कुछ नियम हैं। घंटी बजने के बाद कोई बाहर नहीं जाएगा। "
               "कोई शोर नहीं करेगा। और जो मेरी बात नहीं मानेगा... वो हमेशा मेरी क्लास में रहेगा।",
    "girl": "मुझे बहुत डर लग रहा है। सब घर चले गए और मैं यहीं रह गई। ये दरवाज़ा खुल क्यों नहीं रहा? "
            "कोई है? प्लीज़... कोई तो मेरी आवाज़ सुन लो। मुझे यहाँ से निकलना है।",
}

FX = {
    # Moulika: a little lower, a cold room around her
    "moulika": "asetrate=44100*0.94,aresample=44100,atempo=1.03,highpass=f=70,"
               "aecho=0.85:0.75:55|110|190:0.28|0.18|0.10,loudnorm=I=-15:TP=-1.5",
    "girl": "highpass=f=85,aecho=0.85:0.6:30|70:0.12|0.06,loudnorm=I=-15:TP=-1.5",
    "sfx": "loudnorm=I=-16:TP=-1.5",
    "music": "loudnorm=I=-17:TP=-1.5",
}


def log(*a):
    print(*a, flush=True)


def call(method, path, body=None, query=None, raw=None, ctype=None, accept="application/json", timeout=180):
    """-> (status, bytes). Never logs the key."""
    url = API + path + ("?" + urllib.parse.urlencode(query) if query else "")
    data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("xi-api-key", KEY)
    req.add_header("Accept", accept)
    if data is not None:
        req.add_header("Content-Type", ctype or "application/json")
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            b = e.read()
            if e.code in (429, 500, 502, 503) and attempt < 3:
                time.sleep(4 * (attempt + 1))
                continue
            return e.code, b
        except Exception as e:                                   # network trouble
            if attempt < 3:
                time.sleep(4 * (attempt + 1))
                continue
            return 0, str(e).encode()
    return 0, b""


def short(b):
    try:
        return json.dumps(json.loads(b))[:400]
    except Exception:
        return b[:300].decode("utf-8", "replace")


def sha(*parts):
    return hashlib.sha1(json.dumps(parts, ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:16]


def ffmpeg_to_ogg(src_bytes, af, dst):
    tmp = dst + ".src"
    open(tmp, "wb").write(src_bytes)
    r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", tmp, "-af", af, "-ac", "1", "-ar", "44100",
                        "-c:a", "libvorbis", "-q:a", "5", dst], capture_output=True, text=True)
    os.remove(tmp)
    if r.returncode != 0:
        log("   ffmpeg failed:", r.stderr[-300:])
        return False
    return True


def duration(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
                       capture_output=True, text=True)
    try:
        return round(float(r.stdout.strip()), 2)
    except ValueError:
        return 0.0


# ---------------------------------------------------------------------------------------------------- voices
def account_voices():
    st, b = call("GET", "/v1/voices")
    if st != 200:
        log("   could not list the account's voices:", st, short(b))
        return []
    return json.loads(b).get("voices", [])


def voice_exists(vid):
    st, _ = call("GET", "/v1/voices/%s" % vid)
    return st == 200


def design_voice(spk, cfg, name):
    """a voice made from a description (ElevenLabs Voice Design)"""
    for path, body in (("/v1/text-to-voice/design", {"voice_description": cfg["design"], "text": SAMPLES[spk],
                                                     "model_id": "eleven_multilingual_ttv_v2"}),
                       ("/v1/text-to-voice/create-previews", {"voice_description": cfg["design"], "text": SAMPLES[spk]})):
        st, b = call("POST", path, body, timeout=240)
        log("   voice design %s -> %s" % (path, st))
        if st != 200:
            log("     ", short(b))
            continue
        prev = json.loads(b).get("previews", [])
        if not prev:
            continue
        gid = prev[0].get("generated_voice_id")
        for cpath in ("/v1/text-to-voice", "/v1/text-to-voice/create-voice-from-preview"):
            st2, b2 = call("POST", cpath, {"voice_name": name, "voice_description": cfg["design"][:500], "generated_voice_id": gid})
            log("   save designed voice %s -> %s" % (cpath, st2))
            if st2 == 200 and json.loads(b2).get("voice_id"):
                return json.loads(b2)["voice_id"]
            log("     ", short(b2))
    return None


def library_voice(spk, cfg, name):
    """a native Hindi voice from the shared Voice Library, added to the account"""
    s = cfg["search"]
    for q in ({"language": s["language"], "gender": s["gender"], "age": s["age"]}, {"language": s["language"], "gender": s["gender"]}):
        q = dict(q, page_size=20, sort="usage_character_count_1y")
        st, b = call("GET", "/v1/shared-voices", query=q)
        log("   voice library search %s -> %s" % (q, st))
        if st != 200:
            log("     ", short(b))
            continue
        for v in json.loads(b).get("voices", [])[:5]:
            st2, b2 = call("POST", "/v1/voices/add/%s/%s" % (v["public_owner_id"], v["voice_id"]), {"new_name": name})
            log("   add library voice '%s' -> %s" % (v.get("name"), st2))
            if st2 == 200:
                return json.loads(b2).get("voice_id") or v["voice_id"]
            log("     ", short(b2))
    return None


def premade_voice(spk, voices):
    want = ("middle" if spk == "moulika" else "young")
    best = None
    for v in voices:
        lab = v.get("labels") or {}
        if lab.get("gender") != "female":
            continue
        if want in str(lab.get("age", "")):
            return v["voice_id"]
        best = best or v["voice_id"]
    return best


def pick_voices(spk_cfg, known):
    out = {}
    voices = account_voices()
    by_name = {v.get("name"): v["voice_id"] for v in voices}
    for spk, cfg in spk_cfg.items():
        name = "Moulika game - %s" % spk
        vid = known.get(spk)
        if vid and voice_exists(vid):
            log("voice %-8s kept from the pack" % spk)
        elif name in by_name:
            vid = by_name[name]
            log("voice %-8s found in the account" % spk)
        else:
            log("voice %-8s choosing..." % spk)
            vid = design_voice(spk, cfg, name) or library_voice(spk, cfg, name) or premade_voice(spk, voices)
        if vid:
            out[spk] = vid
            log("voice %-8s ready" % spk)
        else:
            log("voice %-8s NONE (lines for it are skipped)" % spk)
    return out


def tts(vid, text, settings):
    st, b = call("POST", "/v1/text-to-speech/%s" % vid, {"text": text, "model_id": TTS_MODEL, "voice_settings": settings},
                 query={"output_format": "mp3_44100_128"}, accept="audio/mpeg")
    return (b if st == 200 else None), st, b


def sound(text, secs, loop):
    body = {"text": text, "duration_seconds": min(float(secs), 22.0), "prompt_influence": 0.45}
    if loop:
        body["loop"] = True
    st, b = call("POST", "/v1/sound-generation", body, accept="audio/mpeg")
    if st == 422 and loop:
        body.pop("loop")
        st, b = call("POST", "/v1/sound-generation", body, accept="audio/mpeg")
    return (b if st == 200 else None), st, b


def music(text, secs):
    st, b = call("POST", "/v1/music", {"prompt": text, "music_length_ms": int(secs * 1000), "force_instrumental": True},
                 accept="audio/mpeg", timeout=400)
    if st == 200:
        return b, st, b
    log("   music API -> %s %s (falling back to a looped sound)" % (st, short(b)))
    return sound(text, 22, True)


def transcribe(path):
    """ElevenLabs speech-to-text, to check that a line really says what it should"""
    bnd = uuid.uuid4().hex
    parts = [("model_id", "scribe_v1"), ("language_code", "hin")]
    body = io.BytesIO()
    for k, v in parts:
        body.write(("--%s\r\nContent-Disposition: form-data; name=\"%s\"\r\n\r\n%s\r\n" % (bnd, k, v)).encode())
    body.write(("--%s\r\nContent-Disposition: form-data; name=\"file\"; filename=\"a.ogg\"\r\nContent-Type: audio/ogg\r\n\r\n" % bnd).encode())
    body.write(open(path, "rb").read())
    body.write(("\r\n--%s--\r\n" % bnd).encode())
    st, b = call("POST", "/v1/speech-to-text", raw=body.getvalue(), ctype="multipart/form-data; boundary=" + bnd)
    if st != 200:
        return None
    return json.loads(b).get("text", "")


# ---------------------------------------------------------------------------------------------------- main
def main():
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "build", "voice")
    os.makedirs(out, exist_ok=True)
    script = json.load(open(os.path.join(ROOT, "game", "data", "voice_lines.json"), encoding="utf-8"))
    zpath = os.path.join(ROOT, "build", "voice_pack.zip")
    os.makedirs(os.path.dirname(zpath), exist_ok=True)
    r = subprocess.run(["curl", "-fsSL", "-o", zpath, "https://github.com/%s/releases/download/ragini-ci/voice_pack.zip" % REPO])
    if r.returncode == 0:
        with zipfile.ZipFile(zpath) as z:
            z.extractall(out)
    mpath = os.path.join(out, "manifest.json")
    man = json.load(open(mpath)) if os.path.exists(mpath) else {"voices": {}, "items": {}}
    log("voice pack on the release: %d recordings" % len(man["items"]))

    want = {}
    for lid, ln in script["lines"].items():
        cfg = script["speakers"][ln["speaker"]]
        want[lid] = ("line", ln, cfg)
    for sid, s in script.get("sounds", {}).items():
        want[sid] = ("sound", s, None)
    for mid, m in script.get("music", {}).items():
        want[mid] = ("music", m, None)

    if not KEY:
        log("ELEVENLABS_API_KEY is not set: no new recordings (the game shows subtitles for lines without one).")
    else:
        st, b = call("GET", "/v1/user/subscription")
        if st == 200:
            sub = json.loads(b)
            log("ElevenLabs plan: %s, characters used %s of %s" % (sub.get("tier"), sub.get("character_count"), sub.get("character_limit")))
        else:
            log("ElevenLabs subscription check -> %s %s" % (st, short(b)))
        need_voices = any(k == "line" for k, _, _ in want.values())
        voices = pick_voices(script["speakers"], man.get("voices", {})) if need_voices else {}
        man["voices"] = voices
        made = failed = 0
        os.makedirs(os.path.join(out, "raw"), exist_ok=True)
        for iid, (kind, item, cfg) in sorted(want.items()):
            if kind == "line":
                vid = voices.get(item["speaker"])
                if not vid:
                    continue
                gh = sha(item["hi"], vid, TTS_MODEL, cfg["settings"])
                af = FX[cfg["fx"]]
            else:
                gh = sha(item["text"], item.get("secs"), item.get("loop", False))
                af = FX["sfx" if kind == "sound" else "music"]
            fh = sha(af)
            have = man["items"].get(iid, {})
            dst = os.path.join(out, iid + ".ogg")
            raw = os.path.join(out, "raw", iid + ".mp3")
            if have.get("gen") == gh and have.get("fx") == fh and os.path.exists(dst):
                continue
            if have.get("gen") == gh and os.path.exists(raw):
                audio, st, b = open(raw, "rb").read(), 200, b""          # same recording, new effect: no credits
            elif kind == "line":
                audio, st, b = tts(vid, item["hi"], cfg["settings"])
            elif kind == "sound":
                audio, st, b = sound(item["text"], item.get("secs", 4), item.get("loop", False))
            else:
                audio, st, b = music(item["text"], item.get("secs", 30))
            if audio is None or not ffmpeg_to_ogg(audio, af, dst):
                log("  %-14s FAILED %s %s" % (iid, st, short(b)))
                failed += 1
                if st in (401, 402):                 # bad key or out of credits: stop asking
                    break
                continue
            open(raw, "wb").write(audio)
            heard = have.get("heard") if have.get("gen") == gh else None
            man["items"][iid] = {"gen": gh, "fx": fh, "file": iid + ".ogg", "dur": duration(dst), "kind": kind}
            if heard:
                man["items"][iid]["heard"] = heard
            made += 1
            log("  %-14s ok  %.1fs" % (iid, man["items"][iid]["dur"]))
        log("new recordings: %d, failed: %d" % (made, failed))
        # check what the voices actually say (Hindi speech-to-text), only for lines made in this run
        checked = 0
        for iid, (kind, item, cfg) in sorted(want.items()):
            if kind != "line" or checked >= 40:
                continue
            p = os.path.join(out, iid + ".ogg")
            if not os.path.exists(p) or man["items"].get(iid, {}).get("heard"):
                continue
            heard = transcribe(p)
            if heard is None:
                break
            man["items"][iid]["heard"] = heard
            checked += 1
            log("  heard %-12s %s   (script: %s)" % (iid, heard, item["hi"]))
        json.dump(man, open(mpath, "w"), ensure_ascii=False, indent=1)
        if made or checked:
            with zipfile.ZipFile(zpath, "w", zipfile.ZIP_STORED) as z:
                for f in sorted(os.listdir(out)):
                    if f.endswith(".ogg") or f == "manifest.json":
                        z.write(os.path.join(out, f), f)
                for f in sorted(os.listdir(os.path.join(out, "raw"))):
                    z.write(os.path.join(out, "raw", f), "raw/" + f)
            if os.environ.get("GITHUB_ACTIONS"):
                subprocess.run(["gh", "release", "upload", "ragini-ci", zpath, "-R", REPO, "--clobber"], check=False)
                log("voice_pack.zip updated on the release")
    if not os.path.exists(mpath):
        json.dump(man, open(mpath, "w"), ensure_ascii=False, indent=1)     # so the build always has a voice artifact
    n = len([f for f in os.listdir(out) if f.endswith(".ogg")])
    log("recordings for the game: %d of %d" % (n, len(want)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
