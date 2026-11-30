### 1. Negative control: unpatched binary under the Android seccomp filter
- OK: killed by SIGSYS (exit 159), exactly what happens on a phone

### 2. Patched runtime (build-time patches only, no guard)
- server answered after ~1 s
- Commands page OK
- embedded web assets OK
- POST /LoadFolder -> HTTP 302
- Unity files loaded
- POST /Export/PrimaryContent -> HTTP 302, 262 files written (223 json, 35 ogg, 3 png, 1 glb)
- POST /Export/UnityProject -> HTTP 302, 100 files written (48 meta, 35 ogg, 11 asset, 3 png, 2 json, 1 txt)
- 6 PNG images exported, e.g. sactx-1024x512-Crunch-BuildingsWaterTowerAtlas-c5164f03.png (220024 bytes, 89504e470d0a1a0a)

### 3. Patched runtime + LD_PRELOAD guard
- server answered after ~1 s
- Commands page OK
- guard had nothing to catch

**Runtime test passed**
