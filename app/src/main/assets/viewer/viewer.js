// Asset Digger 3D preview: shows a game's level (scene) or model exported as GLB by the engine,
// with Orbit, Fly and Walk modes and touch controls. Uses the Babylon.js copy the engine serves.
// Nothing here runs the game's code: it is the level geometry, textures and layout only.
(function () {
  'use strict';

  var q = new URLSearchParams(location.search);
  var SRC = q.get('src') || '';
  var NAME = q.get('name') || '3D preview';
  var KIND = q.get('kind') === 'model' ? 'model' : 'level';
  var SELFTEST = q.get('selftest') === '1';

  function $(id) { return document.getElementById(id); }
  var canvas = $('c');
  var touchLayer = $('touch');
  $('title').textContent = NAME;
  document.title = NAME;

  function goBack() {
    if (window.AndroidBridge && AndroidBridge.closeViewer) { AndroidBridge.closeViewer(); return; }
    if (history.length > 1) history.back(); else location.href = '/';
  }
  $('back').onclick = goBack;
  $('eback').onclick = goBack;

  var testLog = { ok: false, steps: [] };
  function report(extra) {
    if (!SELFTEST) return;
    for (var k in extra) testLog[k] = extra[k];
    var el = $('selftest');
    el.textContent = JSON.stringify(testLog);
    el.hidden = false;
  }

  function fail(msg) {
    $('loading').classList.add('hidden');
    $('etext').textContent = msg;
    $('error').style.display = 'flex';
    report({ ok: false, error: msg });
  }

  if (!window.BABYLON) {
    fail('The 3D engine (Babylon.js) did not load. Restart the engine (More → Restart engine) and try again.');
    return;
  }
  if (!SRC) { fail('No 3D file was given.'); return; }

  // ---------------------------------------------------------------- engine and scene
  var engine;
  try {
    engine = new BABYLON.Engine(canvas, false, {
      preserveDrawingBuffer: SELFTEST, stencil: false, powerPreference: 'high-performance',
      doNotHandleContextLost: false
    }, false);
  } catch (e) {
    fail('This phone could not start 3D graphics (WebGL): ' + e.message);
    return;
  }
  var scene = new BABYLON.Scene(engine);
  // a soft overcast sky for levels (easier to see than black), dark for single models
  scene.clearColor = KIND === 'level' ? new BABYLON.Color4(0.36, 0.41, 0.48, 1) : new BABYLON.Color4(0.055, 0.063, 0.078, 1);
  scene.skipPointerMovePicking = true;
  scene.collisionsEnabled = true;

  var hemi = new BABYLON.HemisphericLight('ad_hemi', new BABYLON.Vector3(0.2, 1, 0.1), scene);
  hemi.intensity = 0.95;
  hemi.groundColor = new BABYLON.Color3(0.38, 0.38, 0.42);
  var sun = new BABYLON.DirectionalLight('ad_sun', new BABYLON.Vector3(-0.4, -1, -0.3), scene);
  sun.intensity = 0.55;

  var orbit = new BABYLON.ArcRotateCamera('ad_orbit', -Math.PI / 2.4, Math.PI / 3.1, 10, BABYLON.Vector3.Zero(), scene);
  orbit.wheelDeltaPercentage = 0.01;
  orbit.pinchDeltaPercentage = 0.003;
  orbit.useNaturalPinchZoom = true;
  scene.activeCamera = orbit;

  var fly = new BABYLON.UniversalCamera('ad_fly', new BABYLON.Vector3(0, 2, -6), scene);
  fly.inputs.clear();
  fly.inertia = 0;
  fly.fov = 1.05;

  var player = BABYLON.MeshBuilder.CreateBox('ad_player', { size: 0.2 }, scene);
  player.isVisible = false;
  player.isPickable = false;
  player.checkCollisions = false;
  player.ellipsoid = new BABYLON.Vector3(0.3, 0.8, 0.3);
  var EYE = 0.6;   // eye height above the ellipsoid centre
  var FLOAT = 0.3; // the body floats this high above the floor: low steps and seams never snag it,
                   // walls and furniture taller than this still block (feet-to-eye about 1.7 m)

  var world = { min: new BABYLON.Vector3(-5, -5, -5), max: new BABYLON.Vector3(5, 5, 5),
    center: BABYLON.Vector3.Zero(), size: 10 };
  var levelMeshes = [];
  var levelSet = new Set();
  var originals = new Map();
  var lookCache = new Map();
  var looks = ['simple', 'bright', 'original'];
  var lookNames = { simple: 'Light: Simple', bright: 'Light: Bright', original: 'Light: Original' };
  var look = 'simple';
  var mode = 'orbit';
  var move = { x: 0, y: 0 };
  var vertical = 0;
  var vy = 0;
  var walkSpeed = 3.5;
  var flySpeed = 6;
  var spawn = null;
  var keys = {};

  // ---------------------------------------------------------------- loading
  function showLoading(text, frac) {
    $('ltext').textContent = text;
    $('barfill').style.width = Math.round(Math.max(0, Math.min(1, frac)) * 100) + '%';
  }
  function mb(n) { return (n / 1048576).toFixed(n >= 104857600 ? 0 : 1) + ' MB'; }

  showLoading('Downloading the ' + (KIND === 'level' ? 'level' : 'model') + '…', 0.02);
  BABYLON.SceneLoader.ShowLoadingScreen = false; // this page has its own loading card
  try {
    BABYLON.SceneLoader.Append('', SRC, scene, onLoaded, function (evt) {
      if (evt && evt.lengthComputable && evt.total > 0) {
        showLoading(mb(evt.loaded) + ' of ' + mb(evt.total), 0.05 + 0.85 * evt.loaded / evt.total);
      } else if (evt && evt.loaded) {
        showLoading(mb(evt.loaded) + ' loaded', 0.5);
      }
    }, function (s, message, exception) {
      fail('The 3D file could not be read.\n\n' + (message || (exception && exception.message) || 'Unknown error'));
    }, '.glb');
  } catch (e) {
    fail('The 3D file could not be read.\n\n' + e.message);
    return;
  }

  function onLoaded() {
    showLoading('Preparing…', 0.95);
    levelMeshes = scene.meshes.filter(function (m) {
      return m !== player && m.getTotalVertices && m.getTotalVertices() > 0;
    });
    if (levelMeshes.length === 0) {
      fail('This file has no 3D geometry to show.');
      return;
    }
    levelMeshes.forEach(function (m) {
      levelSet.add(m);
      m.computeWorldMatrix(true);
      m.isPickable = true;
      m.checkCollisions = true;
      if (m.material) originals.set(m, m.material);
    });
    computeWorld();
    var animated = scene.animationGroups && scene.animationGroups.length > 0;
    if (!animated) {
      levelMeshes.forEach(function (m) { m.freezeWorldMatrix(); });
      if (levelMeshes.length > 150) {
        try { scene.createOrUpdateSelectionOctree(64, 2); } catch (e) { /* optional */ }
      }
    }
    var s = world.size;
    walkSpeed = Math.min(6, Math.max(1.6, s / 40));
    flySpeed = Math.min(40, Math.max(2, s / 8));
    orbit.minZ = fly.minZ = Math.max(0.01, s / 4000);
    orbit.maxZ = fly.maxZ = s * 25;
    orbit.lowerRadiusLimit = s / 200;
    orbit.upperRadiusLimit = s * 6;
    orbit.panningSensibility = Math.max(20, 3000 / Math.max(1, s));
    resetOrbit();
    findSpawn();
    applyLook('simple');
    orbit.attachControl(canvas, true);

    var tris = 0;
    levelMeshes.forEach(function (m) { tris += (m.getTotalIndices() || 0) / 3; });
    stats.meshes = levelMeshes.length;
    stats.tris = Math.round(tris);

    $('loading').classList.add('hidden');
    $('modes').classList.remove('hidden');
    $('tools').classList.remove('hidden');
    updateUi();
    if (KIND === 'level') {
      hint('Drag to look around. Tap Walk to explore on foot, or Fly to move freely.', 5200);
    } else {
      hint('Drag to turn the model, pinch to zoom.', 3500);
    }
    // optional start state (the app opens levels straight in a mode; also used for checks)
    var startLook = q.get('look');
    if (startLook && looks.indexOf(startLook) >= 0) applyLook(startLook);
    var startMode = q.get('mode');
    if (startMode === 'walk' || startMode === 'fly') setMode(startMode);
    if (SELFTEST) setTimeout(selfTest, 300);
  }

  function computeWorld() {
    var diags = [];
    levelMeshes.forEach(function (m) {
      var bb = m.getBoundingInfo().boundingBox;
      diags.push(BABYLON.Vector3.Distance(bb.minimumWorld, bb.maximumWorld));
    });
    var sorted = diags.slice().sort(function (a, b) { return a - b; });
    var median = sorted[Math.floor(sorted.length / 2)] || 1;
    var min = new BABYLON.Vector3(Infinity, Infinity, Infinity);
    var max = new BABYLON.Vector3(-Infinity, -Infinity, -Infinity);
    levelMeshes.forEach(function (m, i) {
      // a skybox/sky sphere is far larger than everything else: leave it out of the framing
      if (levelMeshes.length > 3 && diags[i] > median * 60) return;
      var bb = m.getBoundingInfo().boundingBox;
      min = BABYLON.Vector3.Minimize(min, bb.minimumWorld);
      max = BABYLON.Vector3.Maximize(max, bb.maximumWorld);
    });
    if (!isFinite(min.x)) {
      min = new BABYLON.Vector3(-1, -1, -1);
      max = new BABYLON.Vector3(1, 1, 1);
    }
    world.min = min;
    world.max = max;
    world.center = min.add(max).scale(0.5);
    world.size = Math.max(0.5, BABYLON.Vector3.Distance(min, max));
  }

  function resetOrbit() {
    // On a tall phone screen keep the width in view, so the whole level fits.
    var portrait = engine.getRenderHeight() > engine.getRenderWidth();
    orbit.fovMode = portrait ? BABYLON.Camera.FOVMODE_HORIZONTAL_FIXED : BABYLON.Camera.FOVMODE_VERTICAL_FIXED;
    orbit.fov = portrait ? 1.0 : 0.8;
    orbit.target.copyFrom(world.center);
    orbit.alpha = -Math.PI / 2.4;
    orbit.beta = Math.PI / 3.4;
    orbit.radius = world.size * (KIND === 'level' ? 0.8 : 1.05);
  }

  // A good place to start walking: an object named like a player / spawn point, else the middle.
  function findSpawn() {
    var re = /^(player|spawn|playerspawn|spawnpoint|start|playerstart|fpscontroller|firstpersoncontroller|character)\b/i;
    var nodes = scene.transformNodes.concat(scene.meshes);
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n === player || !n.name || !re.test(n.name.replace(/[\s_\-]/g, ''))) continue;
      n.computeWorldMatrix(true);
      spawn = n.getAbsolutePosition().clone();
      testLog.spawnNode = n.name;
      return;
    }
    spawn = null;
  }

  // ---------------------------------------------------------------- looks (lighting)
  function simpleFor(orig, bright) {
    var key = orig.uniqueId + (bright ? 'b' : 's');
    var cached = lookCache.get(key);
    if (cached) return cached;
    var s = new BABYLON.StandardMaterial(orig.name + (bright ? ' (bright)' : ' (simple)'), scene);
    var tex = orig.albedoTexture || orig.diffuseTexture || orig.baseTexture || null;
    var col = orig.albedoColor || orig.diffuseColor || null;
    s.diffuseTexture = tex;
    s.diffuseColor = col ? col.clone() : new BABYLON.Color3(1, 1, 1);
    s.specularColor = new BABYLON.Color3(0.04, 0.04, 0.04);
    s.backFaceCulling = orig.backFaceCulling;
    s.alpha = orig.alpha;
    if (orig.transparencyMode !== undefined && orig.transparencyMode !== null) {
      s.transparencyMode = orig.transparencyMode;
    }
    if (tex && tex.hasAlpha) {
      s.useAlphaFromDiffuseTexture = orig.transparencyMode === 2 || orig.transparencyMode === 3;
    }
    if (typeof orig.alphaCutOff === 'number') s.alphaCutOff = orig.alphaCutOff;
    if (orig.emissiveTexture) s.emissiveTexture = orig.emissiveTexture;
    if (orig.emissiveColor) s.emissiveColor = orig.emissiveColor.clone();
    if (bright) {
      // no lights: Babylon then colours only from emissive, so the albedo colour goes there and
      // the texture shows at full brightness
      s.disableLighting = true;
      s.emissiveTexture = null;
      s.emissiveColor = col ? col.clone() : new BABYLON.Color3(1, 1, 1);
    }
    lookCache.set(key, s);
    return s;
  }

  // Swaps materials only once the new shader is compiled, so switching never shows a blank frame.
  function applyLook(l) {
    look = l;
    levelMeshes.forEach(function (m) {
      var orig = originals.get(m);
      if (!orig) return;
      var target = l === 'original' ? orig : simpleFor(orig, l === 'bright');
      if (m.material === target) return;
      var swap = function () { if (look === l) m.material = target; };
      if (m.material === null || target.isReady(m) || !target.forceCompilationAsync) { m.material = target; return; }
      target.forceCompilationAsync(m).then(swap, swap);
    });
    hemi.intensity = l === 'original' ? 1.2 : 0.95;
    sun.intensity = l === 'original' ? 1.0 : 0.55;
    $('look').textContent = lookNames[l];
  }
  $('look').onclick = function () {
    applyLook(looks[(looks.indexOf(look) + 1) % looks.length]);
    hint(look === 'original' ? 'The game’s own materials (may look darker without its lighting).'
      : look === 'bright' ? 'Every texture at full brightness, no shading.' : 'Simple shading, easiest to see.', 2600);
  };

  // ---------------------------------------------------------------- modes
  function floorBelow(p, maxDown) {
    var origin = new BABYLON.Vector3(p.x, p.y + 0.3, p.z);
    var ray = new BABYLON.Ray(origin, new BABYLON.Vector3(0, -1, 0), maxDown);
    var hit = scene.pickWithRay(ray, function (m) { return levelSet.has(m); });
    return hit && hit.hit ? hit.pickedPoint : null;
  }

  function placeOnFloor(p) {
    var floor = floorBelow(p, (p.y - world.min.y) + world.size * 0.05 + 2);
    if (!floor) return false;
    player.position.set(floor.x, floor.y + player.ellipsoid.y + FLOAT, floor.z);
    vy = 0;
    fly.position.set(player.position.x, player.position.y + EYE, player.position.z);
    return true;
  }

  // Where to land when Walk is chosen from the overview: spawn object, then the middle of the
  // level at mid height (inside buildings), then from the top.
  function walkStart() {
    var tries = [];
    if (spawn) tries.push(spawn.clone());
    var c = world.center;
    tries.push(new BABYLON.Vector3(c.x, c.y, c.z));
    tries.push(new BABYLON.Vector3(c.x, world.max.y + 1, c.z));
    for (var i = 0; i < tries.length; i++) {
      if (placeOnFloor(tries[i])) return true;
    }
    return false;
  }

  function setMode(m) {
    if (m === mode) return;
    if (m === 'orbit') {
      scene.activeCamera = orbit;
      orbit.attachControl(canvas, true);
      touchLayer.style.pointerEvents = 'none';
      mode = 'orbit';
      updateUi();
      return;
    }
    var from = mode;
    if (from === 'orbit') {
      orbit.detachControl();
      fly.position.copyFrom(orbit.position);
      fly.setTarget(orbit.target.clone());
    }
    if (m === 'walk') {
      var ok = from === 'orbit' ? walkStart() : placeOnFloor(fly.position);
      if (!ok) {
        hint('No floor below here. Fly over the ground, then tap Walk.', 3200);
        if (from !== 'orbit') return;
        m = 'fly';
      } else {
        var lookDir = fly.getDirection(BABYLON.Axis.Z);
        fly.rotation.x = Math.max(-0.35, Math.min(0.35, Math.asin(-lookDir.y)));
      }
    }
    scene.activeCamera = fly;
    touchLayer.style.pointerEvents = 'auto';
    mode = m;
    updateUi();
    if (m === 'walk') hint('Left thumb: move · right side: look around.', 2600);
    if (m === 'fly') hint('Left thumb: move · ▲▼: up and down · right side: look.', 2600);
  }

  Array.prototype.forEach.call(document.querySelectorAll('#modes button'), function (b) {
    b.onclick = function () { setMode(b.getAttribute('data-mode')); };
  });

  $('reset').onclick = function () {
    if (mode === 'orbit') { resetOrbit(); return; }
    if (mode === 'walk') {
      if (!walkStart()) setMode('fly');
      return;
    }
    fly.position.set(world.center.x, world.max.y + world.size * 0.15, world.min.z - world.size * 0.15);
    fly.setTarget(world.center.clone());
  };

  function updateUi() {
    Array.prototype.forEach.call(document.querySelectorAll('#modes button'), function (b) {
      b.classList.toggle('on', b.getAttribute('data-mode') === mode);
    });
    $('stick').style.display = mode === 'orbit' ? 'none' : 'block';
    $('vbtns').style.display = mode === 'fly' ? 'flex' : 'none';
    resetStick();
  }

  var hintTimer = 0;
  function hint(text, ms) {
    var h = $('hint');
    h.textContent = text;
    h.classList.add('show');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(function () { h.classList.remove('show'); }, ms || 2500);
  }

  // ---------------------------------------------------------------- touch: joystick + look
  var stickEl = $('stick');
  var knobEl = $('knob');
  var R = 52;
  var stickId = null, lookId = null;
  var stickCenter = { x: 0, y: 0 };
  var lastLook = { x: 0, y: 0 };

  function resetStick() {
    move.x = 0; move.y = 0;
    knobEl.style.transform = 'translate(0px, 0px)';
    stickEl.style.left = '28px';
    stickEl.style.top = 'auto';
    stickEl.style.bottom = 'calc(env(safe-area-inset-bottom) + 36px)';
  }

  touchLayer.addEventListener('pointerdown', function (e) {
    if (mode === 'orbit') return;
    var inStickZone = e.clientX < window.innerWidth * 0.45 && e.clientY > window.innerHeight * 0.42;
    if (inStickZone && stickId === null) {
      stickId = e.pointerId;
      // the joystick appears under the thumb
      stickEl.style.bottom = 'auto';
      stickEl.style.left = (e.clientX - 64) + 'px';
      stickEl.style.top = (e.clientY - 64) + 'px';
      stickCenter = { x: e.clientX, y: e.clientY };
    } else if (lookId === null) {
      lookId = e.pointerId;
      lastLook = { x: e.clientX, y: e.clientY };
    } else {
      return;
    }
    try { touchLayer.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    e.preventDefault();
  });

  touchLayer.addEventListener('pointermove', function (e) {
    if (e.pointerId === stickId) {
      var dx = e.clientX - stickCenter.x, dy = e.clientY - stickCenter.y;
      var len = Math.sqrt(dx * dx + dy * dy);
      if (len > R) { dx = dx / len * R; dy = dy / len * R; }
      knobEl.style.transform = 'translate(' + dx + 'px, ' + dy + 'px)';
      move.x = dx / R;
      move.y = -dy / R;
    } else if (e.pointerId === lookId) {
      var k = 0.0048;
      fly.rotation.y += (e.clientX - lastLook.x) * k;
      fly.rotation.x = Math.max(-1.45, Math.min(1.45, fly.rotation.x + (e.clientY - lastLook.y) * k));
      lastLook = { x: e.clientX, y: e.clientY };
    }
    e.preventDefault();
  });

  function endPointer(e) {
    if (e.pointerId === stickId) { stickId = null; resetStick(); }
    if (e.pointerId === lookId) lookId = null;
  }
  touchLayer.addEventListener('pointerup', endPointer);
  touchLayer.addEventListener('pointercancel', endPointer);
  touchLayer.addEventListener('lostpointercapture', endPointer);

  function holdButton(el, value) {
    el.addEventListener('pointerdown', function (e) { vertical = value; e.preventDefault(); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) {
      el.addEventListener(t, function () { if (vertical === value) vertical = 0; });
    });
  }
  holdButton($('up'), 1);
  holdButton($('down'), -1);

  // keyboard (for testing on a computer)
  window.addEventListener('keydown', function (e) { keys[e.key.toLowerCase()] = true; });
  window.addEventListener('keyup', function (e) { keys[e.key.toLowerCase()] = false; });
  function keyAxis() {
    var x = 0, y = 0, v = 0;
    if (keys.w || keys.arrowup) y += 1;
    if (keys.s || keys.arrowdown) y -= 1;
    if (keys.d || keys.arrowright) x += 1;
    if (keys.a || keys.arrowleft) x -= 1;
    if (keys.e || keys.pageup) v += 1;
    if (keys.q || keys.pagedown) v -= 1;
    return { x: x, y: y, v: v };
  }

  // ---------------------------------------------------------------- per-frame movement
  var flatFwd = new BABYLON.Vector3(), flatRight = new BABYLON.Vector3();
  // Walking uses rays (the same picking that finds floors): reliable on every level, no matter
  // how its meshes are built. Rays at knee, chest and head height plus the body's sides stop
  // the player at walls and slide it along them.
  var BODY_R = 0.3;
  var probeRay = new BABYLON.Ray(BABYLON.Vector3.Zero(), new BABYLON.Vector3(0, 0, 1), 1);
  function isLevel(m) { return levelSet.has(m); }
  function nearestHit(pos, dir, len) {
    var best = null;
    var side = new BABYLON.Vector3(-dir.z, 0, dir.x);
    var samples = [[-0.45, 0], [0.05, 0], [0.55, 0], [0.05, BODY_R * 0.8], [0.05, -BODY_R * 0.8]];
    for (var i = 0; i < samples.length; i++) {
      probeRay.origin.set(pos.x + side.x * samples[i][1], pos.y + samples[i][0], pos.z + side.z * samples[i][1]);
      probeRay.direction.copyFrom(dir);
      probeRay.length = len;
      var h = scene.pickWithRay(probeRay, isLevel, false);
      if (h && h.hit && (!best || h.distance < best.distance)) best = h;
    }
    return best;
  }
  function moveAlong(disp) {
    var len = disp.length();
    if (len < 1e-6) return 0;
    var dir = disp.scale(1 / len);
    var hit = nearestHit(player.position, dir, len + BODY_R);
    if (!hit) { player.position.addInPlace(disp); return len; }
    var allowed = Math.max(0, Math.min(len, hit.distance - BODY_R));
    player.position.addInPlace(dir.scale(allowed));
    return allowed;
  }
  function moveHorizontal(disp) {
    var len = disp.length();
    if (len < 1e-6) return;
    var moved = moveAlong(disp);
    if (moved >= len - 1e-4) return;
    // slide along the wall: what is left of the step, minus the part going into the wall
    var dir = disp.scale(1 / len);
    var hit = nearestHit(player.position, dir, BODY_R + 0.05);
    if (!hit) return;
    var n = hit.getNormal(true, true);
    if (!n) return;
    n.y = 0;
    if (n.lengthSquared() < 1e-6) return;
    n.normalize();
    var rest = dir.scale(len - moved);
    var slide = rest.subtract(n.scale(BABYLON.Vector3.Dot(rest, n)));
    moveAlong(slide);
  }

  function stepWalk(dt, mx, my) {
    var f = fly.getDirection(BABYLON.Axis.Z), r = fly.getDirection(BABYLON.Axis.X);
    flatFwd.set(f.x, 0, f.z);
    flatRight.set(r.x, 0, r.z);
    if (flatFwd.lengthSquared() > 1e-8) flatFwd.normalize();
    if (flatRight.lengthSquared() > 1e-8) flatRight.normalize();
    var disp = flatFwd.scale(my * walkSpeed * dt).add(flatRight.scale(mx * walkSpeed * dt));
    disp.y = 0;
    moveHorizontal(disp);
    // follow the floor straight below: small steps up, falling with gravity, never jump onto tall things
    var hit = floorBelow(player.position, player.ellipsoid.y + FLOAT + Math.max(60, world.size));
    var target = hit ? hit.y + player.ellipsoid.y + FLOAT : null;
    var y = player.position.y;
    if (target !== null && target - y >= -0.02 && target - y < 0.7) {
      player.position.y = target;
      vy = 0;
    } else if (target === null || target < y) {
      vy = Math.max(vy - 9.81 * dt, -40);
      var ny = y + vy * dt;
      if (target !== null && ny <= target) { ny = target; vy = 0; }
      player.position.y = ny;
    } else {
      vy = 0; // the floor under us is far above (we are inside something): stay put
    }
    if (player.position.y < world.min.y - Math.max(30, world.size)) {
      if (!walkStart()) setMode('fly');
    }
    fly.position.set(player.position.x, player.position.y + EYE, player.position.z);
  }

  function stepFly(dt, mx, my, mv) {
    var f = fly.getDirection(BABYLON.Axis.Z), r = fly.getDirection(BABYLON.Axis.X);
    var v = f.scale(my).add(r.scale(mx));
    v.y += mv;
    fly.position.addInPlace(v.scale(flySpeed * dt));
  }

  scene.onBeforeRenderObservable.add(function () {
    if (mode === 'orbit') return;
    var dt = Math.min(engine.getDeltaTime() / 1000, 0.05);
    var ka = keyAxis();
    var mx = Math.max(-1, Math.min(1, move.x + ka.x));
    var my = Math.max(-1, Math.min(1, move.y + ka.y));
    if (mode === 'walk') stepWalk(dt, mx, my);
    else stepFly(dt, mx, my, Math.max(-1, Math.min(1, vertical + ka.v)));
  });

  // ---------------------------------------------------------------- stats + render loop
  var stats = { meshes: 0, tris: 0 };
  setInterval(function () {
    if (!stats.meshes) return;
    var t = stats.tris >= 1e6 ? (stats.tris / 1e6).toFixed(1) + 'M'
      : stats.tris >= 1000 ? Math.round(stats.tris / 1000) + 'k' : String(stats.tris);
    $('stats').textContent = Math.round(engine.getFps()) + ' fps · ' + stats.meshes + ' meshes · ' + t + ' triangles';
  }, 600);

  engine.runRenderLoop(function () { scene.render(); });
  window.addEventListener('resize', function () { engine.resize(); });

  // ---------------------------------------------------------------- self-test (CI / local only)
  function brightness() {
    var gl = engine._gl;
    if (!gl) return -1;
    var w = engine.getRenderWidth(), h = engine.getRenderHeight();
    var px = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    var sum = 0, n = 0;
    for (var i = 0; i < px.length; i += 4 * 97) { sum += (px[i] + px[i + 1] + px[i + 2]) / 3; n++; }
    return n ? sum / n : -1;
  }
  function selfTest() {
    try {
      testLog.meshes = levelMeshes.length;
      testLog.size = +world.size.toFixed(2);
      testLog.min = [world.min.x, world.min.y, world.min.z].map(function (v) { return +v.toFixed(2); });
      testLog.max = [world.max.x, world.max.y, world.max.z].map(function (v) { return +v.toFixed(2); });
      testLog.materials = scene.materials.length;
      testLog.textures = scene.textures.length;
      testLog.babylon = BABYLON.Engine.Version;
      scene.render();
      testLog.brightOrbitSimple = +brightness().toFixed(1);
      applyLook('original');
      scene.render();
      testLog.brightOrbitOriginal = +brightness().toFixed(1);
      applyLook('simple');
      setMode('walk');
      testLog.walkMode = mode;
      var p = function () { return [player.position.x, player.position.y, player.position.z].map(function (v) { return +v.toFixed(2); }); };
      testLog.walkStart = p();
      var i;
      for (i = 0; i < 30; i++) stepWalk(1 / 30, 0, 0);
      testLog.settledY = +player.position.y.toFixed(2);
      // face the middle of the level, then walk for 12 s (long enough to reach a wall)
      fly.setTarget(new BABYLON.Vector3(world.center.x, fly.position.y, world.center.z));
      var ys = [];
      for (i = 0; i < 360; i++) { stepWalk(1 / 30, 0, 1); if (i % 60 === 0) ys.push(+player.position.y.toFixed(2)); }
      testLog.walkYs = ys;
      testLog.walkSpeed = +walkSpeed.toFixed(2);
      testLog.walkEnd = p();
      for (i = 0; i < 60; i++) stepWalk(1 / 30, 1, 1); // diagonal into the wall: should slide sideways
      testLog.slideEnd = p();
      var dx = player.position.x - testLog.walkStart[0], dz = player.position.z - testLog.walkStart[2];
      testLog.walked = +Math.sqrt(dx * dx + dz * dz).toFixed(2);
      testLog.fellThrough = player.position.y < world.min.y - 1;
      scene.render();
      testLog.brightWalk = +brightness().toFixed(1);
      setMode('fly');
      var y0 = fly.position.y;
      for (i = 0; i < 15; i++) stepFly(1 / 30, 0, 0, 1);
      testLog.flyRose = +(fly.position.y - y0).toFixed(2);
      testLog.ok = testLog.walkMode === 'walk' && !testLog.fellThrough && testLog.brightOrbitSimple > 3;
    } catch (e) {
      testLog.error = String(e && e.stack || e);
    }
    report({});
  }
})();
