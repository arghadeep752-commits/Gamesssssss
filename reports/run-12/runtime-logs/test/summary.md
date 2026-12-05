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

### 4. Method address map (Il2CppDumper) on a real IL2CPP game, under the filter
- Il2CppDumper (patched) exit 0 after 4 s; 25954 methods with an address in dump.cs
- dump.cs, script.json (30562428 bytes), il2cpp.h and DummyDll/ written

### 5. IL2CPP game (APK) through the engine
- server answered after ~1 s
- POST /LoadFolder (GridPrototype-5.apk) -> HTTP 302, game loaded
- POST /Export/UnityProject -> HTTP 302, 148 files (49 meta, 32 dll, 29 asset, 16 cs, 13 mat, 3 png, 2 json, 1 unity), 16 C# files
- POST /Export/PrimaryContent -> HTTP 302, 26 GLB files (scenes and models)
- /js/babylon.js served by the engine: 7719480 bytes
- /js/babylonjs.loaders.min.js served by the engine: 353808 bytes

### 6. Private engine socket (Kestrel on a Unix socket, no TCP port)
- OK: the engine answers on the private socket and has no TCP port
- static files OK over the socket

**Runtime test passed**
