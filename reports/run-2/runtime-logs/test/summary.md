### 1. Negative control: unpatched binary under the Android seccomp filter
- OK: killed by SIGSYS (exit 159), exactly what happens on a phone

### 2. Patched runtime (build-time patches only, no guard)
- server answered after ~1 s
- Commands page OK
- embedded web assets OK
- POST /LoadFolder -> HTTP 302
- Unity files loaded
- POST /Export/PrimaryContent -> HTTP 302, 248 files written
- POST /Export/UnityProject -> HTTP 302, 78 files written

### 3. Patched runtime + LD_PRELOAD guard
- server answered after ~1 s
- Commands page OK
- guard had nothing to catch

**Runtime test passed**
