// Sparks, fire, smoke, tracers, bullet holes and broken walls.
import * as T from 'three';

export function glowMat(o) { // adds light on top of the camera picture without darkening it
  return new T.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor, toneMapped: false, ...o });
}
const canvas = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; };
const R = (a, b) => a + Math.random() * (b - a);

function noiseTex(n = 128) { // tileable cloud noise
  const d = new Uint8Array(n * n * 4), oct = [4, 8, 16, 32].map(k => ({ k, g: Float32Array.from({ length: k * k }, Math.random) }));
  const sm = t => t * t * (3 - 2 * t);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let v = 0, a = 0.53; for (const { k, g } of oct) { const u = x / n * k, w = y / n * k, i = u | 0, j = w | 0, fu = sm(u - i), fw = sm(w - j), G = (p, q) => g[(q % k) * k + p % k]; v += a * ((G(i, j) * (1 - fu) + G(i + 1, j) * fu) * (1 - fw) + (G(i, j + 1) * (1 - fu) + G(i + 1, j + 1) * fu) * fw); a *= 0.5; }
    const o = (y * n + x) * 4; d[o] = d[o + 1] = d[o + 2] = v * 255; d[o + 3] = 255;
  }
  const t = new T.DataTexture(d, n, n); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

function holeTex(s, big) { // a hole punched in plaster: dark centre, broken rim, cracks
  return canvas(s, s, (c, w) => {
    const m = w / 2, r0 = w * (big ? 0.23 : 0.13), n = big ? 34 : 16, pts = Array.from({ length: n }, (_, i) => { const a = i / n * 6.283, r = r0 * R(0.74, 1.22); return [m + Math.cos(a) * r, m + Math.sin(a) * r]; });
    const path = k => { c.beginPath(); pts.forEach(([x, y], i) => { const X = m + (x - m) * k, Y = m + (y - m) * k; i ? c.lineTo(X, Y) : c.moveTo(X, Y); }); c.closePath(); };
    c.lineCap = 'round';
    for (let i = 0; i < (big ? 17 : 7); i++) { let a = R(0, 6.283), x = m + Math.cos(a) * r0, y = m + Math.sin(a) * r0, l = R(0.3, 1) * (m - r0), wd = big ? 3.4 : 1.6; while (l > 0) { const st = R(4, 13) * w / 256, nx = x + Math.cos(a) * st, ny = y + Math.sin(a) * st; c.strokeStyle = 'rgba(14,11,9,.78)'; c.lineWidth = wd * w / 256; c.beginPath(); c.moveTo(x, y); c.lineTo(nx, ny); c.stroke(); c.strokeStyle = 'rgba(255,250,240,.28)'; c.lineWidth = wd * 0.5 * w / 256; c.beginPath(); c.moveTo(x + 1.4, y + 1.6); c.lineTo(nx + 1.4, ny + 1.6); c.stroke(); x = nx; y = ny; a += R(-0.6, 0.6); wd *= 0.9; l -= st; if (Math.hypot(x - m, y - m) > m * 0.94) break; } }
    const g = c.createRadialGradient(m, m, r0 * 0.6, m, m, r0 * 2); g.addColorStop(0, 'rgba(20,15,11,.55)'); g.addColorStop(1, 'rgba(20,15,11,0)'); c.fillStyle = g; c.fillRect(0, 0, w, w);
    path(1.3); c.fillStyle = '#b9ae9d'; c.fill(); path(1.19); c.fillStyle = '#8d8171'; c.fill(); c.save(); path(1.3); c.clip();
    for (let i = 0; i < (big ? 900 : 120); i++) { c.fillStyle = Math.random() < 0.5 ? 'rgba(60,46,36,.35)' : 'rgba(235,226,210,.35)'; c.fillRect(R(0, w), R(0, w), R(1, 3.5), R(1, 3.5)); } c.restore();
    if (big) { c.save(); path(1.1); c.clip(); for (let y = m - r0 * 1.4, k = 0; y < m + r0 * 1.4; y += w * 0.062, k++) for (let x = m - r0 * 1.5 - (k % 2) * w * 0.07; x < m + r0 * 1.5; x += w * 0.14) { const v = R(0.8, 1.1); c.fillStyle = `rgb(${128 * v | 0},${62 * v | 0},${44 * v | 0})`; c.fillRect(x, y, w * 0.13, w * 0.053); } c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(0, 0, w, w); c.restore(); }
    path(big ? 0.9 : 0.86); c.fillStyle = '#060504'; c.shadowColor = '#000'; c.shadowBlur = w * 0.05; c.fill(); c.shadowBlur = 0;
    if (big) { c.save(); path(0.9); c.clip(); const h = c.createLinearGradient(0, m - r0, 0, m + r0); h.addColorStop(0, 'rgba(255,96,40,.0)'); h.addColorStop(1, 'rgba(255,96,40,.20)'); c.fillStyle = h; c.fillRect(0, 0, w, w); c.restore(); }
  });
}

const V = new T.Vector3(), W = new T.Vector3();

export class FX {
  constructor(scene, low) {
    this.scene = scene; this.low = low; const NS = this.NS = low ? 180 : 420, NP = this.NP = low ? 90 : 190;
    this.sp = { p: new Float32Array(NS * 3), v: new Float32Array(NS * 3), l: new Float32Array(NS), m: new Float32Array(NS).fill(1), c: new Float32Array(NS * 3), i: 0 };
    const g = this.sg = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(NS * 6), 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('color', new T.BufferAttribute(new Float32Array(NS * 6), 3).setUsage(T.DynamicDrawUsage));
    const ls = new T.LineSegments(g, new T.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor })); ls.frustumCulled = false; scene.add(ls);

    const q = this.pg = new T.InstancedBufferGeometry(); q.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); q.setIndex([0, 1, 2, 0, 2, 3]);
    const at = (n, k) => { const a = new T.InstancedBufferAttribute(new Float32Array(NP * k), k).setUsage(T.DynamicDrawUsage); q.setAttribute(n, a); return a.array; };
    this.pp = { pos: at('iP', 3), a: at('iA', 4), c: at('iC', 4), v: new Float32Array(NP * 3), t: new Float32Array(NP).fill(9), d: new Float32Array(NP).fill(1), s0: new Float32Array(NP), s1: new Float32Array(NP), sp: new Float32Array(NP), up: new Float32Array(NP), i: 0 }; q.instanceCount = NP;
    const pm = new T.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.OneFactor, blendDstAlpha: T.OneMinusSrcAlphaFactor, uniforms: { n: { value: noiseTex() } },
      vertexShader: `attribute vec3 iP;attribute vec4 iA;attribute vec4 iC;varying vec2 u;varying vec4 a,c;void main(){u=position.xy;a=iA;c=iC;float s=sin(iA.y),k=cos(iA.y);vec4 m=modelViewMatrix*vec4(iP,1.);m.xy+=mat2(k,s,-s,k)*position.xy*iA.x;gl_Position=iA.z>=1.?vec4(2.,2.,2.,1.):projectionMatrix*m;}`,
      fragmentShader: `precision mediump float;uniform sampler2D n;varying vec2 u;varying vec4 a,c;
void main(){float r=length(u);if(r>1.)discard;float t=a.z;vec2 o=vec2(a.y*1.7,a.y*.9);float d=texture2D(n,u*.34+o+t*.05).r*.62+texture2D(n,u*.8-o).r*.38;
float body=smoothstep(1.,.15,r+(d-.5)*.9);
if(c.a<0.){ // fire: white-hot, orange, then soot
 float e=smoothstep(t*1.15-.16,t*1.15+.2,d+.28*(1.-r));float h=clamp(e*(1.35-t*1.7)*body+(1.-r)*.35*(1.-t*2.),0.,1.);
 vec3 f=vec3(1.,.26,.045)*h*1.15+vec3(1.,.66,.26)*smoothstep(.55,1.,h)*.62;float soot=body*e*smoothstep(.12,.5,t)*(1.-t)*.85;
 gl_FragColor=vec4(f*step(.01,h)+vec3(.05,.045,.04)*soot,soot);}
else{float e=smoothstep(t*.9-.1,t*.9+.35,d+.15);float al=body*e*c.a*(1.-t)*min(1.,t*14.);vec3 l=c.rgb*(.62+.55*d+.18*u.y);gl_FragColor=vec4(l*al,al);}}` });
    const pmesh = new T.Mesh(q, pm); pmesh.frustumCulled = false; pmesh.renderOrder = 6; scene.add(pmesh);

    this.small = [0, 1, 2].map(() => holeTex(128, false)); this.bigHole = [0, 1].map(() => holeTex(low ? 256 : 512, true)); this.decals = []; this.plane = new T.PlaneGeometry(1, 1);
    const bl = canvas(128, 128, (c, w) => { const g2 = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); g2.addColorStop(0, '#fff'); g2.addColorStop(0.16, 'rgba(255,236,200,.95)'); g2.addColorStop(0.4, 'rgba(255,150,60,.35)'); g2.addColorStop(1, 'rgba(255,90,20,0)'); c.fillStyle = g2; c.fillRect(0, 0, w, w); }); this.glowTex = bl;
    this.flashTex = [0, 1, 2].map(() => canvas(128, 128, (c, w) => { const m = w / 2; c.globalCompositeOperation = 'lighter'; for (let i = 0; i < 13; i++) { const a = R(0, 6.283), l = R(0.35, 1) * m, b = R(0.05, 0.16); const g3 = c.createRadialGradient(m, m, 0, m, m, l); g3.addColorStop(0, 'rgba(255,240,205,.95)'); g3.addColorStop(0.5, 'rgba(255,170,70,.55)'); g3.addColorStop(1, 'rgba(255,90,20,0)'); c.fillStyle = g3; c.beginPath(); c.moveTo(m, m); c.arc(m, m, l, a - b, a + b); c.fill(); } }));
    this.shadowTex = canvas(64, 64, (c, w) => { const g4 = c.createRadialGradient(32, 32, 0, 32, 32, 32); g4.addColorStop(0, 'rgba(0,0,0,.55)'); g4.addColorStop(0.5, 'rgba(0,0,0,.25)'); g4.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g4; c.fillRect(0, 0, w, w); });
    this.tr = Array.from({ length: 8 }, () => { const m = new T.Mesh(new T.PlaneGeometry(1, 1), glowMat({ color: 0xffb060, side: T.DoubleSide })); m.visible = false; m.frustumCulled = false; scene.add(m); return { m, t: 1 }; }); this.ti = 0;
    this.ring = new T.Mesh(new T.RingGeometry(0.955, 1, 72), glowMat({ color: 0xffc890, side: T.DoubleSide })); this.ring.visible = false; scene.add(this.ring); this.rt = 1;
    this.light = new T.PointLight(0xffa050, 0, 7, 1.6); scene.add(this.light); this.lp = 0;
  }
  spark(p, n, speed, color, dir, spread = 1, life = 0.5) {
    const s = this.sp, c = new T.Color(color);
    for (let k = 0; k < n; k++) { const i = s.i = (s.i + 1) % this.NS, o = i * 3; V.set(R(-1, 1), R(-1, 1), R(-1, 1)).normalize().multiplyScalar(spread); if (dir) V.add(dir); V.multiplyScalar(speed * R(0.3, 1.1)); s.p[o] = p.x; s.p[o + 1] = p.y; s.p[o + 2] = p.z; s.v[o] = V.x; s.v[o + 1] = V.y; s.v[o + 2] = V.z; s.l[i] = s.m[i] = life * R(0.4, 1.1); const b = R(0.8, 2.4); s.c[o] = c.r * b; s.c[o + 1] = c.g * b; s.c[o + 2] = c.b * b; }
  }
  puff(p, { s0 = 0.1, s1 = 0.4, d = 1, col = 0x888888, a = 0.5, v = null, up = 0.15, fire = false, j = 0 }) {
    const P = this.pp, i = P.i = (P.i + 1) % this.NP, o = i * 3, c = new T.Color(col); P.pos[o] = p.x + R(-j, j); P.pos[o + 1] = p.y + R(-j, j); P.pos[o + 2] = p.z + R(-j, j); P.v[o] = (v ? v.x : 0) + R(-j, j); P.v[o + 1] = (v ? v.y : 0) + R(-j, j); P.v[o + 2] = (v ? v.z : 0) + R(-j, j);
    P.t[i] = 0; P.d[i] = d * R(0.8, 1.2); P.s0[i] = s0; P.s1[i] = s1 * R(0.8, 1.2); P.a[i * 4 + 1] = R(0, 6.28); P.sp[i] = R(-0.7, 0.7); P.up[i] = up; P.c[i * 4] = c.r; P.c[i * 4 + 1] = c.g; P.c[i * 4 + 2] = c.b; P.c[i * 4 + 3] = fire ? -1 : a;
  }
  boom(p, s) {
    const k = this.low ? 0.6 : 1;
    for (let i = 0; i < 9 * k; i++) this.puff(p, { fire: true, s0: 0.10 * s, s1: 0.42 * s, d: 0.62, j: 0.16 * s, up: 0.3 });
    for (let i = 0; i < 8 * k; i++) this.puff(p, { s0: 0.16 * s, s1: 0.62 * s, d: 1.9, col: 0x3a3632, a: 0.62, j: 0.22 * s, up: 0.34 });
    this.spark(p, 46 * k, 3.6 * s, 0xffa040, null, 1, 0.75); this.ring.position.copy(p); this.ring.visible = true; this.rt = 0; this.rs = s * 0.9; this.flash(p, 26 * s);
  }
  flash(p, i) { this.light.position.copy(p); this.light.intensity = Math.max(this.light.intensity, i); }
  tracer(a, b, color = 0xffb868, w = 0.007) { const t = this.tr[this.ti = (this.ti + 1) % this.tr.length]; t.a = a.clone(); t.b = b.clone(); t.t = 0; t.w = w; t.m.material.color.set(color); t.m.visible = true; }
  decal(p, n, size, big) {
    const m = new T.Mesh(this.plane, new T.MeshBasicMaterial({ map: (big ? this.bigHole : this.small)[Math.random() * (big ? 2 : 3) | 0], transparent: true, depthWrite: false, toneMapped: false })); m.position.copy(p); m.lookAt(V.copy(p).add(n)); m.rotateZ(R(0, 6.28)); if (big) m.rotation.z = R(-0.3, 0.3); m.scale.setScalar(size); m.renderOrder = -2; m.userData = { t: 0, life: big ? 14 : 9, s: size, big }; this.scene.add(m); this.decals.push(m);
    if (this.decals.length > 26) { const o = this.decals.shift(); this.scene.remove(o); o.material.dispose(); }
  }
  wallHit(p, n) { this.decal(p, n, R(0.10, 0.15)); for (let i = 0; i < 3; i++) this.puff(p, { s0: 0.02, s1: 0.14, d: 0.7, col: 0xcfc4b4, a: 0.5, v: W.copy(n).multiplyScalar(0.6), up: 0.05, j: 0.03 }); this.spark(p, 6, 2, 0xffc080, n, 0.7, 0.3); }
  breach(p, n, s = 1) { this.decal(p, n, 1.5 * s, true); for (let i = 0; i < (this.low ? 9 : 18); i++) this.puff(p, { s0: 0.12, s1: 0.6 * s, d: 1.7, col: 0xb8ac9b, a: 0.55, v: W.copy(n).multiplyScalar(R(0.3, 1.5)), up: 0.06, j: 0.28 * s }); this.spark(p, 30, 3.4, 0xffa860, n, 0.9, 0.6); this.flash(W.copy(p).addScaledVector(n, 0.3), 14); }
  clear() { for (const m of this.decals) { this.scene.remove(m); m.material.dispose(); } this.decals = []; this.sp.l.fill(0); this.pp.t.fill(9); }
  update(dt, eye) {
    const s = this.sp, pa = this.sg.attributes.position.array, ca = this.sg.attributes.color.array;
    for (let i = 0; i < this.NS; i++) { const o = i * 3, q = i * 6; if (s.l[i] <= 0) { ca.fill(0, q, q + 6); continue; } s.l[i] -= dt; s.v[o + 1] -= 6.5 * dt; const dr = 1 - 1.4 * dt; for (let k = 0; k < 3; k++) { s.v[o + k] *= dr; s.p[o + k] += s.v[o + k] * dt; pa[q + k] = s.p[o + k]; pa[q + 3 + k] = s.p[o + k] - s.v[o + k] * 0.028; } if (s.p[o + 1] < -1.38) { s.p[o + 1] = -1.38; s.v[o + 1] *= -0.4; } const f = Math.max(0, s.l[i] / s.m[i]); for (let k = 0; k < 3; k++) { ca[q + k] = s.c[o + k] * f * (k ? 0.35 + 0.65 * f : 1); ca[q + 3 + k] = 0; } }
    this.sg.attributes.position.needsUpdate = this.sg.attributes.color.needsUpdate = true;
    const P = this.pp; for (let i = 0; i < this.NP; i++) { P.t[i] += dt / P.d[i]; const t = P.t[i], o = i * 3, a = i * 4; P.a[a + 2] = Math.min(1, t); if (t >= 1) continue; const e = 1 - Math.pow(1 - t, 3); P.a[a] = P.s0[i] + (P.s1[i] - P.s0[i]) * e; P.a[a + 1] += P.sp[i] * dt; const dr = Math.exp(-2.6 * dt); for (let k = 0; k < 3; k++) { P.v[o + k] *= dr; P.pos[o + k] += P.v[o + k] * dt; } P.pos[o + 1] += P.up[i] * dt; }
    for (const n of ['iP', 'iA', 'iC']) this.pg.attributes[n].needsUpdate = true;
    for (const t of this.tr) { if (t.t >= 1) continue; t.t += dt / 0.075; if (t.t >= 1) { t.m.visible = false; continue; } const A = V.lerpVectors(t.a, t.b, Math.min(0.9, t.t * 0.8)), C = W.lerpVectors(t.a, t.b, Math.min(1, t.t * 0.8 + 0.4)), m = t.m, d = C.clone().sub(A), L = d.length(); d.normalize(); const mid = A.clone().add(C).multiplyScalar(0.5), sd = d.clone().cross(eye.clone().sub(mid)).normalize(), nn = sd.clone().cross(d); m.matrixAutoUpdate = false; m.matrix.makeBasis(sd.multiplyScalar(t.w), d.multiplyScalar(L), nn).setPosition(mid); m.material.opacity = 1 - t.t; }
    if (this.rt < 1) { this.rt += dt / 0.28; this.ring.lookAt(eye); this.ring.scale.setScalar(this.rs * (0.15 + this.rt * 0.95)); this.ring.material.opacity = Math.max(0, 0.42 * (1 - this.rt) * (1 - this.rt)); if (this.rt >= 1) this.ring.visible = false; }
    this.light.intensity *= Math.exp(-dt * 15);
    for (const m of this.decals) { const u = m.userData; u.t += dt; m.material.opacity = Math.min(1, (u.life - u.t) / 1.5); if (u.big) m.scale.setScalar(u.s * Math.min(1, 0.4 + u.t * 7)); } while (this.decals.length && this.decals[0].userData.t > this.decals[0].userData.life) { const o = this.decals.shift(); this.scene.remove(o); o.material.dispose(); }
  }
}
export { canvas, R };
