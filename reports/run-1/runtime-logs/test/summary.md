### 1. Negative control: unpatched binary under the Android seccomp filter
- OK: killed by SIGSYS (exit 159), exactly what happens on a phone

### 2. Patched runtime (build-time patches only, no guard)
- :x: server exited early with code 1

### 3. Patched runtime + LD_PRELOAD guard
- :x: server exited early with code 1
- guard had nothing to catch

**Runtime test FAILED**
