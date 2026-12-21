// Minimal glTF 2.0 binary (.glb) writer for test models: node hierarchy, box meshes, materials and
// node animations (translation / rotation / scale, linear). No dependencies.
//   const b = new GlbBuilder(); const n = b.node('Hips', {t:[0,1,0]}, parent); b.box(n, [w,h,d], [r,g,b], offset);
//   b.anim('Run', [{node, path:'rotation', times:[...], values:[[x,y,z,w],...]}]); fs.writeFileSync(f, b.toGLB());
export class GlbBuilder {
  constructor() { this.nodes = []; this.meshes = []; this.materials = []; this.anims = []; this.bin = []; this.binLen = 0; this.accessors = []; this.views = []; this.roots = []; this.matCache = new Map(); }
  node(name, trs = {}, parent = null) {
    const n = { name, children: [] }; if (trs.t) n.translation = trs.t; if (trs.r) n.rotation = trs.r; if (trs.s) n.scale = trs.s;
    const i = this.nodes.push(n) - 1; if (parent === null) this.roots.push(i); else this.nodes[parent].children.push(i); return i;
  }
  material(rgb, rough = 0.8, metal = 0) {
    const k = rgb.join(',') + ':' + rough + ':' + metal; if (this.matCache.has(k)) return this.matCache.get(k);
    const i = this.materials.push({ pbrMetallicRoughness: { baseColorFactor: [...rgb, 1], roughnessFactor: rough, metallicFactor: metal } }) - 1; this.matCache.set(k, i); return i;
  }
  view(buf, target) { while (this.binLen % 4) { this.bin.push(Buffer.alloc(1)); this.binLen++; } const v = { buffer: 0, byteOffset: this.binLen, byteLength: buf.length }; if (target) v.target = target; this.bin.push(buf); this.binLen += buf.length; return this.views.push(v) - 1; }
  accessor(arr, type, comp = 5126, target, minmax) {
    const buf = comp === 5126 ? Buffer.from(new Float32Array(arr).buffer) : Buffer.from(new Uint16Array(arr).buffer);
    const a = { bufferView: this.view(buf, target), componentType: comp, count: arr.length / { SCALAR: 1, VEC3: 3, VEC4: 4 }[type], type };
    if (minmax) { a.min = minmax[0]; a.max = minmax[1]; }
    return this.accessors.push(a) - 1;
  }
  // a box mesh as a child node of `parent` (size [w,h,d], center offset)
  box(parent, size, rgb, offset = [0, 0, 0], name = 'Mesh', rough = 0.8, metal = 0) {
    const [w, h, d] = size.map(v => v / 2); const [ox, oy, oz] = offset;
    const P = [], N = [], I = [];
    const face = (n, u, v) => { const base = P.length / 3; for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(ox + n[0] * w + u[0] * su * w + v[0] * sv * w, oy + n[1] * h + u[1] * su * h + v[1] * sv * h, oz + n[2] * d + u[2] * su * d + v[2] * sv * d); N.push(...n); } I.push(base, base + 1, base + 2, base, base + 2, base + 3); };
    face([1, 0, 0], [0, 0, -1], [0, 1, 0]); face([-1, 0, 0], [0, 0, 1], [0, 1, 0]); face([0, 1, 0], [1, 0, 0], [0, 0, -1]);
    face([0, -1, 0], [1, 0, 0], [0, 0, 1]); face([0, 0, 1], [1, 0, 0], [0, 1, 0]); face([0, 0, -1], [-1, 0, 0], [0, 1, 0]);
    let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], P[i + k]); mx[k] = Math.max(mx[k], P[i + k]); }
    const mesh = { primitives: [{ attributes: { POSITION: this.accessor(P, 'VEC3', 5126, 34962, [mn, mx]), NORMAL: this.accessor(N, 'VEC3', 5126, 34962) }, indices: this.accessor(I, 'SCALAR', 5123, 34963), material: this.material(rgb, rough, metal) }] };
    const mi = this.meshes.push(mesh) - 1; const n = this.node(name, {}, parent); this.nodes[n].mesh = mi; return n;
  }
  anim(name, tracks) {
    const samplers = [], channels = [];
    for (const tr of tracks) {
      const flat = tr.values.flat(); const type = tr.path === 'rotation' ? 'VEC4' : 'VEC3';
      const input = this.accessor(tr.times, 'SCALAR', 5126, undefined, [[Math.min(...tr.times)], [Math.max(...tr.times)]]);
      const output = this.accessor(flat, type);
      const s = samplers.push({ input, output, interpolation: 'LINEAR' }) - 1;
      channels.push({ sampler: s, target: { node: tr.node, path: tr.path } });
    }
    this.anims.push({ name, samplers, channels });
  }
  toGLB() {
    const json = { asset: { version: '2.0', generator: 'Gravity test GlbBuilder' }, scene: 0, scenes: [{ nodes: this.roots }], nodes: this.nodes.map(n => { const o = { ...n }; if (!o.children.length) delete o.children; return o; }),
      meshes: this.meshes, materials: this.materials, accessors: this.accessors, bufferViews: this.views, buffers: [{ byteLength: this.binLen }] };
    if (this.anims.length) json.animations = this.anims;
    let js = Buffer.from(JSON.stringify(json)); while (js.length % 4) js = Buffer.concat([js, Buffer.from(' ')]);
    let bin = Buffer.concat(this.bin); while (bin.length % 4) bin = Buffer.concat([bin, Buffer.alloc(1)]);
    const header = Buffer.alloc(12); header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
    const jh = Buffer.alloc(8); jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
    const bh = Buffer.alloc(8); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
    return Buffer.concat([header, jh, js, bh, bin]);
  }
}
export const quatX = (deg) => { const a = deg * Math.PI / 360; return [Math.sin(a), 0, 0, Math.cos(a)]; };
export const quatY = (deg) => { const a = deg * Math.PI / 360; return [0, Math.sin(a), 0, Math.cos(a)]; };
export const quatZ = (deg) => { const a = deg * Math.PI / 360; return [0, 0, Math.sin(a), Math.cos(a)]; };
