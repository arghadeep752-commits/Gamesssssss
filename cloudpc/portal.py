#!/usr/bin/env python3
"""Cloud PC portal.

Runs inside the codespace next to the Windows virtual machine and is the only
thing the phone app talks to (port 8080, forwarded privately by Codespaces):

  * serves the phone UI (web/),
  * reports setup progress: Windows download and install (from the dockur
    container), then the in-Windows setup (Unity Hub, Unity editor, apps) that
    the Cloud PC scripts report through the shared folder,
  * bridges the Windows screen (QEMU's VNC server) to the browser over a
    WebSocket,
  * relays commands (screen size, clipboard, open app, install app, restart)
    to the Cloud PC agent inside Windows, again through the shared folder,
  * lets the phone upload files to and download files from the Windows
    "Shared" folder (drive Z:),
  * writes a short console log that the codespace terminal shows; terminal
    output while the PC is set up or used keeps the codespace from idling out.

Only the Python standard library is used.
"""

import base64
import gzip
import hashlib
import html
import http.server
import json
import mimetypes
import os
import re
import secrets
import select
import shutil
import socket
import socketserver
import struct
import subprocess
import sys
import threading
import time
import urllib.parse

VERSION = "1.0.5"

HERE = os.path.dirname(os.path.abspath(__file__))
PORT = int(os.environ.get("CLOUDPC_PORT", "8080"))
WEB_DIR = os.environ.get("CLOUDPC_WEB", os.path.join(HERE, "web"))
SHARED = os.environ.get("CLOUDPC_SHARED", "/shared")
STORAGE = os.environ.get("CLOUDPC_STORAGE", "/storage")
STATE_DIR = os.path.join(SHARED, ".cloudpc")
INBOX = os.path.join(STATE_DIR, "inbox")
OUTBOX = os.path.join(STATE_DIR, "outbox")
RUN_DIR = os.environ.get("CLOUDPC_RUN", "/tmp/cloudpc")
CONSOLE_LOG = os.path.join(RUN_DIR, "console.log")
DOCKUR_MSG = os.environ.get("CLOUDPC_DOCKUR_MSG", "/run/shm/msg.html")
VNC_HOST, VNC_PORT = os.environ.get("CLOUDPC_VNC", "127.0.0.1:5900").rsplit(":", 1)
VNC_PORT = int(VNC_PORT)
UPLOAD_DIR_NAME = "Phone uploads"
MAX_UPLOAD = 8 * 1024 ** 3
STARTED = time.time()

WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

# Commands the agent inside Windows understands, with their allowed arguments.
COMMANDS = {
    "resolution": {"w": int, "h": int},
    "clipboard": {"text": str},
    "open": {"app": str, "path": str},
    "install": {"app": str},
    "timezone": {"iana": str, "offset": int},
    "restart": {},
    "shutdown": {},
    "lock-off": {},
    "retrim": {},
}

APP_CATALOG_FILE = os.path.join(HERE, "apps.json")


# ---------------------------------------------------------------------------
# small helpers
# ---------------------------------------------------------------------------

_console_lock = threading.Lock()


def console(message):
    """Appends a line to the console log shown in the codespace terminal."""
    line = time.strftime("%H:%M:%S") + "  " + message
    with _console_lock:
        try:
            os.makedirs(RUN_DIR, exist_ok=True)
            with open(CONSOLE_LOG, "a", encoding="utf-8") as f:
                f.write(line + "\n")
        except OSError:
            pass
    print(line, flush=True)


def read_json(path):
    try:
        with open(path, "r", encoding="utf-8-sig") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def write_json_atomic(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = "%s.%s.tmp" % (path, secrets.token_hex(4))
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f)
    os.replace(tmp, path)


def file_age(path):
    try:
        return max(0.0, time.time() - os.stat(path).st_mtime)
    except OSError:
        return None


def strip_tags(text):
    text = re.sub(r"<script.*?</script>", " ", text, flags=re.S | re.I)
    text = re.sub(r"<[^>]+>", " ", text)
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def qemu_started():
    """When the running QEMU process started (seconds since the epoch), or None."""
    try:
        pids = [p for p in os.listdir("/proc") if p.isdigit()]
    except OSError:
        return None
    for pid in pids:
        try:
            with open("/proc/%s/cmdline" % pid, "rb") as f:
                if b"qemu-system" not in f.read(200):
                    continue
            try:
                with open("/proc/%s/stat" % pid) as f:
                    start_ticks = int(f.read().rsplit(")", 1)[1].split()[19])
                with open("/proc/stat") as f:
                    btime = next(int(line.split()[1]) for line in f if line.startswith("btime"))
                return btime + start_ticks / os.sysconf("SC_CLK_TCK")
            except (OSError, ValueError, IndexError, StopIteration):
                return 0.0  # running, start time unknown
        except OSError:
            continue
    return None


def qemu_running():
    return qemu_started() is not None


def allocated_bytes(path):
    try:
        st = os.stat(path)
        return st.st_blocks * 512
    except OSError:
        return 0


def human(n):
    n = float(n or 0)
    for unit in ("B", "KB", "MB", "GB", "TB"):
        if n < 1024 or unit == "TB":
            return ("%.0f %s" if unit in ("B", "KB") else "%.1f %s") % (n, unit)
        n /= 1024
    return "%.1f TB" % n


# ---------------------------------------------------------------------------
# status
# ---------------------------------------------------------------------------

STEP_LABELS = [
    ("download", "Download Windows 11 from Microsoft"),
    ("install", "Install Windows 11"),
    ("windows", "Set up Windows for the cloud"),
    ("hub", "Install Unity Hub"),
    ("editor", "Install the Unity 6 editor"),
    ("apps", "Install VS Code, Git and 7-Zip"),
]


class Status:
    def __init__(self):
        self.lock = threading.Lock()
        self.data = {}
        self.last_phase = None
        self.last_line = ""
        self.last_progress_log = 0.0
        self.clients = 0
        self.bytes_out = 0
        self.bytes_in = 0
        self.rate_out = 0.0
        self._last_bytes = (time.time(), 0, 0)
        self.last_activity = 0.0

    # -- dockur (Windows download / install) --------------------------------
    @staticmethod
    def dockur_message():
        try:
            with open(DOCKUR_MSG, "r", encoding="utf-8", errors="replace") as f:
                return strip_tags(f.read())[:300]
        except OSError:
            return ""

    def steady(self, key, path, now):
        """Reads a JSON file Windows keeps replacing. Replacing a file over the
        shared folder is not atomic (PowerShell removes the old file first), so
        for a moment it can be missing: then keep the last good copy a while,
        instead of saying Windows stopped for a split second."""
        data, age = read_json(path), file_age(path)
        cache = getattr(self, "_steady", None)
        if cache is None:
            cache = self._steady = {}
        if data is not None and age is not None:
            cache[key] = (data, now - age)
            return data, age
        last = cache.get(key)
        if last and now - last[1] < 30:
            return last[0], now - last[1]
        return data, age

    def compute(self):
        now = time.time()
        msg = self.dockur_message()
        qemu_t0 = qemu_started()
        running = qemu_t0 is not None
        # dockur writes windows.boot only when Windows first shuts down; setup
        # and agent files on the share prove the installed Windows has started.
        installed = (os.path.exists(os.path.join(STORAGE, "windows.boot"))
                     or os.path.exists(os.path.join(STATE_DIR, "setup.json"))
                     or os.path.exists(os.path.join(STATE_DIR, "agent.json")))
        iso_files = []
        try:
            iso_files = [f for f in os.listdir(STORAGE) if f.lower().endswith(".iso")]
        except OSError:
            pass
        disk_img = 0
        for name in ("data.img", "data.qcow2"):
            disk_img = max(disk_img, allocated_bytes(os.path.join(STORAGE, name)))

        setup = self.steady("setup", os.path.join(STATE_DIR, "setup.json"), now)[0] or {}
        agent, agent_age = self.steady("agent", os.path.join(STATE_DIR, "agent.json"), now)
        agent = agent or {}
        # A heartbeat written before Windows (re)started does not count.
        agent_alive = (agent_age is not None and agent_age < 25 and running
                       and now - agent_age > (qemu_t0 or 0.0))

        try:
            du = shutil.disk_usage(STORAGE if os.path.isdir(STORAGE) else "/")
            disk = {"total": du.total, "used": du.used, "free": du.free, "windows": disk_img}
        except OSError:
            disk = {}

        progress = None
        m = re.search(r"(\d{1,3}(?:\.\d+)?)\s*%", msg)
        if m:
            progress = min(1.0, float(m.group(1)) / 100.0)

        setup_state = (setup.get("state") or "").lower()
        error = None
        if not running:
            low = msg.lower()
            if any(w in low for w in ("error", "failed", "failure", "invalid", "not enough", "unsupported")):
                phase, title = "error", "Windows could not start"
                error = msg
            elif "download" in low:
                phase, title = "downloading", "Downloading Windows 11"
            elif msg:
                phase, title = "preparing", "Preparing Windows 11"
            else:
                phase, title = "starting", "Starting your Cloud PC"
            detail = msg or "Starting the virtual machine…"
        elif not installed:
            phase, title = "installing", "Installing Windows 11"
            detail = "Windows Setup is running. This takes about 15–25 minutes."
            progress = None
        elif setup_state == "done":
            if agent_alive:
                phase, title, detail = "ready", "Your PC is ready", "Windows is running."
            else:
                phase, title = "booting", "Starting Windows"
                detail = "Windows is starting up…"
        elif setup_state == "error":
            phase = "ready" if agent_alive else "booting"
            title = "Your PC is ready (with warnings)"
            detail = setup.get("message") or "Some optional parts could not be installed."
            errs = setup.get("errors") or []
            if isinstance(errs, str):
                errs = [errs]
            error = "; ".join(str(e) for e in errs)[:500] or None
        elif setup_state:
            phase, title = "setup", "Installing Unity and apps"
            detail = setup.get("message") or "Setting up…"
            p = setup.get("progress")
            progress = float(p) if isinstance(p, (int, float)) else None
        else:
            phase, title = "finishing", "Finishing Windows setup"
            detail = "Windows is getting ready for its first start."
            progress = None

        lic = agent.get("license") if isinstance(agent, dict) else None
        if phase == "ready" and isinstance(lic, dict) and lic.get("status") not in (None, 1):
            title = "Your PC is ready (with warnings)"
            note = "Windows is not activated yet, so it restarts about once an hour; the agent keeps trying."
            error = (error + "; " + note) if error else note

        if phase in ("ready", "booting", "installing", "finishing"):
            progress = None if phase != "setup" else progress
        steps = self._steps(phase, running, installed, setup)

        with self.lock:
            t0, b0, i0 = self._last_bytes
            dt = max(0.001, now - t0)
            self.rate_out = (self.bytes_out - b0) / dt
            self._last_bytes = (now, self.bytes_out, self.bytes_in)
            stream = {"clients": self.clients, "bytes_out": self.bytes_out, "rate_out": round(self.rate_out)}

        data = {
            "ok": True,
            "version": VERSION,
            "time": now,
            "uptime": round(now - STARTED),
            "phase": phase,
            "title": title,
            "detail": detail,
            "progress": progress,
            "error": error,
            "steps": steps,
            "windows": {"running": running, "installed": installed, "iso": iso_files},
            "setup": setup,
            "agent": dict(agent, alive=agent_alive, age=None if agent_age is None else round(agent_age, 1)),
            "disk": disk,
            "stream": stream,
            "codespace": {
                "name": os.environ.get("CODESPACE_NAME", ""),
                "domain": os.environ.get("GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN", ""),
            },
            "password": "cloudpc",
        }
        with self.lock:
            self.data = data
        self._log(data)
        return data

    @staticmethod
    def _steps(phase, running, installed, setup):
        sub = setup.get("steps") or {}
        order = [s for s, _ in STEP_LABELS]
        states = {}
        if installed:
            states["download"] = states["install"] = "done"
        elif running:
            states["download"] = "done"
            states["install"] = "active"
        else:
            states["download"] = "error" if phase == "error" else "active"
            states["install"] = "pending"
        if not installed:
            for s in order[2:]:
                states[s] = "pending"
        else:
            if not setup:
                states["windows"] = "active" if phase in ("finishing", "setup") else "pending"
            for s in order[2:]:
                if s in sub:
                    v = str(sub[s]).lower()
                    states[s] = {"done": "done", "running": "active", "error": "error",
                                 "skipped": "done", "warning": "warning"}.get(v, "pending")
                else:
                    states.setdefault(s, "done" if (setup.get("state") or "").lower() == "done" else "pending")
        return [{"id": s, "label": label, "state": states.get(s, "pending")} for s, label in STEP_LABELS]

    def _log(self, data):
        phase = data["phase"]
        line = "%s — %s" % (data["title"], data["detail"])
        if data.get("progress") is not None:
            line += " (%d%%)" % round(data["progress"] * 100)
        now = time.time()
        if phase != self.last_phase:
            self.last_phase = phase
            self.last_line = line
            self.last_progress_log = now
            console(line)
            return
        # While the PC is busy (downloading, installing, setting up) print the
        # progress about once a minute: the codespace counts terminal output as
        # activity, so it does not stop in the middle of the first setup.
        busy = phase in ("starting", "preparing", "downloading", "installing", "finishing", "setup", "booting")
        if busy and now - self.last_progress_log >= 55:
            self.last_progress_log = now
            self.last_line = line
            console(line)
        elif line != self.last_line and now - self.last_progress_log >= 15 and phase == "setup":
            self.last_progress_log = now
            self.last_line = line
            console(line)

    def get(self):
        with self.lock:
            return dict(self.data) if self.data else None

    def activity(self, kind):
        now = time.time()
        if now - self.last_activity >= 55:
            self.last_activity = now
            console("You are using your PC (%s)" % kind)


STATUS = Status()


def keep_portal_port():
    """The Windows container sends every port it does not use itself on to
    Windows, so GitHub's forwarded port 8080 could end up there instead of at
    this portal. HOST_PORTS=8080 in compose.yml prevents that; this rule does
    the same for Cloud PCs created before that setting existed."""
    ipt = shutil.which("iptables")
    if not ipt or not hasattr(os, "geteuid") or os.geteuid() != 0:
        return

    def run(*args):
        return subprocess.run([ipt, "-w", "5", "-t", "nat"] + list(args), capture_output=True, text=True, timeout=20)

    rules = [l for l in run("-S", "PREROUTING").stdout.splitlines() if l.startswith("-A PREROUTING")]
    if not any("DNAT" in l for l in rules):
        return  # nothing is sent on to Windows (yet)
    if "cloudpc-portal" in rules[0]:
        return
    if re.search(r"--dport %d( |$).*-j RETURN" % PORT, run("-S", "QEMU_DNAT").stdout):
        return  # HOST_PORTS already keeps the port
    for line in rules:
        if "cloudpc-portal" in line:
            run("-D", "PREROUTING", *line.split()[2:])
    done = run("-I", "PREROUTING", "1", "-p", "tcp", "--dport", str(PORT), "-m", "addrtype", "--dst-type", "LOCAL",
               "-m", "comment", "--comment", "cloudpc-portal", "-j", "RETURN")
    if done.returncode == 0:
        console("Kept port %d for the Cloud PC app (Windows gets the other ports)." % PORT)


SAMBA_CONF = "/etc/samba/smb.conf"
SAMBA_MARK = "cloudpc: no client caching"


def samba_no_caching():
    """The portal writes into the shared folder from outside Samba (commands
    for the agent, files from the phone). Samba cannot see those writes, so
    oplocks and leases let Windows keep a stale folder listing for minutes.
    dockur writes smb.conf at each start; add the settings and reload."""
    try:
        with open(SAMBA_CONF, encoding="utf-8") as f:
            conf = f.read()
    except OSError:
        return
    if SAMBA_MARK in conf or "[global]\n" not in conf:
        return
    extra = ("[global]\n    # %s: files the Cloud PC portal writes must show up in Windows at once\n"
             "    oplocks = no\n    level2 oplocks = no\n    smb2 leases = no\n    smb3 directory leases = no\n"
             % SAMBA_MARK)
    tmp = SAMBA_CONF + ".cloudpc"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(conf.replace("[global]\n", extra, 1))
    os.replace(tmp, SAMBA_CONF)
    ctl = shutil.which("smbcontrol")
    if ctl:
        subprocess.run([ctl, "smbd", "reload-config"], capture_output=True, timeout=20)
    console("Shared folder: Windows now sees new files at once (no caching).")


def status_loop():
    tick = 0
    while True:
        try:
            STATUS.compute()
        except Exception as exc:  # keep the portal alive whatever happens
            console("status error: %r" % (exc,))
        if tick % 5 == 0:
            try:
                keep_portal_port()
            except Exception:
                pass
            try:
                samba_no_caching()
            except Exception:
                pass
        tick += 1
        time.sleep(3)


# ---------------------------------------------------------------------------
# commands for the agent inside Windows
# ---------------------------------------------------------------------------

BUILTIN_APPS = ("unityhub", "vscode", "edge", "explorer", "shared", "taskmgr", "settings", "cmd",
                "powershell", "controlpanel", "gitbash", "7zip", "notepad", "display")


def catalog_entry(app_id):
    for entry in read_json(APP_CATALOG_FILE) or []:
        if entry.get("id") == app_id:
            return entry
    return None


def send_command(cmd, args):
    spec = COMMANDS.get(cmd)
    if spec is None:
        raise ValueError("unknown command")
    clean = {}
    for key, typ in spec.items():
        if key in args and args[key] is not None:
            value = args[key]
            if typ is int:
                value = int(value)
            elif typ is str:
                value = str(value)
                if len(value) > 200000:
                    raise ValueError("text too long")
            clean[key] = value
    if cmd == "resolution":
        w, h = clean.get("w", 0), clean.get("h", 0)
        if not (640 <= w <= 3840 and 480 <= h <= 2400):
            raise ValueError("bad screen size")
    if cmd == "open":
        app_id = clean.get("app", "")
        if app_id not in BUILTIN_APPS:
            entry = catalog_entry(app_id)
            if not entry or not entry.get("lnk"):
                raise ValueError("unknown app")
            clean["lnk"] = entry["lnk"]
            clean["name"] = entry.get("name", app_id)
    if cmd == "install":
        entry = catalog_entry(clean.get("app", ""))
        if not entry or entry.get("kind") not in ("choco", "unity-module"):
            raise ValueError("unknown app")
        clean.update({"name": entry.get("name"), "kind": entry.get("kind"),
                      "choco": entry.get("choco") or [], "modules": entry.get("modules") or []})
    cid = "%d-%s" % (int(time.time() * 1000), secrets.token_hex(3))
    write_json_atomic(os.path.join(INBOX, cid + ".json"),
                      {"id": cid, "cmd": cmd, "args": clean, "time": time.time()})
    return cid


AGENT_TOKEN_FILE = os.path.join(STATE_DIR, "agent-token")
AGENT_TOKEN = ""
AGENT_LOCK = threading.Lock()


def load_agent_token():
    """A secret the Windows agent reads from the shared folder and sends back,
    so only the agent can take commands over HTTP."""
    global AGENT_TOKEN
    tok = ""
    try:
        with open(AGENT_TOKEN_FILE, encoding="utf-8") as f:
            tok = f.read().strip()
    except OSError:
        pass
    if not re.fullmatch(r"[0-9a-f]{32}", tok):
        tok = secrets.token_hex(16)
        try:
            os.makedirs(STATE_DIR, exist_ok=True)
            tmp = AGENT_TOKEN_FILE + ".tmp"
            with open(tmp, "w", encoding="utf-8") as f:
                f.write(tok)
            os.replace(tmp, AGENT_TOKEN_FILE)
        except OSError:
            pass
    AGENT_TOKEN = tok


def next_command_for_agent():
    """Hands the oldest queued command to the agent over HTTP. The inbox files
    stay the queue, so agents that only read the shared folder still work."""
    with AGENT_LOCK:
        try:
            names = sorted(n for n in os.listdir(INBOX) if n.endswith(".json"))
        except OSError:
            return None
        for name in names:
            path = os.path.join(INBOX, name)
            data = read_json(path)
            try:
                os.remove(path)
            except OSError:
                continue
            if isinstance(data, dict) and data.get("id"):
                return data
        return None


AGENT_FILES = ("agent.ps1", "agent.vbs", "install-app.ps1")


def agent_bundle():
    """The newest agent files (from this portal's own, self-updated copy), so
    agents in older Windows installs can update themselves."""
    oem = os.path.join(HERE, "oem")
    try:
        with open(os.path.join(oem, "agent.ps1"), "rb") as f:
            m = re.search(rb"\$AgentVersion = '([0-9.]+)'", f.read())
    except OSError:
        return None
    if not m:
        return None
    files = {}
    for name in AGENT_FILES:
        try:
            with open(os.path.join(oem, name), "rb") as f:
                files[name] = hashlib.sha256(f.read()).hexdigest()
        except OSError:
            return None
    return {"version": m.group(1).decode(), "files": files}


def save_agent_result(res):
    cid = str(res.get("id") or "") if isinstance(res, dict) else ""
    if not re.fullmatch(r"[0-9a-f-]{6,40}", cid):
        raise ValueError("bad id")
    write_json_atomic(os.path.join(OUTBOX, cid + ".json"), res)


def command_result(cid):
    if not re.fullmatch(r"[0-9a-f-]{6,40}", cid or ""):
        return None
    return read_json(os.path.join(OUTBOX, cid + ".json"))


def cleanup_loop():
    while True:
        time.sleep(300)
        for folder in (INBOX, OUTBOX):
            try:
                for name in os.listdir(folder):
                    path = os.path.join(folder, name)
                    age = file_age(path)
                    if age is not None and age > 3600:
                        os.remove(path)
            except OSError:
                pass


# ---------------------------------------------------------------------------
# shared folder (files)
# ---------------------------------------------------------------------------

def safe_path(rel):
    rel = (rel or "").replace("\\", "/").strip("/")
    parts = [p for p in rel.split("/") if p not in ("", ".")]
    if any(p == ".." for p in parts) or (parts and parts[0].lower() == ".cloudpc"):
        raise ValueError("bad path")
    path = os.path.realpath(os.path.join(SHARED, *parts))
    root = os.path.realpath(SHARED)
    if path != root and not path.startswith(root + os.sep):
        raise ValueError("bad path")
    return path, "/".join(parts)


def list_files(rel):
    path, rel = safe_path(rel)
    entries = []
    with os.scandir(path) as it:
        for e in it:
            if e.name.startswith(".") or e.name.lower() in ("desktop.ini", "thumbs.db"):
                continue
            try:
                st = e.stat()
            except OSError:
                continue
            entries.append({"name": e.name, "dir": e.is_dir(), "size": 0 if e.is_dir() else st.st_size,
                            "mtime": st.st_mtime})
    entries.sort(key=lambda x: (not x["dir"], x["name"].lower()))
    return {"path": rel, "entries": entries}


def clean_filename(name):
    name = os.path.basename((name or "").replace("\\", "/"))
    name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", name).strip(" .")
    return name[:180] or "file"


# ---------------------------------------------------------------------------
# HTTP server
# ---------------------------------------------------------------------------

class GzCache:
    def __init__(self):
        self.lock = threading.Lock()
        self.items = {}

    def get(self, path):
        st = os.stat(path)
        key = (path, st.st_mtime_ns, st.st_size)
        with self.lock:
            hit = self.items.get(path)
            if hit and hit[0] == key:
                return hit[1], hit[2], hit[3]
        with open(path, "rb") as f:
            raw = f.read()
        etag = '"%s"' % hashlib.sha1(raw).hexdigest()[:16]
        gz = gzip.compress(raw, 6) if len(raw) > 1024 else None
        with self.lock:
            self.items[path] = (key, raw, gz, etag)
        return raw, gz, etag


GZ = GzCache()
TEXT_TYPES = ("text/", "application/javascript", "application/json", "image/svg+xml", "application/xml")


class Handler(http.server.BaseHTTPRequestHandler):
    server_version = "CloudPC/" + VERSION
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):  # quiet: the console log is for people
        pass

    # -- responses ----------------------------------------------------------
    def send_json(self, data, code=200):
        body = json.dumps(data).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def send_text(self, text, code=200, ctype="text/plain; charset=utf-8"):
        body = text.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def read_body_json(self, limit=1024 * 1024):
        n = int(self.headers.get("Content-Length") or 0)
        if n > limit:
            raise ValueError("request too large")
        raw = self.rfile.read(n) if n else b"{}"
        return json.loads(raw.decode("utf-8") or "{}")

    def agent_ok(self):
        tok = self.headers.get("X-CloudPC-Agent") or ""
        if AGENT_TOKEN and secrets.compare_digest(tok, AGENT_TOKEN):
            return True
        self.send_json({"ok": False, "error": "not the agent"}, 403)
        return False

    def require_app_header(self):
        # Cross-site pages cannot add this header without a CORS preflight,
        # which this server never allows.
        if self.headers.get("X-CloudPC") != "1":
            self.send_json({"ok": False, "error": "missing header"}, 403)
            return False
        return True

    # -- routing --------------------------------------------------------------
    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        url = urllib.parse.urlsplit(self.path)
        path = url.path
        query = urllib.parse.parse_qs(url.query)
        try:
            if path == "/websockify":
                return self.websocket()
            if path == "/audio":
                return self.audio((query.get("q") or ["low"])[0])
            if path == "/api/status":
                return self.send_json(STATUS.get() or STATUS.compute())
            if path == "/api/ping":
                return self.send_json({"t": time.time()})
            if path == "/api/events":
                return self.events(query)
            if path == "/api/agent/next":
                if not self.agent_ok():
                    return None
                return self.send_json({"ok": True, "command": next_command_for_agent()})
            if path == "/api/agent/latest":
                if not self.agent_ok():
                    return None
                return self.send_json(dict(agent_bundle() or {}, ok=True))
            if path.startswith("/api/agent/file/"):
                if not self.agent_ok():
                    return None
                name = path.rsplit("/", 1)[-1]
                if name not in AGENT_FILES:
                    raise FileNotFoundError(name)
                with open(os.path.join(HERE, "oem", name), "rb") as f:
                    body = f.read()
                self.send_response(200)
                self.send_header("Content-Type", "application/octet-stream")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return None
            if path.startswith("/api/command/"):
                res = command_result(path.rsplit("/", 1)[-1])
                return self.send_json({"ok": True, "done": res is not None, "result": res})
            if path == "/api/files":
                return self.send_json(dict(list_files((query.get("path") or [""])[0]), ok=True))
            if path == "/api/files/download":
                return self.download((query.get("path") or [""])[0])
            if path == "/api/apps":
                return self.send_json({"ok": True, "apps": read_json(APP_CATALOG_FILE) or []})
            if path == "/":
                path = "/index.html"
            return self.static(path, bool(query.get("v")))
        except ValueError as exc:
            return self.send_json({"ok": False, "error": str(exc)}, 400)
        except FileNotFoundError:
            return self.send_json({"ok": False, "error": "not found"}, 404)
        except (BrokenPipeError, ConnectionResetError):
            return None

    def do_POST(self):
        url = urllib.parse.urlsplit(self.path)
        path = url.path
        query = urllib.parse.parse_qs(url.query)
        try:
            if path == "/api/agent/result":
                if not self.agent_ok():
                    return None
                save_agent_result(self.read_body_json())
                return self.send_json({"ok": True})
            if not self.require_app_header():
                return None
            if path == "/api/activity":
                body = self.read_body_json()
                STATUS.activity(str(body.get("kind") or "screen")[:40])
                return self.send_json({"ok": True})
            if path == "/api/command":
                body = self.read_body_json(512 * 1024)
                cid = send_command(str(body.get("cmd") or ""), body.get("args") or {})
                return self.send_json({"ok": True, "id": cid})
            if path == "/api/files/upload":
                return self.upload(query)
            if path == "/api/files/mkdir":
                body = self.read_body_json()
                base, _ = safe_path(body.get("path") or "")
                os.makedirs(os.path.join(base, clean_filename(body.get("name"))), exist_ok=True)
                return self.send_json({"ok": True})
            return self.send_json({"ok": False, "error": "not found"}, 404)
        except ValueError as exc:
            return self.send_json({"ok": False, "error": str(exc)}, 400)
        except FileNotFoundError:
            return self.send_json({"ok": False, "error": "not found"}, 404)
        except (BrokenPipeError, ConnectionResetError):
            return None

    # -- static files ---------------------------------------------------------
    def static(self, path, versioned=False):
        rel = urllib.parse.unquote(path).lstrip("/")
        full = os.path.realpath(os.path.join(WEB_DIR, rel))
        root = os.path.realpath(WEB_DIR)
        if not full.startswith(root + os.sep) or not os.path.isfile(full):
            raise FileNotFoundError(path)
        raw, gz, etag = GZ.get(full)
        ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
        if full.endswith(".js"):
            ctype = "text/javascript"
        if ctype.startswith("text/") or ctype == "text/javascript":
            ctype += "; charset=utf-8"
        if self.headers.get("If-None-Match") == etag:
            self.send_response(304)
            self.send_header("ETag", etag)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return None
        body = raw
        use_gz = gz is not None and "gzip" in (self.headers.get("Accept-Encoding") or "") and \
            any(ctype.startswith(t) for t in TEXT_TYPES)
        if use_gz:
            body = gz
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("ETag", etag)
        if rel in ("index.html", "probe.html"):
            self.send_header("Cache-Control", "no-cache")
        elif versioned or rel.startswith("novnc/"):
            # Versioned files never change: the phone keeps them and loads the
            # page without asking the codespace again.
            self.send_header("Cache-Control", "public, max-age=2592000, immutable")
        else:
            self.send_header("Cache-Control", "public, max-age=3600, must-revalidate")
        if use_gz:
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Vary", "Accept-Encoding")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)
        return None

    # -- events (clipboard from Windows, agent state) --------------------------
    def events(self, query):
        since = int((query.get("since") or ["0"])[0] or 0)
        out = {"ok": True}
        clip = read_json(os.path.join(STATE_DIR, "clipboard.json"))
        if clip and int(clip.get("seq") or 0) > since:
            out["clipboard"] = {"seq": int(clip.get("seq") or 0), "text": clip.get("text") or ""}
        st = STATUS.get() or {}
        out["phase"] = st.get("phase")
        agent = st.get("agent") or {}
        out["agent"] = {k: agent.get(k) for k in ("alive", "screen", "modes", "busy", "apps", "unity", "notice")}
        return self.send_json(out)

    # -- files ------------------------------------------------------------------
    def download(self, rel):
        path, rel = safe_path(rel)
        if not os.path.isfile(path):
            raise FileNotFoundError(rel)
        size = os.path.getsize(path)
        name = os.path.basename(path)
        ctype = mimetypes.guess_type(name)[0] or "application/octet-stream"
        if name.lower().endswith(".apk"):
            ctype = "application/vnd.android.package-archive"
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(size))
        quoted = urllib.parse.quote(name)
        self.send_header("Content-Disposition", "attachment; filename*=UTF-8''%s" % quoted)
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if self.command == "HEAD":
            return None
        with open(path, "rb") as f:
            shutil.copyfileobj(f, self.wfile, 1024 * 256)
        return None

    def upload(self, query):
        base_rel = (query.get("path") or [UPLOAD_DIR_NAME])[0]
        name = clean_filename((query.get("name") or ["file"])[0])
        base, base_rel = safe_path(base_rel)
        os.makedirs(base, exist_ok=True)
        length = int(self.headers.get("Content-Length") or -1)
        if length < 0:
            raise ValueError("missing Content-Length")
        if length > MAX_UPLOAD:
            raise ValueError("file too large")
        free = shutil.disk_usage(base).free
        if length > free - 512 * 1024 ** 2:
            raise ValueError("not enough free space on the Cloud PC")
        target = os.path.join(base, name)
        stem, ext = os.path.splitext(name)
        n = 1
        while os.path.exists(target):
            n += 1
            target = os.path.join(base, "%s (%d)%s" % (stem, n, ext))
        tmp = target + ".part"
        remaining = length
        with open(tmp, "wb") as f:
            while remaining > 0:
                chunk = self.rfile.read(min(1024 * 256, remaining))
                if not chunk:
                    break
                f.write(chunk)
                remaining -= len(chunk)
        if remaining:
            os.remove(tmp)
            raise ValueError("upload interrupted")
        os.replace(tmp, target)
        console("Received %s from your phone (%s)" % (os.path.basename(target), human(length)))
        return self.send_json({"ok": True, "name": os.path.basename(target),
                               "path": (base_rel + "/" if base_rel else "") + os.path.basename(target)})

    # -- WebSocket <-> VNC bridge ---------------------------------------------
    def accept_websocket(self):
        key = self.headers.get("Sec-WebSocket-Key")
        if not key or "websocket" not in (self.headers.get("Upgrade") or "").lower():
            self.send_text("WebSocket only", 400)
            return None
        accept = base64.b64encode(hashlib.sha1((key + WS_GUID).encode()).digest()).decode()
        offered = [p.strip() for p in (self.headers.get("Sec-WebSocket-Protocol") or "").split(",") if p.strip()]
        self.send_response(101, "Switching Protocols")
        self.send_header("Upgrade", "websocket")
        self.send_header("Connection", "Upgrade")
        self.send_header("Sec-WebSocket-Accept", accept)
        if "binary" in offered:
            self.send_header("Sec-WebSocket-Protocol", "binary")
        self.end_headers()
        self.wfile.flush()
        self.close_connection = True
        client = self.connection
        client.settimeout(None)
        try:
            client.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        except OSError:
            pass
        return client

    def websocket(self):
        if not self.headers.get("Sec-WebSocket-Key"):
            return self.send_text("WebSocket only", 400)
        try:
            vnc = socket.create_connection((VNC_HOST, VNC_PORT), timeout=5)
        except OSError:
            return self.send_text("The Windows screen is not available yet", 503)
        vnc.settimeout(None)
        vnc.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        client = self.accept_websocket()
        if client is None:
            vnc.close()
            return None
        bridge = WsBridge(client, self.rfile, vnc)
        with STATUS.lock:
            STATUS.clients += 1
        try:
            bridge.run()
        finally:
            with STATUS.lock:
                STATUS.clients -= 1
        return None

    # -- WebSocket audio (PCM from QEMU through dockur's audio relay) ----------
    def audio(self, quality):
        if not self.headers.get("Sec-WebSocket-Key"):
            return self.send_text("WebSocket only", 400)
        try:
            src = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
            src.settimeout(5)
            src.connect(AUDIO_SOCKET)
            src.settimeout(None)
        except OSError:
            return self.send_text("Sound is not available", 503)
        client = self.accept_websocket()
        if client is None:
            src.close()
            return None
        bridge = WsBridge(client, self.rfile, src)
        bridge.transform = AudioDownmix() if quality != "high" else None
        try:
            bridge.run()
        finally:
            try:
                src.close()
            except OSError:
                pass
        return None


class AudioDownmix:
    """48 kHz stereo s16le -> 24 kHz mono s16le (a quarter of the data)."""

    def __init__(self):
        self.rest = b""

    def __call__(self, data):
        data = self.rest + data
        usable = len(data) - (len(data) % 8)  # two stereo frames per output sample
        self.rest = data[usable:]
        if not usable:
            return b""
        samples = struct.unpack("<%dh" % (usable // 2), data[:usable])
        out = [(samples[i] + samples[i + 1] + samples[i + 2] + samples[i + 3]) >> 2
               for i in range(0, len(samples), 4)]
        return struct.pack("<%dh" % len(out), *out)


AUDIO_SOCKET = os.environ.get("CLOUDPC_AUDIO", "/run/shm/audio.sock")


class WsBridge:
    """Pipes WebSocket frames from the browser to the VNC server and back."""

    def __init__(self, client, rfile, vnc):
        self.client = client
        self.rfile = rfile
        self.vnc = vnc
        self.send_lock = threading.Lock()
        self.closed = threading.Event()
        self.transform = None

    def run(self):
        t = threading.Thread(target=self.vnc_to_client, daemon=True)
        t.start()
        try:
            self.client_to_vnc()
        finally:
            self.close()
            t.join(2)

    def close(self):
        if self.closed.is_set():
            return
        self.closed.set()
        for s in (self.vnc, self.client):
            try:
                s.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
        try:
            self.vnc.close()
        except OSError:
            pass

    def read_exact(self, n):
        buf = b""
        while len(buf) < n:
            chunk = self.rfile.read(n - len(buf))
            if not chunk:
                raise EOFError
            buf += chunk
        return buf

    def send_frame(self, opcode, payload):
        n = len(payload)
        if n < 126:
            header = struct.pack("!BB", 0x80 | opcode, n)
        elif n < 65536:
            header = struct.pack("!BBH", 0x80 | opcode, 126, n)
        else:
            header = struct.pack("!BBQ", 0x80 | opcode, 127, n)
        with self.send_lock:
            self.client.sendall(header + payload)

    def client_to_vnc(self):
        try:
            while not self.closed.is_set():
                b1, b2 = self.read_exact(2)
                opcode = b1 & 0x0F
                masked = b2 & 0x80
                n = b2 & 0x7F
                if n == 126:
                    n = struct.unpack("!H", self.read_exact(2))[0]
                elif n == 127:
                    n = struct.unpack("!Q", self.read_exact(8))[0]
                if n > 64 * 1024 * 1024:
                    return
                mask = self.read_exact(4) if masked else None
                payload = self.read_exact(n) if n else b""
                if mask:
                    payload = unmask(payload, mask)
                if opcode in (0x0, 0x1, 0x2):
                    if payload:
                        self.vnc.sendall(payload)
                        with STATUS.lock:
                            STATUS.bytes_in += len(payload)
                elif opcode == 0x8:
                    try:
                        self.send_frame(0x8, payload[:2])
                    except OSError:
                        pass
                    return
                elif opcode == 0x9:
                    self.send_frame(0xA, payload)
                # 0xA (pong) needs no answer
        except (EOFError, OSError, ValueError):
            return

    def vnc_to_client(self):
        try:
            while not self.closed.is_set():
                ready, _, _ = select.select([self.vnc], [], [], 20)
                if not ready:
                    # Keep the forwarded connection alive while the screen is still.
                    self.send_frame(0x9, b"cpc")
                    continue
                data = self.vnc.recv(256 * 1024)
                if not data:
                    break
                if self.transform is not None:
                    data = self.transform(data)
                    if not data:
                        continue
                self.send_frame(0x2, data)
                with STATUS.lock:
                    STATUS.bytes_out += len(data)
        except (OSError, ValueError):
            pass
        finally:
            try:
                self.send_frame(0x8, struct.pack("!H", 1000))
            except OSError:
                pass
            self.close()


def unmask(payload, mask):
    # XOR with the 4-byte mask, done on big integers for speed.
    n = len(payload)
    if n == 0:
        return payload
    key = (mask * (n // 4 + 1))[:n]
    return (int.from_bytes(payload, "big") ^ int.from_bytes(key, "big")).to_bytes(n, "big")


class Server(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 64


def main():
    os.makedirs(RUN_DIR, exist_ok=True)
    for d in (STATE_DIR, INBOX, OUTBOX):
        try:
            os.makedirs(d, exist_ok=True)
        except OSError:
            pass
    load_agent_token()
    try:
        os.makedirs(os.path.join(SHARED, UPLOAD_DIR_NAME), exist_ok=True)
    except OSError:
        pass
    mimetypes.add_type("text/javascript", ".js")
    mimetypes.add_type("application/wasm", ".wasm")
    mimetypes.add_type("application/manifest+json", ".webmanifest")
    threading.Thread(target=status_loop, daemon=True).start()
    threading.Thread(target=cleanup_loop, daemon=True).start()
    httpd = Server(("0.0.0.0", PORT), Handler)
    console("Cloud PC portal %s is listening on port %d" % (VERSION, PORT))
    try:
        httpd.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    sys.exit(main())
