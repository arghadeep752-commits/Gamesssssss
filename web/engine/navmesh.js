// Navigation like Unity's AI Navigation: the NavMesh is baked from the static colliders of the scene into a
// 2.5D walkable grid (a height per cell), agents find paths with A* and follow them with steering and
// avoidance. API: NavMeshAgent, NavMeshObstacle, NavMesh.SamplePosition/CalculatePath/Raycast/FindClosestEdge,
// NavMeshPath, NavMeshHit, NavMeshPathStatus.
import * as THREE from './lib/three/three.module.js';
import { ctx, Behaviour, registerComponent, Time } from './core.js';
import { Vector3, Quaternion } from './math.js';
import { Collider, BoxCollider, SphereCollider, CapsuleCollider, MeshCollider, CharacterController, Rigidbody } from './physics.js';

const isRef = (o) => o !== null && typeof o === 'object' && Object.getOwnPropertyDescriptor(o, 'v') && typeof Object.getOwnPropertyDescriptor(o, 'v').get === 'function';
export const NavMeshPathStatus = { PathComplete: 0, PathPartial: 1, PathInvalid: 2 };
export const ObstacleAvoidanceType = { NoObstacleAvoidance: 0, LowQualityObstacleAvoidance: 1, MedQualityObstacleAvoidance: 2, GoodQualityObstacleAvoidance: 3, HighQualityObstacleAvoidance: 4 };
export const NavMeshObstacleShape = { Capsule: 0, Box: 1 };
export class NavMeshHit { constructor() { this.position = new Vector3(); this.normal = new Vector3(0, 1, 0); this.distance = Infinity; this.mask = 0; this.hit = false; } }
export class NavMeshPath {
  constructor() { this.corners = []; this.status = NavMeshPathStatus.PathInvalid; }
  ClearCorners() { this.corners = []; this.status = NavMeshPathStatus.PathInvalid; }
  GetCornersNonAlloc(arr) { const n = Math.min(arr.length, this.corners.length); for (let i = 0; i < n; i++) arr[i] = this.corners[i].clone(); return n; }
}

export const DEFAULT_NAV_SETTINGS = { agentRadius: 0.5, agentHeight: 2, maxSlope: 45, stepHeight: 0.4, cellSize: 0 };

/* ------------------------------------------------------------------ bake */
// world-space triangles (Unity space) of one collider, or null if it does not take part
function colliderTriangles(c) {
  const t = c.transform, tris = [];
  const P = (x, y, z) => t.TransformPoint(new Vector3(x, y, z));
  const box = (cx, cy, cz, hx, hy, hz) => {
    const v = []; for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) v.push(P(cx + sx * hx, cy + sy * hy, cz + sz * hz));
    // v index = (sx>0)*4 + (sy>0)*2 + (sz>0)
    const q = (a, b, c2, d) => { tris.push([v[a], v[b], v[c2]], [v[a], v[c2], v[d]]); };
    q(2, 3, 7, 6); q(0, 4, 5, 1); q(0, 1, 3, 2); q(4, 6, 7, 5); q(0, 2, 6, 4); q(1, 5, 7, 3);
  };
  if (c instanceof BoxCollider) { const ce = c._center, s = c._size; box(ce.x, ce.y, ce.z, s.x / 2, s.y / 2, s.z / 2); return tris; }
  if (c instanceof SphereCollider) { const ce = c._center, r = c._radius; box(ce.x, ce.y, ce.z, r * 0.8, r, r * 0.8); return tris; }
  if (c instanceof CapsuleCollider) { const ce = c._center, r = c._radius, h = Math.max(c._height / 2, r); const d = c._dir; box(ce.x, ce.y, ce.z, d === 0 ? h : r * 0.85, d === 1 ? h : r * 0.85, d === 2 ? h : r * 0.85); return tris; }
  if (c instanceof MeshCollider) {
    const mesh = c.sharedMesh; if (!mesh) return null;
    const b = mesh.$builtin;
    if (b === 'Plane') { const v = [P(-5, 0, -5), P(5, 0, -5), P(5, 0, 5), P(-5, 0, 5)]; tris.push([v[0], v[2], v[1]], [v[0], v[3], v[2]]); return tris; }
    if (b === 'Quad') { const v = [P(-0.5, -0.5, 0), P(0.5, -0.5, 0), P(0.5, 0.5, 0), P(-0.5, 0.5, 0)]; tris.push([v[0], v[1], v[2]], [v[0], v[2], v[3]]); return tris; }
    if (b === 'Cube') { box(0, 0, 0, 0.5, 0.5, 0.5); return tris; }
    if (b === 'Sphere') { box(0, 0, 0, 0.4, 0.5, 0.4); return tris; }
    if (b === 'Cylinder' || b === 'Capsule') { box(0, 0, 0, 0.45, 1, 0.45); return tris; }
    const go = c.gameObject; const r = go.GetComponent(ctx.engine.typeByName('MeshRenderer'));
    go.obj3d.updateWorldMatrix(true, true);
    const v = new THREE.Vector3();
    const collect = (geom, m) => {
      const pos = geom.attributes.position; if (!pos) return; const idx = geom.index; const n = idx ? idx.count : pos.count;
      const get = (i) => { v.fromBufferAttribute(pos, i).applyMatrix4(m); return new Vector3(v.x, v.y, -v.z); };
      for (let i = 0; i + 2 < n; i += 3) { const a = idx ? idx.getX(i) : i, bb = idx ? idx.getX(i + 1) : i + 1, cc = idx ? idx.getX(i + 2) : i + 2; tris.push([get(a), get(cc), get(bb)]); }
    };
    if (r && r.holder) r.holder.traverse(n => { if (n.isMesh && n.geometry && !n.isSkinnedMesh) collect(n.geometry, n.matrixWorld); });
    else if (mesh.geometry) collect(mesh.geometry, go.obj3d.matrixWorld);
    return tris.length ? tris : null;
  }
  return null;
}
function movable(go) {
  for (let t = go.transform; t; t = t._parent) {
    const g = t.gameObject;
    const rb = g.GetComponent(Rigidbody); if (rb && !rb.isKinematic) return true;
    if (g.GetComponent(CharacterController) || g.GetComponent(NavMeshAgent)) return true;
    if (g.GetComponent(NavMeshObstacle)) return true; // obstacles are handled dynamically
  }
  return false;
}

export class NavGrid {
  constructor(settings = {}) {
    const s = { ...DEFAULT_NAV_SETTINGS, ...settings };
    this.radius = +s.agentRadius; this.height = +s.agentHeight; this.slope = +s.maxSlope; this.step = +s.stepHeight; this.cellWanted = +s.cellSize || 0;
    this.ready = false; this.version = 0;
  }
  bake(engine) {
    const t0 = performance.now();
    const tris = [];
    for (const g of engine.allObjects()) {
      if (!g._activeH || movable(g)) continue;
      for (const c of g.components) {
        if (!(c instanceof Collider) || c instanceof CharacterController || !c._enabled || c._trigger) continue;
        let tt = null; try { tt = colliderTriangles(c); } catch (e) { tt = null; }
        if (tt) for (const tri of tt) tris.push(tri);
      }
    }
    this.tris = tris.length;
    if (!tris.length) { this.ready = true; this.empty = true; this.nx = this.nz = 0; return; }
    let mnx = Infinity, mnz = Infinity, mxx = -Infinity, mxz = -Infinity;
    for (const tri of tris) for (const p of tri) { if (p.x < mnx) mnx = p.x; if (p.x > mxx) mxx = p.x; if (p.z < mnz) mnz = p.z; if (p.z > mxz) mxz = p.z; }
    mnx -= 1; mnz -= 1; mxx += 1; mxz += 1;
    const area = (mxx - mnx) * (mxz - mnz);
    const cs = this.cellWanted > 0 ? this.cellWanted : Math.min(1.5, Math.max(0.25, Math.max(this.radius / 2, Math.sqrt(area / 60000))));
    const nx = Math.max(1, Math.ceil((mxx - mnx) / cs)), nz = Math.max(1, Math.ceil((mxz - mnz) / cs));
    this.cs = cs; this.ox = mnx; this.oz = mnz; this.nx = nx; this.nz = nz;
    const N = nx * nz;
    const floors = new Array(N); const ceils = new Array(N); const spans = new Array(N);
    const cosSlope = Math.cos(this.slope * Math.PI / 180);
    for (const [a, b, c] of tris) {
      const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
      let nX = uy * vz - uz * vy, nY = uz * vx - ux * vz, nZ = ux * vy - uy * vx; const nl = Math.hypot(nX, nY, nZ); if (nl < 1e-9) continue; nX /= nl; nY /= nl; nZ /= nl;
      const x0 = Math.max(0, Math.floor((Math.min(a.x, b.x, c.x) - mnx) / cs)), x1 = Math.min(nx - 1, Math.floor((Math.max(a.x, b.x, c.x) - mnx) / cs));
      const z0 = Math.max(0, Math.floor((Math.min(a.z, b.z, c.z) - mnz) / cs)), z1 = Math.min(nz - 1, Math.floor((Math.max(a.z, b.z, c.z) - mnz) / cs));
      if (Math.abs(nY) >= cosSlope) {
        // walkable surface (either facing up or down: down-facing ones are ceilings and block)
        for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
          const px = mnx + (x + 0.5) * cs, pz = mnz + (z + 0.5) * cs;
          if (!pointInTri(px, pz, a, b, c)) continue;
          const y = a.y - (nX * (px - a.x) + nZ * (pz - a.z)) / nY;
          const i = z * nx + x;
          if (nY > 0) (floors[i] || (floors[i] = [])).push(y); else (ceils[i] || (ceils[i] = [])).push(y);
        }
      } else {
        const ymin = Math.min(a.y, b.y, c.y), ymax = Math.max(a.y, b.y, c.y);
        for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
          const sx = mnx + x * cs, sz = mnz + z * cs;
          if (!triOverlapsSquare(a, b, c, sx, sz, cs)) continue;
          const i = z * nx + x; (spans[i] || (spans[i] = [])).push(ymin, ymax);
        }
      }
    }
    // choose each cell's floor: the lowest surface with room for the agent above it
    const H = new Float32Array(N).fill(NaN), walk = new Uint8Array(N);
    const step = this.step, head = this.height;
    for (let i = 0; i < N; i++) {
      const f = floors[i]; if (!f) continue;
      f.sort((p, q) => p - q);
      let sp = spans[i];
      // a downward face (the bottom of a box) and the next upward face above it enclose a solid
      const cl = ceils[i];
      if (cl) { sp = sp ? sp.slice() : []; for (const c of cl) { let top = Infinity; for (const y of f) if (y > c + 0.02 && y < top) top = y; sp.push(c - 0.01, top === Infinity ? c + 1e4 : top); } }
      for (let k = 0; k < f.length; k++) {
        let h = f[k];
        // surfaces within a step above are the same floor (a bump the agent steps onto)
        while (k + 1 < f.length && f[k + 1] - h <= step) h = f[++k];
        let ok = true;
        for (let m = k + 1; m < f.length && ok; m++) if (f[m] > h + 0.02 && f[m] < h + head) ok = false;
        if (ok && sp) for (let m = 0; m < sp.length; m += 2) { if (sp[m + 1] > h + step && sp[m] < h + head) { ok = false; break; } }
        if (ok) { H[i] = h; walk[i] = 1; break; }
      }
    }
    // erode by the agent radius: distance (in cells) to the nearest unwalkable cell or ledge
    const maxClimb = Math.max(step, cs * Math.tan(this.slope * Math.PI / 180) * 1.2);
    const edge = new Uint8Array(N);
    for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
      const i = z * nx + x; if (!walk[i]) continue;
      if (x === 0 || z === 0 || x === nx - 1 || z === nz - 1) { edge[i] = 1; continue; }
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const j = i + dz * nx + dx; if (!walk[j] || Math.abs(H[j] - H[i]) > maxClimb) { edge[i] = 1; break; } }
    }
    const dist = new Float32Array(N).fill(1e9);
    for (let i = 0; i < N; i++) if (!walk[i] || edge[i]) dist[i] = walk[i] ? 0.5 : 0;
    // two-pass chamfer distance transform (3-4 approx)
    const D1 = 1, D2 = Math.SQRT2;
    for (let z = 0; z < nz; z++) for (let x = 0; x < nx; x++) {
      const i = z * nx + x; let d = dist[i]; if (d === 0) continue;
      if (x > 0) d = Math.min(d, dist[i - 1] + D1); if (z > 0) d = Math.min(d, dist[i - nx] + D1);
      if (x > 0 && z > 0) d = Math.min(d, dist[i - nx - 1] + D2); if (x < nx - 1 && z > 0) d = Math.min(d, dist[i - nx + 1] + D2);
      dist[i] = d;
    }
    for (let z = nz - 1; z >= 0; z--) for (let x = nx - 1; x >= 0; x--) {
      const i = z * nx + x; let d = dist[i]; if (d === 0) continue;
      if (x < nx - 1) d = Math.min(d, dist[i + 1] + D1); if (z < nz - 1) d = Math.min(d, dist[i + nx] + D1);
      if (x < nx - 1 && z < nz - 1) d = Math.min(d, dist[i + nx + 1] + D2); if (x > 0 && z < nz - 1) d = Math.min(d, dist[i + nx - 1] + D2);
      dist[i] = d;
    }
    const rc = this.radius / cs;
    for (let i = 0; i < N; i++) if (walk[i] && dist[i] < rc) walk[i] = 0;
    this.H = H; this.walk = walk; this.dyn = new Uint8Array(N); this.maxClimb = maxClimb;
    this.ready = true; this.empty = false; this.version++;
    this.bakeMs = performance.now() - t0;
    let w = 0; for (let i = 0; i < N; i++) w += walk[i]; this.walkable = w;
    this.scratch = null;
  }
  idx(x, z) { return z * this.nx + x; }
  cellOf(px, pz) { return [Math.floor((px - this.ox) / this.cs), Math.floor((pz - this.oz) / this.cs)]; }
  inside(x, z) { return x >= 0 && z >= 0 && x < this.nx && z < this.nz; }
  ok(i) { return this.walk[i] === 1 && this.dyn[i] === 0; }
  center(x, z) { const i = this.idx(x, z); return new Vector3(this.ox + (x + 0.5) * this.cs, this.H[i], this.oz + (z + 0.5) * this.cs); }
  heightAt(px, pz) { const [x, z] = this.cellOf(px, pz); if (!this.inside(x, z)) return NaN; return this.H[this.idx(x, z)]; }
  canStep(i, j) { return Math.abs(this.H[i] - this.H[j]) <= this.maxClimb; }
  // nearest walkable cell within maxDist of p (vertical distance counts too)
  nearest(p, maxDist = Infinity) {
    if (!this.ready || this.empty) return null;
    const [cx, cz] = this.cellOf(p.x, p.z); const rMax = Math.min(Math.ceil(maxDist / this.cs) + 1, Math.max(this.nx, this.nz));
    let best = null, bd = Infinity;
    for (let r = 0; r <= rMax; r++) {
      if (best && (r - 1) * this.cs > bd) break;
      for (let z = cz - r; z <= cz + r; z++) for (let x = cx - r; x <= cx + r; x++) {
        if (Math.max(Math.abs(x - cx), Math.abs(z - cz)) !== r || !this.inside(x, z)) continue;
        const i = this.idx(x, z); if (!this.ok(i)) continue;
        const c = this.center(x, z); const d = Math.hypot(c.x - p.x, (c.y - p.y) * 0.5, c.z - p.z);
        if (d < bd) { bd = d; best = { x, z, i, pos: c, dist: Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z) }; }
      }
    }
    if (!best || best.dist > maxDist + this.cs) return null;
    // keep the exact point when it is inside its cell
    const [px, pz] = this.cellOf(p.x, p.z);
    if (px === best.x && pz === best.z) { best.pos = new Vector3(p.x, this.H[best.i], p.z); best.dist = Math.abs(p.y - best.pos.y); }
    return best;
  }
  // grid line of sight between two points (cells walkable and connected by steps)
  lineClear(a, b) {
    let [x0, z0] = this.cellOf(a.x, a.z); const [x1, z1] = this.cellOf(b.x, b.z);
    if (!this.inside(x0, z0) || !this.inside(x1, z1)) return false;
    const dx = Math.abs(x1 - x0), dz = Math.abs(z1 - z0), sx = x0 < x1 ? 1 : -1, sz = z0 < z1 ? 1 : -1;
    let err = dx - dz, prev = this.idx(x0, z0); if (!this.ok(prev)) return false;
    for (let n = 0; n < dx + dz + 2; n++) {
      if (x0 === x1 && z0 === z1) return true;
      const e2 = 2 * err; let nx2 = x0, nz2 = z0;
      if (e2 > -dz) { err -= dz; nx2 += sx; }
      if (e2 < dx) { err += dx; nz2 += sz; }
      if (nx2 !== x0 && nz2 !== z0) { // diagonal move: both side cells must be free (no corner cutting)
        const s1 = this.idx(nx2, z0), s2 = this.idx(x0, nz2); if (!this.ok(s1) || !this.ok(s2) || !this.canStep(prev, s1) || !this.canStep(prev, s2)) return false;
      }
      x0 = nx2; z0 = nz2; const i = this.idx(x0, z0); if (!this.ok(i) || !this.canStep(prev, i)) return false; prev = i;
    }
    return true;
  }
  // A* from a to b; returns {corners, status}
  findPath(a, b) {
    if (!this.ready || this.empty) return { corners: [], status: NavMeshPathStatus.PathInvalid };
    const s = this.nearest(a, 3), g = this.nearest(b, Infinity);
    if (!s || !g) return { corners: [], status: NavMeshPathStatus.PathInvalid };
    const start = s.pos, goal = g.pos;
    if (s.i === g.i || this.lineClear(start, goal)) return { corners: [start, goal], status: g.dist > this.cs * 1.5 ? NavMeshPathStatus.PathPartial : NavMeshPathStatus.PathComplete };
    const N = this.nx * this.nz;
    if (!this.scratch || this.scratch.n !== N) this.scratch = { n: N, gs: new Float32Array(N), from: new Int32Array(N), seen: new Uint32Array(N), closed: new Uint32Array(N), stamp: 0, heap: new Int32Array(N + 8), hf: new Float32Array(N + 8) };
    const S = this.scratch; S.stamp++; const st = S.stamp;
    const gs = S.gs, from = S.from, seen = S.seen, closed = S.closed, heap = S.heap, hf = S.hf; let hn = 0;
    const nx = this.nx, gx = g.x, gz = g.z;
    const hval = (i) => { const x = i % nx, z = (i / nx) | 0; const dx = Math.abs(x - gx), dz = Math.abs(z - gz); return (dx + dz + (Math.SQRT2 - 2) * Math.min(dx, dz)); };
    const push = (i, f) => { let k = hn++; heap[k] = i; hf[k] = f; while (k > 0) { const p = (k - 1) >> 1; if (hf[p] <= hf[k]) break; const ti = heap[p], tf = hf[p]; heap[p] = heap[k]; hf[p] = hf[k]; heap[k] = ti; hf[k] = tf; k = p; } };
    const pop = () => { const top = heap[0]; hn--; if (hn > 0) { heap[0] = heap[hn]; hf[0] = hf[hn]; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < hn && hf[l] < hf[m]) m = l; if (r < hn && hf[r] < hf[m]) m = r; if (m === k) break; const ti = heap[m], tf = hf[m]; heap[m] = heap[k]; hf[m] = hf[k]; heap[k] = ti; hf[k] = tf; k = m; } } return top; };
    gs[s.i] = 0; seen[s.i] = st; from[s.i] = -1; push(s.i, hval(s.i));
    let found = -1, bestI = s.i, bestH = hval(s.i); let iter = 0;
    const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
    while (hn > 0 && iter++ < 200000) {
      const i = pop(); if (closed[i] === st) continue; closed[i] = st;
      if (i === g.i) { found = i; break; }
      const hi = hval(i); if (hi < bestH) { bestH = hi; bestI = i; }
      const x = i % nx, z = (i / nx) | 0;
      for (const [dx, dz, cost] of DIRS) {
        const xx = x + dx, zz = z + dz; if (xx < 0 || zz < 0 || xx >= nx || zz >= this.nz) continue;
        const j = zz * nx + xx; if (!this.ok(j) || closed[j] === st || !this.canStep(i, j)) continue;
        if (dx && dz) { const a1 = z * nx + xx, a2 = zz * nx + x; if (!this.ok(a1) || !this.ok(a2)) continue; }
        const ng = gs[i] + cost + Math.abs(this.H[j] - this.H[i]) / this.cs;
        if (seen[j] !== st || ng < gs[j]) { seen[j] = st; gs[j] = ng; from[j] = i; push(j, ng + hval(j) * 1.001); }
      }
    }
    const end = found >= 0 ? found : bestI;
    const cells = []; for (let i = end; i !== -1; i = from[i]) { cells.push(i); if (cells.length > N) break; }
    cells.reverse();
    const pts = cells.map(i => this.center(i % nx, (i / nx) | 0));
    pts[0] = start; if (found >= 0) pts[pts.length - 1] = goal;
    // string pulling: keep only the corners needed to stay on the walkable grid
    const corners = [pts[0]]; let k = 0;
    while (k < pts.length - 1) {
      let far = k + 1;
      for (let m = pts.length - 1; m > k + 1; m--) { if (this.lineClear(pts[k], pts[m])) { far = m; break; } }
      corners.push(pts[far]); k = far;
    }
    return { corners, status: found >= 0 && g.dist <= this.cs * 1.5 ? NavMeshPathStatus.PathComplete : NavMeshPathStatus.PathPartial };
  }
  // walk a straight line on the grid; returns {hit, position, distance}
  raycast(a, b) {
    const d = Math.hypot(b.x - a.x, b.z - a.z); const n = Math.max(1, Math.ceil(d / (this.cs * 0.5)));
    const s = this.nearest(a, 2); if (!s) return { hit: true, position: Vector3.$conv(a), distance: 0 };
    let last = s.pos, prev = s.i;
    for (let k = 1; k <= n; k++) {
      const t = k / n; const px = a.x + (b.x - a.x) * t, pz = a.z + (b.z - a.z) * t;
      const [x, z] = this.cellOf(px, pz); if (!this.inside(x, z)) return { hit: true, position: last, distance: Math.hypot(last.x - a.x, last.z - a.z) };
      const i = this.idx(x, z); if (!this.ok(i) || !this.canStep(prev, i)) return { hit: true, position: last, distance: Math.hypot(last.x - a.x, last.z - a.z) };
      last = new Vector3(px, this.H[i], pz); prev = i;
    }
    return { hit: false, position: last, distance: d };
  }
  // dynamic obstacles (NavMeshObstacle with carving)
  setObstacle(ob, on) {
    if (!this.ready || this.empty) return;
    const prev = ob.$cells; if (prev) for (const i of prev) if (this.dyn[i] > 0) this.dyn[i]--;
    ob.$cells = null; if (!on) { this.version++; return; }
    const t = ob.transform; const c = t.TransformPoint(ob._center); const s = t.lossyScale;
    const hx = (ob.shape === 1 ? ob._size.x / 2 * Math.abs(s.x) : ob._radius * Math.max(Math.abs(s.x), Math.abs(s.z))) + this.radius;
    const hz = (ob.shape === 1 ? ob._size.z / 2 * Math.abs(s.z) : ob._radius * Math.max(Math.abs(s.x), Math.abs(s.z))) + this.radius;
    const cells = []; const [x0, z0] = this.cellOf(c.x - Math.max(hx, hz), c.z - Math.max(hx, hz)), [x1, z1] = this.cellOf(c.x + Math.max(hx, hz), c.z + Math.max(hx, hz));
    const inv = Quaternion.Inverse(t.rotation);
    for (let z = Math.max(0, z0); z <= Math.min(this.nz - 1, z1); z++) for (let x = Math.max(0, x0); x <= Math.min(this.nx - 1, x1); x++) {
      const p = new Vector3(this.ox + (x + 0.5) * this.cs - c.x, 0, this.oz + (z + 0.5) * this.cs - c.z);
      let inside;
      if (ob.shape === 1) { const l = Quaternion.Rotate ? Quaternion.Rotate(inv, p) : Quaternion.op_Multiply(inv, p); inside = Math.abs(l.x) <= hx && Math.abs(l.z) <= hz; }
      else inside = Math.hypot(p.x, p.z) <= hx;
      if (inside) { const i = this.idx(x, z); this.dyn[i]++; cells.push(i); }
    }
    ob.$cells = cells; this.version++;
  }
  // a THREE object that shows the walkable cells (Scene view NavMesh display)
  debugMesh() {
    if (!this.ready || this.empty) return null;
    const pos = [], col = []; const cs = this.cs, e = 0.04;
    for (let z = 0; z < this.nz; z++) for (let x = 0; x < this.nx; x++) {
      const i = this.idx(x, z); if (!this.walk[i]) continue;
      const x0 = this.ox + x * cs + e, x1 = this.ox + (x + 1) * cs - e, z0 = this.oz + z * cs + e, z1 = this.oz + (z + 1) * cs - e, y = this.H[i] + 0.04;
      // Unity space to three space: z flips
      pos.push(x0, y, -z0, x1, y, -z0, x1, y, -z1, x0, y, -z0, x1, y, -z1, x0, y, -z1);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const m = new THREE.MeshBasicMaterial({ color: 0x3a9ad9, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(g, m); mesh.renderOrder = 5; mesh.name = 'NavMesh';
    return mesh;
  }
}
function pointInTri(px, pz, a, b, c) {
  const d1 = (px - b.x) * (a.z - b.z) - (a.x - b.x) * (pz - b.z);
  const d2 = (px - c.x) * (b.z - c.z) - (b.x - c.x) * (pz - c.z);
  const d3 = (px - a.x) * (c.z - a.z) - (c.x - a.x) * (pz - a.z);
  const neg = d1 < 0 || d2 < 0 || d3 < 0, pos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(neg && pos);
}
// 2D separating-axis test: triangle (projected to XZ) against the square [sx, sx+s] x [sz, sz+s]
function triOverlapsSquare(a, b, c, sx, sz, s) {
  const ex = s * 0.02; const x0 = sx + ex, x1 = sx + s - ex, z0 = sz + ex, z1 = sz + s - ex;
  if (Math.max(a.x, b.x, c.x) < x0 || Math.min(a.x, b.x, c.x) > x1 || Math.max(a.z, b.z, c.z) < z0 || Math.min(a.z, b.z, c.z) > z1) return false;
  const P = [a, b, c]; const sq = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  for (let k = 0; k < 3; k++) {
    const p = P[k], q = P[(k + 1) % 3]; const nx = -(q.z - p.z), nz = q.x - p.x; if (Math.abs(nx) + Math.abs(nz) < 1e-12) continue;
    const r = P[(k + 2) % 3]; const side = Math.sign(nx * (r.x - p.x) + nz * (r.z - p.z)) || 1;
    let anyInside = false; for (const [qx, qz] of sq) { if (side * (nx * (qx - p.x) + nz * (qz - p.z)) >= 0) { anyInside = true; break; } }
    if (!anyInside) return false;
  }
  return true;
}

/* ------------------------------------------------------------------ the scene's NavMesh */
export function navGrid(engine = ctx.engine) {
  if (!engine) return null;
  const want = engine.settings && engine.settings.navigation || {};
  let g = engine.$nav;
  const key = JSON.stringify(want);
  if (!g || g.key !== key) { g = engine.$nav = new NavGrid(want); g.key = key; }
  if (!g.ready) {
    g.bake(engine);
    for (const ob of engine.$navObstacles || []) if (ob.isActiveAndEnabled && ob.carving) g.setObstacle(ob, true);
  }
  return g;
}
export function invalidateNav(engine = ctx.engine) { if (engine && engine.$nav) { engine.$nav.ready = false; engine.$nav.version++; } }

export const NavMesh = {
  AllAreas: -1,
  avoidancePredictionTime: 2, pathfindingIterationsPerFrame: 100,
  SamplePosition(p, hitRef, maxDistance = Infinity, areaMask = -1) {
    const g = navGrid(); const r = g ? g.nearest(Vector3.$conv(p), maxDistance) : null;
    const h = new NavMeshHit(); if (r && r.dist <= maxDistance) { h.position = r.pos; h.distance = r.dist; h.hit = true; h.mask = 1; }
    if (isRef(hitRef)) hitRef.v = h; return h.hit;
  },
  CalculatePath(a, b, areaMask, path) {
    if (path === undefined && areaMask instanceof NavMeshPath) path = areaMask;
    const g = navGrid(); const r = g ? g.findPath(Vector3.$conv(a), Vector3.$conv(b)) : { corners: [], status: NavMeshPathStatus.PathInvalid };
    if (path) { path.corners = r.corners; path.status = r.status; }
    return r.status !== NavMeshPathStatus.PathInvalid;
  },
  Raycast(a, b, hitRef, areaMask = -1) {
    const g = navGrid(); const h = new NavMeshHit(); let blocked = false;
    if (g && !g.empty) { const r = g.raycast(Vector3.$conv(a), Vector3.$conv(b)); h.position = r.position; h.distance = r.distance; h.hit = r.hit; blocked = r.hit; }
    if (isRef(hitRef)) hitRef.v = h; return blocked;
  },
  FindClosestEdge(p, hitRef) { const ok = NavMesh.SamplePosition(p, hitRef, Infinity); return ok; },
  GetAreaFromName(n) { return n === 'Walkable' ? 0 : n === 'Not Walkable' ? 1 : n === 'Jump' ? 2 : -1; },
  GetAreaCost() { return 1; }, SetAreaCost() {},
  RemoveAllNavMeshData() { invalidateNav(); },
  CalculateTriangulation() { return { vertices: [], indices: [], areas: [] }; },
};

/* ------------------------------------------------------------------ NavMeshAgent */
export class NavMeshAgent extends Behaviour {
  constructor() {
    super();
    this.speed = 3.5; this.angularSpeed = 120; this.acceleration = 8; this.stoppingDistance = 0; this.autoBraking = true; this.radius = 0.5; this.height = 2; this.baseOffset = 0;
    this.obstacleAvoidanceType = 3; this.avoidancePriority = 50; this.autoRepath = true; this.autoTraverseOffMeshLink = true; this.areaMask = -1; this.agentTypeID = 0;
    this.isStopped = false; this.updatePosition = true; this.updateRotation = true; this.updateUpAxis = true;
    this._vel = new Vector3(); this._dest = null; this._corners = []; this._ci = 0; this._status = NavMeshPathStatus.PathInvalid; this._navVer = -1; this._next = null;
  }
  onAttach() { const e = this.gameObject.$engine; e.updatables.add(this); (e.$navAgents || (e.$navAgents = new Set())).add(this); }
  onDetach() { const e = this.gameObject.$engine; e.updatables.delete(this); if (e.$navAgents) e.$navAgents.delete(this); }
  get destination() { return this._dest ? this._dest.clone() : this.transform.position; } set destination(v) { this.SetDestination(v); }
  get velocity() { return this._vel.clone(); } set velocity(v) { this._vel = Vector3.$conv(v).clone(); }
  get desiredVelocity() { const t = this.steeringTarget, p = this.transform.position; const d = new Vector3(t.x - p.x, 0, t.z - p.z); const m = d.magnitude; return m > 1e-4 ? Vector3.op_Multiply(d, this.speed / m) : new Vector3(); }
  get hasPath() { return this._corners.length > 1 && this._status !== NavMeshPathStatus.PathInvalid; }
  get pathPending() { return false; }
  get pathStatus() { return this._status; }
  get isPathStale() { const g = this.gameObject.$engine.$nav; return !!g && g.version !== this._navVer; }
  get isOnNavMesh() { const g = navGrid(this.gameObject.$engine); if (!g || g.empty) return false; const p = this.transform.position; const r = g.nearest(p, 1); return !!r; }
  get isOnOffMeshLink() { return false; }
  get nextPosition() { return this._next ? this._next.clone() : this.transform.position; } set nextPosition(v) { this._next = Vector3.$conv(v).clone(); }
  get steeringTarget() { return this._corners[this._ci] ? this._corners[this._ci].clone() : this.transform.position; }
  get remainingDistance() {
    if (!this.hasPath) return this._dest ? Infinity : 0;
    const p = this.transform.position; let d = 0, last = p;
    for (let i = this._ci; i < this._corners.length; i++) { const c = this._corners[i]; d += Math.hypot(c.x - last.x, c.z - last.z); last = c; }
    return d;
  }
  get path() { const p = new NavMeshPath(); p.corners = this._corners.map(c => c.clone()); p.status = this._status; return p; }
  set path(p) { this.SetPath(p); }
  SetPath(p) { if (!p) return false; this._corners = p.corners.map(c => c.clone()); this._ci = Math.min(1, this._corners.length - 1); this._status = p.status; this._dest = this._corners.length ? this._corners[this._corners.length - 1].clone() : null; return true; }
  SetDestination(v) {
    v = Vector3.$conv(v); this._dest = v.clone();
    const g = navGrid(this.gameObject.$engine); if (!g || g.empty) { this._corners = [this.transform.position, v]; this._ci = 1; this._status = NavMeshPathStatus.PathPartial; return true; }
    const r = g.findPath(this.transform.position, v); this._navVer = g.version;
    this._corners = r.corners; this._ci = Math.min(1, r.corners.length - 1); this._status = r.status;
    return r.status !== NavMeshPathStatus.PathInvalid;
  }
  CalculatePath(target, path) { return NavMesh.CalculatePath(this.transform.position, target, this.areaMask, path); }
  ResetPath() { this._dest = null; this._corners = []; this._ci = 0; this._status = NavMeshPathStatus.PathInvalid; }
  Stop() { this.isStopped = true; } Resume() { this.isStopped = false; }
  Warp(p) { const g = navGrid(this.gameObject.$engine); let q = Vector3.$conv(p); if (g && !g.empty) { const r = g.nearest(q, 5); if (r) q = r.pos; } this.transform.position = new Vector3(q.x, q.y + this.baseOffset, q.z); this._vel = new Vector3(); if (this._dest) this.SetDestination(this._dest); return true; }
  Move(offset) { const p = this.transform.position; const g = navGrid(this.gameObject.$engine); const t = Vector3.op_Addition(p, offset); if (g && !g.empty) { const r = g.raycast(p, t); this.transform.position = new Vector3(r.position.x, r.position.y + this.baseOffset, r.position.z); } else this.transform.position = t; }
  Raycast(target, hitRef) { return NavMesh.Raycast(this.transform.position, target, hitRef, this.areaMask); }
  FindClosestEdge(hitRef) { return NavMesh.FindClosestEdge(this.transform.position, hitRef); }
  SamplePathPosition() { return false; }
  CompleteOffMeshLink() {}
  ActivateCurrentOffMeshLink() {}
  update(dt) {
    if (!this._enabled || !this.gameObject.activeInHierarchy) return;
    const eng = this.gameObject.$engine; if (!eng.playing) return;
    const g = navGrid(eng); const t = this.transform; let p = t.position;
    // repath when the NavMesh changed (obstacles moved) or the path ran out
    if (this._dest && this.autoRepath && g && g.version !== this._navVer) this.SetDestination(this._dest);
    let want = new Vector3();
    if (this._dest && !this.isStopped && this._corners.length) {
      while (this._ci < this._corners.length - 1 && Math.hypot(this._corners[this._ci].x - p.x, this._corners[this._ci].z - p.z) < Math.max(0.15, this.radius * 0.5)) this._ci++;
      const target = this._corners[this._ci]; const toX = target.x - p.x, toZ = target.z - p.z; const dl = Math.hypot(toX, toZ);
      const remaining = this.remainingDistance; const last = this._ci === this._corners.length - 1;
      if (!(last && remaining <= Math.max(this.stoppingDistance, 0.05))) {
        let sp = this.speed;
        if (this.autoBraking && last) sp = Math.min(sp, Math.sqrt(2 * Math.max(this.acceleration, 0.1) * Math.max(0, remaining - this.stoppingDistance)) + 0.05);
        if (dl > 1e-4) want = new Vector3(toX / dl * sp, 0, toZ / dl * sp);
      }
    }
    // local avoidance: steer away from agents that are too close
    if (this.obstacleAvoidanceType > 0 && eng.$navAgents && eng.$navAgents.size > 1) {
      let ax = 0, az = 0;
      for (const o of eng.$navAgents) {
        if (o === this || !o._enabled || !o.gameObject.activeInHierarchy) continue;
        const q = o.transform.position; const dx = p.x - q.x, dz = p.z - q.z; const d = Math.hypot(dx, dz); const min = this.radius + o.radius + 0.1;
        if (d < min && d > 1e-4) { const k = (min - d) / min * (o.avoidancePriority <= this.avoidancePriority ? 1 : 0.4); ax += dx / d * k; az += dz / d * k; }
      }
      if (ax || az) { want.x += ax * this.speed * 1.2; want.z += az * this.speed * 1.2; }
    }
    // accelerate towards the wanted velocity
    const dvx = want.x - this._vel.x, dvz = want.z - this._vel.z; const dv = Math.hypot(dvx, dvz); const maxDv = Math.max(this.acceleration, 0.01) * dt * (want.sqrMagnitude < this._vel.sqrMagnitude ? 2 : 1);
    if (dv <= maxDv) { this._vel.x = want.x; this._vel.z = want.z; } else { this._vel.x += dvx / dv * maxDv; this._vel.z += dvz / dv * maxDv; }
    this._vel.y = 0;
    let np = new Vector3(p.x + this._vel.x * dt, p.y, p.z + this._vel.z * dt);
    if (g && !g.empty) {
      const [cx, cz] = g.cellOf(np.x, np.z);
      const cur = g.cellOf(p.x, p.z); const ci = g.inside(cur[0], cur[1]) ? g.idx(cur[0], cur[1]) : -1;
      if (!g.inside(cx, cz) || !g.ok(g.idx(cx, cz)) || (ci >= 0 && g.walk[ci] && !g.canStep(ci, g.idx(cx, cz)))) {
        // slide along the edge instead of walking off the NavMesh
        const tryX = new Vector3(np.x, p.y, p.z), tryZ = new Vector3(p.x, p.y, np.z); const okAt = (v) => { const [x, z] = g.cellOf(v.x, v.z); return g.inside(x, z) && g.ok(g.idx(x, z)); };
        if (okAt(tryX)) np = tryX; else if (okAt(tryZ)) np = tryZ; else if (ci >= 0 && g.ok(ci)) np = p; else { const r = g.nearest(np, 3); if (r) np = new Vector3(r.pos.x, p.y, r.pos.z); }
      }
      const h = g.heightAt(np.x, np.z); if (!Number.isNaN(h)) np.y = h + this.baseOffset;
    }
    this._next = np;
    if (this.updatePosition) t.position = np;
    if (this.updateRotation) {
      const fx = this._vel.x, fz = this._vel.z;
      if (fx * fx + fz * fz > 0.01) t.rotation = Quaternion.RotateTowards(t.rotation, Quaternion.LookRotation(new Vector3(fx, 0, fz)), this.angularSpeed * dt);
    }
  }
}
NavMeshAgent.schema = [
  { n: 'agentTypeID', t: 'enum', o: [0], labels: ['Humanoid'], label: 'Agent Type' }, { n: 'baseOffset', t: 'float', label: 'Base Offset' },
  { n: 'speed', t: 'float', label: 'Speed', header: 'Steering' }, { n: 'angularSpeed', t: 'float', label: 'Angular Speed' }, { n: 'acceleration', t: 'float', label: 'Acceleration' }, { n: 'stoppingDistance', t: 'float', label: 'Stopping Distance' }, { n: 'autoBraking', t: 'bool', label: 'Auto Braking' },
  { n: 'radius', t: 'float', label: 'Radius', header: 'Obstacle Avoidance' }, { n: 'height', t: 'float', label: 'Height' }, { n: 'obstacleAvoidanceType', t: 'enum', o: [0, 1, 2, 3, 4], labels: ['None', 'Low Quality', 'Medium Quality', 'Good Quality', 'High Quality'], label: 'Quality' }, { n: 'avoidancePriority', t: 'int', label: 'Priority' },
  { n: 'autoRepath', t: 'bool', label: 'Auto Repath', header: 'Path Finding' },
];
registerComponent(NavMeshAgent, { name: 'NavMeshAgent', menu: 'Navigation/Nav Mesh Agent', single: true, icon: 'nav' });

/* ------------------------------------------------------------------ NavMeshObstacle */
export class NavMeshObstacle extends Behaviour {
  constructor() { super(); this.shape = 1; this._center = new Vector3(); this._size = new Vector3(1, 1, 1); this._radius = 0.5; this.height = 2; this.carving = true; this.carveOnlyStationary = false; this.carvingMoveThreshold = 0.1; this.$last = null; }
  get center() { return this._center.clone(); } set center(v) { this._center = Vector3.$conv(v); this.refresh(); }
  get size() { return this._size.clone(); } set size(v) { this._size = Vector3.$conv(v); this.refresh(); }
  get radius() { return this._radius; } set radius(v) { this._radius = +v; this.refresh(); }
  get velocity() { return new Vector3(); }
  onAttach() { const e = this.gameObject.$engine; e.updatables.add(this); (e.$navObstacles || (e.$navObstacles = new Set())).add(this); }
  onDetach() { const e = this.gameObject.$engine; e.updatables.delete(this); if (e.$navObstacles) e.$navObstacles.delete(this); const g = e.$nav; if (g && g.ready) g.setObstacle(this, false); }
  refresh() { const e = this.gameObject && this.gameObject.$engine; const g = e && e.$nav; if (g && g.ready) g.setObstacle(this, this.carving && this.isActiveAndEnabled); this.$last = this.transform ? this.transform.position : null; }
  onActiveChanged() { this.refresh(); }
  onEnabledChanged() { this.refresh(); }
  update() {
    const e = this.gameObject.$engine; if (!e.playing || !this.carving) return;
    const g = e.$nav; if (!g || !g.ready) return;
    const p = this.transform.position;
    if (!this.$last || Vector3.Distance(p, this.$last) > this.carvingMoveThreshold || !this.$cells) this.refresh();
  }
}
NavMeshObstacle.schema = [{ n: 'shape', t: 'enum', o: [0, 1], labels: ['Capsule', 'Box'], label: 'Shape' }, { n: 'center', t: 'Vector3', label: 'Center' }, { n: 'size', t: 'Vector3', label: 'Size', show: c => c.shape === 1 }, { n: 'radius', t: 'float', label: 'Radius', show: c => c.shape === 0 }, { n: 'carving', t: 'bool', label: 'Carve' }];
registerComponent(NavMeshObstacle, { name: 'NavMeshObstacle', menu: 'Navigation/Nav Mesh Obstacle', single: true });
