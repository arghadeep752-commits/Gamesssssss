// Physics: Unity-style Rigidbody / Colliders / CharacterController on top of cannon-es, run in Unity space.
import * as CANNON from './lib/cannon-es.js';
import * as THREE from './lib/three/three.module.js';
import { ctx, Component, Behaviour, MonoBehaviour, registerComponent, Time, Debug, ForceMode, RigidbodyConstraints, CollisionFlags, QueryTriggerInteraction } from './core.js';
import { Vector3, Vector2, Quaternion, Bounds, Ray, Mathf } from './math.js';
import { builtinMesh, PhysicMaterial } from './assets.js';
import { List } from './bcl.js';

const V = (v) => new CANNON.Vec3(v.x, v.y, v.z || 0);
const UV = (v) => new Vector3(v.x, v.y, v.z);
const CQ = (q) => new CANNON.Quaternion(q.x, q.y, q.z, q.w);
const UQ = (q) => new Quaternion(q.x, q.y, q.z, q.w);
const isRef = (o) => o !== null && typeof o === 'object' && Object.getOwnPropertyDescriptor(o, 'v') && typeof Object.getOwnPropertyDescriptor(o, 'v').get === 'function';

/* ------------------------------------------------------------------ data classes */
export class RaycastHit {
  constructor() { this.point = new Vector3(); this.normal = new Vector3(); this.distance = 0; this.collider = null; this.triangleIndex = -1; this.barycentricCoordinate = new Vector3(); this.textureCoord = new Vector2(); }
  get rigidbody() { return this.collider ? this.collider.attachedRigidbody : null; }
  get transform() { const rb = this.rigidbody; return rb ? rb.transform : this.collider ? this.collider.transform : null; }
  get articulationBody() { return null; } get lightmapCoord() { return new Vector2(); }
  clone() { return Object.assign(new RaycastHit(), this); }
}
export class RaycastHit2D {
  constructor() { this.point = new Vector2(); this.normal = new Vector2(); this.distance = 0; this.collider = null; this.fraction = 0; this.centroid = new Vector2(); this.$hit2d = true; }
  get rigidbody() { return this.collider ? this.collider.attachedRigidbody : null; } get transform() { return this.collider ? this.collider.transform : null; }
  static op_Implicit(h) { return !!(h && h.collider); }
  clone() { return Object.assign(new RaycastHit2D(), this); }
}
export class ContactPoint { constructor(point, normal, thisCollider, otherCollider) { this.point = point; this.normal = normal; this.thisCollider = thisCollider; this.otherCollider = otherCollider; this.separation = 0; } }
export class ContactPoint2D extends ContactPoint {}
export class Collision {
  constructor(me, other, rel, contacts, impulse) { this.collider = other; this.$me = me; this.relativeVelocity = rel; this.contacts = contacts; this.impulse = impulse || new Vector3(); }
  get gameObject() { return this.collider.gameObject; } get transform() { return this.collider.transform; } get rigidbody() { return this.collider.attachedRigidbody; }
  get contactCount() { return this.contacts.length; } GetContact(i) { return this.contacts[i]; } GetContacts(arr) { this.contacts.forEach((c, i) => arr[i] = c); return this.contacts.length; }
  get otherCollider() { return this.$me; }
}
export class Collision2D extends Collision { get otherRigidbody() { return this.$me.attachedRigidbody; } }
export class ControllerColliderHit { constructor(cc, col, point, normal, dir) { this.controller = cc; this.collider = col; this.point = point; this.normal = normal; this.moveDirection = dir; this.moveLength = dir.magnitude; } get gameObject() { return this.collider.gameObject; } get transform() { return this.collider.transform; } get rigidbody() { return this.collider.attachedRigidbody; } }

/* ------------------------------------------------------------------ colliders */
export class Collider extends Component {
  constructor() { super(); this._enabled = true; this._trigger = false; this.material = null; this.contactOffset = 0.01; }
  get enabled() { return this._enabled; } set enabled(v) { this._enabled = !!v; this.dirty(); }
  get isTrigger() { return this._trigger; } set isTrigger(v) { this._trigger = !!v; this.dirty(); }
  get sharedMaterial() { return this.material; } set sharedMaterial(m) { this.material = m; this.dirty(); }
  dirty() { const p = this.gameObject && this.gameObject.$engine && this.gameObject.$engine.physics; if (p) p.markDirty(this.gameObject); this.$gizmoDirty = true; }
  get attachedRigidbody() { for (let t = this.transform; t; t = t._parent) { const rb = t.gameObject.GetComponent(Rigidbody) || t.gameObject.GetComponent(Rigidbody2D); if (rb) return rb; } return null; }
  get bounds() { const p = this.$engine && this.$engine.physics; const s = p && p.shapeOf(this); if (s) { const b = p.shapeAABB(s); return new Bounds(Vector3.op_Multiply(Vector3.op_Addition(b.min, b.max), 0.5), Vector3.op_Subtraction(b.max, b.min)); } return new Bounds(this.transform.position, Vector3.one); }
  ClosestPoint(p) { return this.bounds.ClosestPoint(p); } ClosestPointOnBounds(p) { return this.bounds.ClosestPoint(p); }
  Raycast(ray, hitRef, max) { const ph = this.$engine.physics; if (!ph) return false; const h = ph.raycast(ray.origin, ray.direction, max, -1, null, this); if (h && hitRef) hitRef.v = h; return !!h; }
  onActiveChanged() { this.dirty(); }
  onParentChanged() { this.dirty(); }
}
Collider.$matches = (c) => c instanceof Collider;
const trig = { n: 'isTrigger', t: 'bool', label: 'Is Trigger' };
const pmat = { n: 'material', t: 'PhysicMaterial', label: 'Material' };
export class BoxCollider extends Collider {
  constructor() { super(); this._center = new Vector3(); this._size = new Vector3(1, 1, 1); }
  get center() { return this._center.clone(); } set center(v) { this._center = Vector3.$conv(v); this.dirty(); }
  get size() { return this._size.clone(); } set size(v) { this._size = Vector3.$conv(v); this.dirty(); }
  onAttach() { autoFit(this); }
}
BoxCollider.schema = [trig, pmat, { n: 'center', t: 'Vector3', label: 'Center' }, { n: 'size', t: 'Vector3', label: 'Size' }];
registerComponent(BoxCollider, { name: 'BoxCollider', menu: 'Physics/Box Collider' });
export class SphereCollider extends Collider {
  constructor() { super(); this._center = new Vector3(); this._radius = 0.5; }
  get center() { return this._center.clone(); } set center(v) { this._center = Vector3.$conv(v); this.dirty(); }
  get radius() { return this._radius; } set radius(v) { this._radius = v; this.dirty(); }
  onAttach() { autoFit(this); }
}
SphereCollider.schema = [trig, pmat, { n: 'center', t: 'Vector3', label: 'Center' }, { n: 'radius', t: 'float', label: 'Radius' }];
registerComponent(SphereCollider, { name: 'SphereCollider', menu: 'Physics/Sphere Collider' });
export class CapsuleCollider extends Collider {
  constructor() { super(); this._center = new Vector3(); this._radius = 0.5; this._height = 2; this._dir = 1; }
  get center() { return this._center.clone(); } set center(v) { this._center = Vector3.$conv(v); this.dirty(); }
  get radius() { return this._radius; } set radius(v) { this._radius = v; this.dirty(); }
  get height() { return this._height; } set height(v) { this._height = v; this.dirty(); }
  get direction() { return this._dir; } set direction(v) { this._dir = typeof v === 'string' ? ['X-Axis', 'Y-Axis', 'Z-Axis'].indexOf(v) : v; this.dirty(); }
  onAttach() { autoFit(this); }
}
CapsuleCollider.schema = [trig, pmat, { n: 'center', t: 'Vector3', label: 'Center' }, { n: 'radius', t: 'float', label: 'Radius' }, { n: 'height', t: 'float', label: 'Height' }, { n: 'direction', t: 'enum', o: [0, 1, 2], labels: ['X-Axis', 'Y-Axis', 'Z-Axis'], label: 'Direction' }];
registerComponent(CapsuleCollider, { name: 'CapsuleCollider', menu: 'Physics/Capsule Collider' });
export class MeshCollider extends Collider {
  constructor() { super(); this._convex = false; this._mesh = null; }
  get convex() { return this._convex; } set convex(v) { this._convex = !!v; this.dirty(); }
  get sharedMesh() { if (this._mesh) return this._mesh; const mf = this.gameObject && this.gameObject.GetComponent(ctx.engine.typeByName('MeshFilter')); return mf ? mf.sharedMesh : null; }
  set sharedMesh(m) { this._mesh = m; this.dirty(); }
  onMeshChanged() { this.dirty(); }
}
MeshCollider.schema = [{ n: 'convex', t: 'bool', label: 'Convex' }, { n: 'isTrigger', t: 'bool', label: 'Is Trigger', show: c => c.convex }, pmat, { n: 'sharedMesh', t: 'Mesh', label: 'Mesh', noSaveIfNull: true }];
registerComponent(MeshCollider, { name: 'MeshCollider', menu: 'Physics/Mesh Collider' });
function autoFit(col) {
  // size the collider to the renderer like Unity does when a collider is added
  const go = col.gameObject; if (!go || go.$engine.$loading) return;
  const mf = go.GetComponent(ctx.engine.typeByName('MeshFilter')); const mesh = mf && mf.sharedMesh; if (!mesh || mesh.$builtin) return;
  const g = mesh.geometry; if (!g) return; g.computeBoundingBox(); const b = g.boundingBox;
  const size = new Vector3(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z); const c = new Vector3((b.max.x + b.min.x) / 2, (b.max.y + b.min.y) / 2, -(b.max.z + b.min.z) / 2);
  if (mesh.model) { const r = go.GetComponent(ctx.engine.typeByName('MeshRenderer')); if (r && r.holder) { go.obj3d.updateWorldMatrix(true, true); const inv = new THREE.Matrix4().copy(go.obj3d.matrixWorld).invert(); const box = new THREE.Box3(); r.holder.traverse(n => { if (n.isMesh) { n.geometry.computeBoundingBox(); const bb = n.geometry.boundingBox.clone().applyMatrix4(n.matrixWorld).applyMatrix4(inv); box.union(bb); } }); if (!box.isEmpty()) { size.Set(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z); c.Set((box.max.x + box.min.x) / 2, (box.max.y + box.min.y) / 2, -(box.max.z + box.min.z) / 2); } } }
  if (col instanceof BoxCollider) { col._size = size; col._center = c; }
  else if (col instanceof SphereCollider) { col._radius = Math.max(size.x, size.y, size.z) / 2; col._center = c; }
  else if (col instanceof CapsuleCollider) { col._height = size.y; col._radius = Math.max(size.x, size.z) / 2; col._center = c; }
}

/* 2D */
export class Collider2D extends Collider { get offset() { return this._offset ? this._offset.clone() : new Vector2(); } set offset(v) { this._offset = Vector2.$conv(v); this.dirty(); } get usedByEffector() { return false; } OverlapPoint(p) { const b = this.bounds; return p.x >= b.min.x && p.x <= b.max.x && p.y >= b.min.y && p.y <= b.max.y; } }
Collider2D.$matches = (c) => c instanceof Collider2D;
export class BoxCollider2D extends Collider2D { constructor() { super(); this._offset = new Vector2(); this._size = new Vector2(1, 1); } get size() { return this._size.clone(); } set size(v) { this._size = Vector2.$conv(v); this.dirty(); } onAttach() { const sr = this.gameObject.GetComponent(ctx.engine.typeByName('SpriteRenderer')); if (sr && sr._w) this._size = new Vector2(sr._w, sr._h); } }
BoxCollider2D.schema = [trig, { n: 'offset', t: 'Vector2', label: 'Offset' }, { n: 'size', t: 'Vector2', label: 'Size' }];
registerComponent(BoxCollider2D, { name: 'BoxCollider2D', menu: 'Physics 2D/Box Collider 2D' });
export class CircleCollider2D extends Collider2D { constructor() { super(); this._offset = new Vector2(); this._radius = 0.5; } get radius() { return this._radius; } set radius(v) { this._radius = v; this.dirty(); } onAttach() { const sr = this.gameObject.GetComponent(ctx.engine.typeByName('SpriteRenderer')); if (sr && sr._w) this._radius = Math.max(sr._w, sr._h) / 2; } }
CircleCollider2D.schema = [trig, { n: 'offset', t: 'Vector2', label: 'Offset' }, { n: 'radius', t: 'float', label: 'Radius' }];
registerComponent(CircleCollider2D, { name: 'CircleCollider2D', menu: 'Physics 2D/Circle Collider 2D' });
export class CapsuleCollider2D extends Collider2D { constructor() { super(); this._offset = new Vector2(); this._size = new Vector2(0.5, 1); } get size() { return this._size.clone(); } set size(v) { this._size = Vector2.$conv(v); this.dirty(); } }
CapsuleCollider2D.schema = [trig, { n: 'offset', t: 'Vector2', label: 'Offset' }, { n: 'size', t: 'Vector2', label: 'Size' }];
registerComponent(CapsuleCollider2D, { name: 'CapsuleCollider2D', menu: 'Physics 2D/Capsule Collider 2D' });

/* ------------------------------------------------------------------ rigidbodies */
export const RigidbodyInterpolation = { None: 0, Interpolate: 1, Extrapolate: 2 };
export const CollisionDetectionMode = { Discrete: 0, Continuous: 1, ContinuousDynamic: 2, ContinuousSpeculative: 3 };
export class Rigidbody extends Component {
  constructor() { super(); this._mass = 1; this._drag = 0; this._adrag = 0.05; this._gravity = true; this._kin = false; this._constraints = 0; this._vel = new Vector3(); this._avel = new Vector3(); this.interpolation = 0; this.collisionDetectionMode = 0; this.maxAngularVelocity = 7; this.detectCollisions = true; this.sleepThreshold = 0.005; this._com = null; }
  get body() { const p = this.$engine && this.$engine.physics; return p ? p.bodyFor(this.gameObject) : null; }
  dirty() { const p = this.$engine && this.$engine.physics; if (p) p.markDirty(this.gameObject); }
  get mass() { return this._mass; } set mass(v) { this._mass = Math.max(1e-7, v); const b = this.body; if (b && b.type === CANNON.Body.DYNAMIC) { b.mass = this._mass; b.updateMassProperties(); } }
  get drag() { return this._drag; } set drag(v) { this._drag = v; const b = this.body; if (b) b.linearDamping = 1 - Math.exp(-v); }
  get angularDrag() { return this._adrag; } set angularDrag(v) { this._adrag = v; const b = this.body; if (b) b.angularDamping = 1 - Math.exp(-v); }
  get linearDamping() { return this.drag; } set linearDamping(v) { this.drag = v; } get angularDamping() { return this.angularDrag; } set angularDamping(v) { this.angularDrag = v; }
  get useGravity() { return this._gravity; } set useGravity(v) { this._gravity = !!v; }
  get isKinematic() { return this._kin; } set isKinematic(v) { if (this._kin === !!v) return; this._kin = !!v; this.dirty(); }
  get constraints() { return this._constraints; } set constraints(v) { this._constraints = v | 0; const b = this.body; if (b) applyConstraints(b, this._constraints); }
  get freezeRotation() { return (this._constraints & 112) === 112; } set freezeRotation(v) { this.constraints = v ? this._constraints | 112 : this._constraints & ~112; }
  get velocity() { const b = this.body; return b ? UV(b.velocity) : this._vel.clone(); } set velocity(v) { const b = this.body; if (b) { b.velocity.set(v.x, v.y, v.z); b.wakeUp(); } else this._vel = Vector3.$conv(v); }
  get linearVelocity() { return this.velocity; } set linearVelocity(v) { this.velocity = v; }
  get angularVelocity() { const b = this.body; return b ? UV(b.angularVelocity) : this._avel.clone(); } set angularVelocity(v) { const b = this.body; if (b) { b.angularVelocity.set(v.x, v.y, v.z); b.wakeUp(); } else this._avel = Vector3.$conv(v); }
  get position() { const b = this.body; return b ? UV(b.position) : this.transform.position; } set position(v) { const b = this.body; if (b) { b.position.set(v.x, v.y, v.z); b.aabbNeedsUpdate = true; } this.$engine.physics ? this.$engine.physics.writeTransform(this.gameObject, Vector3.$conv(v), null) : (this.transform.position = v); }
  get rotation() { const b = this.body; return b ? UQ(b.quaternion) : this.transform.rotation; } set rotation(q) { const b = this.body; if (b) b.quaternion.set(q.x, q.y, q.z, q.w); this.$engine.physics ? this.$engine.physics.writeTransform(this.gameObject, null, q) : (this.transform.rotation = q); }
  get centerOfMass() { return this._com ? this._com.clone() : new Vector3(); } set centerOfMass(v) { this._com = Vector3.$conv(v); }
  get worldCenterOfMass() { return this.position; } get inertiaTensor() { return Vector3.one; }
  get isSleeping() { const b = this.body; return b ? b.sleepState === CANNON.Body.SLEEPING : false; }
  IsSleeping() { return this.isSleeping; } Sleep() { const b = this.body; if (b) b.sleep(); } WakeUp() { const b = this.body; if (b) b.wakeUp(); }
  AddForce(f, mode = ForceMode.Force, z, m2) {
    if (typeof f === 'number') { f = new Vector3(f, mode, z); mode = m2 ?? ForceMode.Force; }
    const b = this.body; if (!b || b.type !== CANNON.Body.DYNAMIC) return; b.wakeUp();
    switch (mode) {
      case ForceMode.Force: b.force.x += f.x; b.force.y += f.y; b.force.z += f.z; break;
      case ForceMode.Acceleration: b.force.x += f.x * b.mass; b.force.y += f.y * b.mass; b.force.z += f.z * b.mass; break;
      case ForceMode.Impulse: b.velocity.x += f.x / b.mass * b.linearFactor.x; b.velocity.y += f.y / b.mass * b.linearFactor.y; b.velocity.z += f.z / b.mass * b.linearFactor.z; break;
      case ForceMode.VelocityChange: b.velocity.x += f.x * b.linearFactor.x; b.velocity.y += f.y * b.linearFactor.y; b.velocity.z += f.z * b.linearFactor.z; break;
    }
  }
  AddRelativeForce(f, mode, z, m2) { if (typeof f === 'number') { f = new Vector3(f, mode, z); mode = m2; } this.AddForce(Quaternion.Rotate(this.rotation, f), mode); }
  AddTorque(t, mode = ForceMode.Force, z, m2) {
    if (typeof t === 'number') { t = new Vector3(t, mode, z); mode = m2 ?? ForceMode.Force; }
    const b = this.body; if (!b || b.type !== CANNON.Body.DYNAMIC) return; b.wakeUp();
    if (mode === ForceMode.Force || mode === ForceMode.Acceleration) { const k = mode === ForceMode.Acceleration ? b.mass : 1; b.torque.x += t.x * k; b.torque.y += t.y * k; b.torque.z += t.z * k; }
    else { const inv = b.invInertia; const k = mode === ForceMode.VelocityChange ? 1 : null; b.angularVelocity.x += k ? t.x : t.x * inv.x; b.angularVelocity.y += k ? t.y : t.y * inv.y; b.angularVelocity.z += k ? t.z : t.z * inv.z; }
  }
  AddRelativeTorque(t, mode) { this.AddTorque(Quaternion.Rotate(this.rotation, t), mode); }
  AddForceAtPosition(f, p, mode = ForceMode.Force) {
    const b = this.body; if (!b || b.type !== CANNON.Body.DYNAMIC) return; b.wakeUp();
    const rel = new CANNON.Vec3(p.x - b.position.x, p.y - b.position.y, p.z - b.position.z);
    if (mode === ForceMode.Impulse || mode === ForceMode.VelocityChange) b.applyImpulse(V(mode === ForceMode.VelocityChange ? Vector3.op_Multiply(f, b.mass) : f), rel);
    else b.applyForce(V(f), rel);
  }
  AddExplosionForce(force, pos, radius, up = 0, mode = ForceMode.Force) {
    const b = this.body; if (!b) return; const bp = UV(b.position); let dir = Vector3.op_Subtraction(bp, pos); const d = dir.magnitude;
    if (radius > 0 && d > radius) return; dir = d > 1e-4 ? Vector3.op_Division(dir, d) : Vector3.up; if (up) dir = Vector3.op_Addition(dir, new Vector3(0, up, 0)).normalized;
    const k = radius > 0 ? 1 - d / radius : 1; this.AddForce(Vector3.op_Multiply(dir, force * k), mode);
  }
  MovePosition(p) { const ph = this.$engine.physics; if (ph) ph.movePosition(this, Vector3.$conv(p)); else this.transform.position = p; }
  MoveRotation(q) { const ph = this.$engine.physics; if (ph) ph.moveRotation(this, q); else this.transform.rotation = q; }
  GetPointVelocity(p) { const b = this.body; if (!b) return new Vector3(); const r = new Vector3(p.x - b.position.x, p.y - b.position.y, p.z - b.position.z); return Vector3.op_Addition(UV(b.velocity), Vector3.Cross(UV(b.angularVelocity), r)); }
  ClosestPointOnBounds(p) { const c = this.gameObject.GetComponent(Collider); return c ? c.ClosestPoint(p) : this.position; }
  ResetCenterOfMass() {} ResetInertiaTensor() {}
  SweepTest(dir, hitRef, dist = Infinity) { const ph = this.$engine.physics; if (!ph) return false; const h = ph.raycast(this.position, dir, dist, -1, this.gameObject); if (h && hitRef) hitRef.v = h; return !!h; }
  onActiveChanged() { this.dirty(); }
}
Rigidbody.schema = [{ n: 'mass', t: 'float', label: 'Mass', min: 0.0000001 }, { n: 'drag', t: 'float', label: 'Drag', min: 0 }, { n: 'angularDrag', t: 'float', label: 'Angular Drag', min: 0 }, { n: 'useGravity', t: 'bool', label: 'Use Gravity' }, { n: 'isKinematic', t: 'bool', label: 'Is Kinematic' }, { n: 'interpolation', t: 'enum', o: [0, 1, 2], labels: ['None', 'Interpolate', 'Extrapolate'], label: 'Interpolate' }, { n: 'collisionDetectionMode', t: 'enum', o: [0, 1, 2, 3], labels: ['Discrete', 'Continuous', 'Continuous Dynamic', 'Continuous Speculative'], label: 'Collision Detection' }, { n: 'constraints', t: 'constraints', label: 'Constraints' }];
registerComponent(Rigidbody, { name: 'Rigidbody', menu: 'Physics/Rigidbody', single: true });
function applyConstraints(b, c) {
  b.linearFactor.set(c & 2 ? 0 : 1, c & 4 ? 0 : 1, c & 8 ? 0 : 1);
  b.angularFactor.set(c & 16 ? 0 : 1, c & 32 ? 0 : 1, c & 64 ? 0 : 1);
}
export class Rigidbody2D extends Component {
  constructor() { super(); this._type = 0; this._mass = 1; this.drag = 0; this.angularDrag = 0.05; this.gravityScale = 1; this._freezeRot = false; this._constraints = 0; this.simulated = true; this.interpolation = 0; this.collisionDetectionMode = 0; this.sleepMode = 1; }
  get body() { const p = this.$engine && this.$engine.physics; return p ? p.bodyFor(this.gameObject) : null; }
  dirty() { const p = this.$engine && this.$engine.physics; if (p) p.markDirty(this.gameObject); }
  get bodyType() { return this._type; } set bodyType(v) { this._type = typeof v === 'string' ? ['Dynamic', 'Kinematic', 'Static'].indexOf(v) : v; this.dirty(); }
  get isKinematic() { return this._type === 1; } set isKinematic(v) { this.bodyType = v ? 1 : 0; }
  get mass() { return this._mass; } set mass(v) { this._mass = v; const b = this.body; if (b && b.type === CANNON.Body.DYNAMIC) { b.mass = v; b.updateMassProperties(); } }
  get linearDrag() { return this.drag; } set linearDrag(v) { this.drag = v; } get linearDamping() { return this.drag; } set linearDamping(v) { this.drag = v; }
  get freezeRotation() { return this._freezeRot; } set freezeRotation(v) { this._freezeRot = !!v; this.dirty(); }
  get constraints() { return this._constraints; } set constraints(v) { this._constraints = v; this._freezeRot = !!(v & 4); this.dirty(); }
  get velocity() { const b = this.body; return b ? new Vector2(b.velocity.x, b.velocity.y) : new Vector2(); } set velocity(v) { const b = this.body; if (b) { b.velocity.set(v.x, v.y, 0); b.wakeUp(); } }
  get linearVelocity() { return this.velocity; } set linearVelocity(v) { this.velocity = v; }
  get angularVelocity() { const b = this.body; return b ? b.angularVelocity.z * 180 / Math.PI : 0; } set angularVelocity(v) { const b = this.body; if (b) { b.angularVelocity.set(0, 0, v * Math.PI / 180); b.wakeUp(); } }
  get position() { const b = this.body; return b ? new Vector2(b.position.x, b.position.y) : Vector2.$conv(this.transform.position); } set position(v) { const z = this.transform.position.z; const b = this.body; if (b) b.position.set(v.x, v.y, z); this.$engine.physics ? this.$engine.physics.writeTransform(this.gameObject, new Vector3(v.x, v.y, z), null) : (this.transform.position = new Vector3(v.x, v.y, z)); }
  get rotation() { return this.transform.eulerAngles.z; } set rotation(a) { this.MoveRotation(a); }
  AddForce(f, mode = 0) { const b = this.body; if (!b || b.type !== CANNON.Body.DYNAMIC) return; b.wakeUp(); if (mode === 1) { b.velocity.x += f.x / b.mass; b.velocity.y += f.y / b.mass; } else { b.force.x += f.x; b.force.y += f.y; } }
  AddRelativeForce(f, mode) { const r = Quaternion.Rotate(this.transform.rotation, new Vector3(f.x, f.y, 0)); this.AddForce(new Vector2(r.x, r.y), mode); }
  AddTorque(t, mode = 0) { const b = this.body; if (!b) return; b.wakeUp(); if (mode === 1) b.angularVelocity.z += t * b.invInertia.z; else b.torque.z += t; }
  AddForceAtPosition(f, p, mode) { this.AddForce(f, mode); }
  MovePosition(p) { const ph = this.$engine.physics; const z = this.transform.position.z; if (ph) ph.movePosition(this, new Vector3(p.x, p.y, z)); else this.transform.position = new Vector3(p.x, p.y, z); }
  MoveRotation(a) { const q = typeof a === 'number' ? Quaternion.Euler(0, 0, a) : a; const ph = this.$engine.physics; if (ph) ph.moveRotation(this, q); else this.transform.rotation = q; }
  IsTouching(c) { const ph = this.$engine.physics; return ph ? ph.isTouching(this.gameObject, c) : false; }
  IsTouchingLayers(mask = -1) { const ph = this.$engine.physics; return ph ? ph.isTouchingLayers(this.gameObject, mask) : false; }
  Sleep() { const b = this.body; if (b) b.sleep(); } WakeUp() { const b = this.body; if (b) b.wakeUp(); } IsAwake() { const b = this.body; return b ? b.sleepState !== CANNON.Body.SLEEPING : true; }
  onActiveChanged() { this.dirty(); }
}
Rigidbody2D.schema = [{ n: 'bodyType', t: 'enum', o: [0, 1, 2], labels: ['Dynamic', 'Kinematic', 'Static'], label: 'Body Type' }, { n: 'mass', t: 'float', label: 'Mass' }, { n: 'drag', t: 'float', label: 'Linear Drag' }, { n: 'angularDrag', t: 'float', label: 'Angular Drag' }, { n: 'gravityScale', t: 'float', label: 'Gravity Scale' }, { n: 'freezeRotation', t: 'bool', label: 'Freeze Rotation Z' }];
registerComponent(Rigidbody2D, { name: 'Rigidbody2D', menu: 'Physics 2D/Rigidbody 2D', single: true });

export class CharacterController extends Collider {
  constructor() { super(); this.slopeLimit = 45; this.stepOffset = 0.3; this.skinWidth = 0.08; this.minMoveDistance = 0.001; this._center = new Vector3(); this._radius = 0.5; this._height = 2; this.$grounded = false; this.$flags = 0; this.$want = null; this.$wantFrame = -10; this.$vy = 0; this.detectCollisions = true; this.enableOverlapRecovery = true; }
  get center() { return this._center.clone(); } set center(v) { this._center = Vector3.$conv(v); this.dirty(); }
  get radius() { return this._radius; } set radius(v) { this._radius = v; this.dirty(); }
  get height() { return this._height; } set height(v) { this._height = v; this.dirty(); }
  get isGrounded() { return this.$grounded; } get collisionFlags() { return this.$flags; }
  get velocity() { const p = this.$engine.physics; const b = p && p.bodyFor(this.gameObject); return b ? UV(b.velocity) : new Vector3(); }
  get attachedRigidbody() { return null; }
  Move(motion) {
    const ph = this.$engine.physics; motion = Vector3.$conv(motion);
    if (!ph || !this._enabled) { this.transform.position = Vector3.op_Addition(this.transform.position, motion); return 0; }
    const dt = Time.deltaTime || 1 / 60;
    this.$want = Vector3.op_Division(motion, dt); this.$wantFrame = Time.frameCount; this.$moveDir = motion;
    return this.$flags;
  }
  SimpleMove(speed) {
    const dt = Time.deltaTime || 1 / 60; const g = ctx.engine.U.Physics.gravity.y;
    this.$vy = this.$grounded ? -1 : this.$vy + g * dt;
    this.Move(new Vector3(speed.x * dt, this.$vy * dt, speed.z * dt));
    return this.$grounded;
  }
}
CharacterController.schema = [{ n: 'slopeLimit', t: 'float', label: 'Slope Limit' }, { n: 'stepOffset', t: 'float', label: 'Step Offset' }, { n: 'skinWidth', t: 'float', label: 'Skin Width' }, { n: 'minMoveDistance', t: 'float', label: 'Min Move Distance' }, { n: 'center', t: 'Vector3', label: 'Center' }, { n: 'radius', t: 'float', label: 'Radius' }, { n: 'height', t: 'float', label: 'Height' }];
registerComponent(CharacterController, { name: 'CharacterController', menu: 'Physics/Character Controller', single: true });

/* ------------------------------------------------------------------ world */
const IGNORE_RAYCAST = 2;
export class PhysicsWorld {
  constructor(engine) {
    this.engine = engine;
    const w = this.world = new CANNON.World();
    w.gravity.set(0, 0, 0); // gravity is applied per body so useGravity / gravityScale work
    w.frictionGravity = new CANNON.Vec3(0, 9.81, 0); // friction still needs a gravity magnitude
    w.broadphase = new CANNON.SAPBroadphase(w);
    w.allowSleep = true;
    w.solver.iterations = 12; w.solver.tolerance = 0.0001;
    w.defaultContactMaterial.friction = 0.4; w.defaultContactMaterial.restitution = 0;
    w.defaultContactMaterial.contactEquationStiffness = 1e8; w.defaultContactMaterial.contactEquationRelaxation = 3;
    this.ccMat = new CANNON.Material('cc'); w.addContactMaterial(new CANNON.ContactMaterial(this.ccMat, w.defaultMaterial, { friction: 0, restitution: 0 }));
    this.mats = new Map();
    this.entries = new Map(); // owner GO -> {body, go, rb, cc, is2D, shapes:[{shape, collider}]}
    this.colliderOwner = new Map(); // collider -> entry
    this.dirty = new Set(); this.pairs = new Map(); this.ignoredLayers = engine.ignoredLayerPairs || new Set();
    w.addEventListener('beginShapeContact', (e) => this.onBegin(e));
    w.addEventListener('endShapeContact', (e) => this.onEnd(e));
    for (const r of engine.roots) this.markDirty(r);
  }
  dispose() { this.entries.clear(); this.pairs.clear(); }
  get gravity() { const g = this.engine.settings.gravity || [0, -9.81, 0]; return new Vector3(g[0], g[1], g[2]); }
  markDirty(go) { if (!go || go.$template) return; this.engine.walk(go, g => this.dirty.add(g)); for (let t = go.transform._parent; t; t = t._parent) this.dirty.add(t.gameObject); }
  ownerOf(go) { for (let t = go.transform; t; t = t._parent) { const g = t.gameObject; if (g.GetComponent(Rigidbody) || g.GetComponent(Rigidbody2D) || g.GetComponent(CharacterController)) return g; } return go; }
  bodyFor(go) { const e = this.entries.get(this.ownerOf(go)); if (this.dirty.size) this.rebuild(); const e2 = this.entries.get(this.ownerOf(go)); return e2 ? e2.body : (e ? e.body : null); }
  shapeOf(col) { const e = this.colliderOwner.get(col); if (!e) return null; const s = e.shapes.find(x => x.collider === col); return s ? s.shape : null; }
  removeGO(go) { const e = this.entries.get(go); if (e) this.removeEntry(e); for (const [k, en] of this.entries) if (en.go === go) this.removeEntry(en); this.dirty.delete(go); }
  removeEntry(e) {
    this.world.removeBody(e.body); this.entries.delete(e.go);
    for (const s of e.shapes) this.colliderOwner.delete(s.collider);
    for (const [k, p] of this.pairs) if (p.a.body === e.body || p.b.body === e.body) { this.pairs.delete(k); this.dispatchPair(p, 'Exit'); }
  }
  material(pm) { if (!pm) return null; let m = this.mats.get(pm); if (!m) { m = new CANNON.Material({ friction: pm.dynamicFriction, restitution: pm.bounciness }); this.mats.set(pm, m); this.world.addContactMaterial(new CANNON.ContactMaterial(this.ccMat, m, { friction: 0, restitution: 0 })); } return m; }
  rebuild() {
    if (!this.dirty.size) return;
    const owners = new Set();
    for (const g of this.dirty) { if (g.$destroyed) { this.removeGO(g); continue; } owners.add(this.ownerOf(g)); }
    this.dirty.clear();
    // remove stale standalone entries for GOs that now belong to another owner
    for (const [go, e] of [...this.entries]) { if (go.$destroyed || this.ownerOf(go) !== go) this.removeEntry(e); }
    for (const o of owners) this.buildOwner(o);
  }
  collidersOf(owner) {
    const out = [];
    const walk = (g, isRoot) => {
      if (!isRoot && (g.GetComponent(Rigidbody) || g.GetComponent(Rigidbody2D) || g.GetComponent(CharacterController))) return;
      if (!isRoot && !g.GetComponent(Rigidbody) && owner.GetComponent(Rigidbody) === null && owner.GetComponent(Rigidbody2D) === null && owner.GetComponent(CharacterController) === null) return; // static owners only own their own colliders
      for (const c of g.components) if (c instanceof Collider && c._enabled && !c.$destroyed && g._activeH) out.push(c);
      for (const ch of g.transform._children) walk(ch.gameObject, false);
    };
    walk(owner, true);
    return out;
  }
  buildOwner(owner) {
    const old = this.entries.get(owner);
    let vel = null, avel = null;
    if (old) { vel = old.body.velocity.clone(); avel = old.body.angularVelocity.clone(); this.removeEntry(old); }
    if (owner.$destroyed || !owner._activeH) return;
    const rb = owner.GetComponent(Rigidbody), rb2 = owner.GetComponent(Rigidbody2D), cc = owner.GetComponent(CharacterController);
    const cols = cc ? [cc] : this.collidersOf(owner);
    if (!cols.length && !rb && !rb2) return;
    const t = owner.transform;
    const body = new CANNON.Body({ mass: 0 });
    body.position.copy(V(t.position)); body.quaternion.copy(CQ(t.rotation));
    const is2D = !!rb2 || cols.some(c => c instanceof Collider2D);
    const layer = owner.layer | 0;
    body.collisionFilterGroup = 1 << layer;
    let mask = -1; for (const k of this.ignoredLayers) { const [a, b] = k.split(':').map(Number); if (a === layer) mask &= ~(1 << b); if (b === layer) mask &= ~(1 << a); } body.collisionFilterMask = mask;
    const entry = { body, go: owner, rb, rb2, cc, is2D, shapes: [] };
    const ownerInvRot = Quaternion.Inverse(t.rotation), ownerPos = t.position;
    for (const c of cols) {
      const ct = c.transform; const ls = ct.lossyScale; const abs = new Vector3(Math.abs(ls.x), Math.abs(ls.y), Math.abs(ls.z));
      const center = c instanceof Collider2D ? new Vector3(c.offset.x, c.offset.y, 0) : (c.center || new Vector3());
      const wc = ct.TransformPoint(center);
      const relPos = Quaternion.Rotate(ownerInvRot, Vector3.op_Subtraction(wc, ownerPos));
      const relRot = Quaternion.Mul(ownerInvRot, ct.rotation);
      const add = (shape, off = new Vector3(), rot = Quaternion.identity) => {
        const p = Vector3.op_Addition(relPos, Quaternion.Rotate(relRot, off));
        shape.collisionResponse = !c._trigger; shape.$collider = c;
        const m = this.material(c.material); shape.material = c === cc ? this.ccMat : (m || this.world.defaultMaterial);
        body.addShape(shape, V(p), CQ(Quaternion.Mul(relRot, rot)));
        entry.shapes.push({ shape, collider: c }); this.colliderOwner.set(c, entry);
      };
      if (c instanceof BoxCollider) add(new CANNON.Box(new CANNON.Vec3(Math.max(1e-3, c._size.x * abs.x / 2), Math.max(1e-3, c._size.y * abs.y / 2), Math.max(1e-3, c._size.z * abs.z / 2))));
      else if (c instanceof SphereCollider) add(new CANNON.Sphere(Math.max(1e-3, c._radius * Math.max(abs.x, abs.y, abs.z))));
      else if (c instanceof CapsuleCollider || c instanceof CharacterController) this.addCapsule(add, c, abs);
      else if (c instanceof BoxCollider2D) add(new CANNON.Box(new CANNON.Vec3(Math.max(1e-3, c._size.x * abs.x / 2), Math.max(1e-3, c._size.y * abs.y / 2), 1)));
      else if (c instanceof CircleCollider2D) add(new CANNON.Sphere(Math.max(1e-3, c._radius * Math.max(abs.x, abs.y))));
      else if (c instanceof CapsuleCollider2D) { const r = c._size.x * abs.x / 2, h = Math.max(0, c._size.y * abs.y - 2 * r); add(new CANNON.Sphere(r), new Vector3(0, h / 2 / abs.y, 0)); add(new CANNON.Sphere(r), new Vector3(0, -h / 2 / abs.y, 0)); if (h > 0) add(new CANNON.Box(new CANNON.Vec3(r, h / 2, r))); }
      else if (c instanceof MeshCollider) this.addMesh(add, c, abs, !!(rb && !rb._kin) || (rb2 && rb2._type === 0));
    }
    // body type
    if (cc) { body.type = CANNON.Body.DYNAMIC; body.mass = 1; body.fixedRotation = true; body.linearDamping = 0; body.allowSleep = false; }
    else if (rb) {
      body.type = rb._kin ? CANNON.Body.KINEMATIC : CANNON.Body.DYNAMIC; body.mass = rb._kin ? 0 : rb._mass;
      body.linearDamping = 1 - Math.exp(-rb._drag); body.angularDamping = 1 - Math.exp(-rb._adrag);
      applyConstraints(body, rb._constraints);
      body.sleepSpeedLimit = 0.05; body.sleepTimeLimit = 1;
      if (!body.shapes.length) body.addShape(new CANNON.Sphere(0.0001)), body.shapes[body.shapes.length - 1].collisionResponse = false;
    } else if (rb2) {
      body.type = rb2._type === 0 ? CANNON.Body.DYNAMIC : rb2._type === 1 ? CANNON.Body.KINEMATIC : CANNON.Body.STATIC;
      body.mass = rb2._type === 0 ? rb2._mass : 0; body.linearDamping = 1 - Math.exp(-rb2.drag); body.angularDamping = 1 - Math.exp(-rb2.angularDrag);
      body.linearFactor.set(1, 1, 0); body.angularFactor.set(0, 0, rb2._freezeRot ? 0 : 1);
      if (rb2._constraints & 1) body.linearFactor.x = 0; if (rb2._constraints & 2) body.linearFactor.y = 0;
      if (!body.shapes.length) { body.addShape(new CANNON.Sphere(0.0001)); body.shapes[0].collisionResponse = false; }
    } else body.type = CANNON.Body.STATIC;
    body.updateMassProperties();
    if (body.type === CANNON.Body.DYNAMIC) {
      if (vel) { body.velocity.copy(vel); body.angularVelocity.copy(avel); }
      else if (rb) { body.velocity.copy(V(rb._vel)); body.angularVelocity.copy(V(rb._avel)); }
    }
    body.$entry = entry; entry.prevPos = t.position; entry.prevRot = t.rotation;
    this.world.addBody(body); this.entries.set(owner, entry);
    t.$moved = false;
  }
  addCapsule(add, c, abs) {
    const dir = c instanceof CharacterController ? 1 : c._dir;
    const axisScale = [abs.x, abs.y, abs.z][dir]; const other = dir === 0 ? Math.max(abs.y, abs.z) : dir === 1 ? Math.max(abs.x, abs.z) : Math.max(abs.x, abs.y);
    const r = Math.max(1e-3, c._radius * other); const h = Math.max(0, c._height * axisScale - 2 * r);
    const axis = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)][dir];
    const rot = dir === 0 ? Quaternion.Euler(0, 0, 90) : dir === 2 ? Quaternion.Euler(90, 0, 0) : Quaternion.identity;
    const off = (s) => { const v = Vector3.op_Multiply(axis, s * h / 2); return new Vector3(v.x / (abs.x || 1), v.y / (abs.y || 1), v.z / (abs.z || 1)); };
    add(new CANNON.Sphere(r), off(1)); add(new CANNON.Sphere(r), off(-1));
    if (h > 0.001) add(new CANNON.Cylinder(r, r, h, 12), new Vector3(), rot);
  }
  addMesh(add, c, abs, dynamic) {
    const mesh = c.sharedMesh; if (!mesh) return;
    const b = mesh.$builtin;
    if (b === 'Plane') { add(new CANNON.Box(new CANNON.Vec3(5 * abs.x, 0.01, 5 * abs.z)), new Vector3(0, -0.01 / (abs.y || 1), 0)); return; }
    if (b === 'Quad') { add(new CANNON.Box(new CANNON.Vec3(0.5 * abs.x, 0.5 * abs.y, 0.01))); return; }
    if (b === 'Cube') { add(new CANNON.Box(new CANNON.Vec3(abs.x / 2, abs.y / 2, abs.z / 2))); return; }
    if (b === 'Sphere') { add(new CANNON.Sphere(0.5 * Math.max(abs.x, abs.y, abs.z))); return; }
    if (b === 'Cylinder' || b === 'Capsule') { add(new CANNON.Cylinder(0.5 * Math.max(abs.x, abs.z), 0.5 * Math.max(abs.x, abs.z), 2 * abs.y, 16)); return; }
    // model / custom mesh: gather triangles in the collider GO's local Unity space
    const go = c.gameObject; const tris = [];
    const r = go.GetComponent(ctx.engine.typeByName('MeshRenderer'));
    go.obj3d.updateWorldMatrix(true, true); const inv = new THREE.Matrix4().copy(go.obj3d.matrixWorld).invert();
    const collect = (geom, matrix) => {
      const pos = geom.attributes.position; if (!pos) return; const idx = geom.index; const n = idx ? idx.count : pos.count; const v = new THREE.Vector3();
      const get = (i) => { v.fromBufferAttribute(pos, i).applyMatrix4(matrix); return new Vector3(v.x, v.y, -v.z); };
      for (let i = 0; i + 2 < n; i += 3) { const a = idx ? idx.getX(i) : i, bb = idx ? idx.getX(i + 1) : i + 1, cc = idx ? idx.getX(i + 2) : i + 2; tris.push([get(a), get(cc), get(bb)]); }
    };
    if (r && r.holder) r.holder.traverse(n => { if (n.isMesh && n.geometry) { const m = new THREE.Matrix4().multiplyMatrices(inv, n.matrixWorld); collect(n.geometry, m); } });
    else if (mesh.geometry) collect(mesh.geometry, new THREE.Matrix4());
    if (!tris.length) return;
    // scale is already baked by world matrices relative to the GO, except the GO's own scale
    const s = go.transform.lossyScale; for (const t of tris) for (const p of t) { p.x *= s.x; p.y *= s.y; p.z *= s.z; }
    let mn = new Vector3(Infinity, Infinity, Infinity), mx = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const t of tris) for (const p of t) { mn = Vector3.Min(mn, p); mx = Vector3.Max(mx, p); }
    const boxShape = () => { const he = Vector3.op_Multiply(Vector3.op_Subtraction(mx, mn), 0.5); const ctr = Vector3.op_Multiply(Vector3.op_Addition(mx, mn), 0.5); add(new CANNON.Box(new CANNON.Vec3(Math.max(he.x, 0.01), Math.max(he.y, 0.01), Math.max(he.z, 0.01))), new Vector3(ctr.x / (s.x || 1), ctr.y / (s.y || 1), ctr.z / (s.z || 1))); };
    if (c._convex || dynamic || tris.length > 4000) { if (tris.length > 4000 && !c._convex) Debug.LogWarning(`MeshCollider on '${go.name}' has ${tris.length} triangles; using its bounding box for physics.`); boxShape(); return; }
    // non-convex static mesh: one thin prism per triangle (cannon has no box-vs-trimesh test)
    const T = 0.05;
    for (const [a, b2, c2] of tris) {
      const n = Vector3.Cross(Vector3.op_Subtraction(b2, a), Vector3.op_Subtraction(c2, a)); const len = n.magnitude; if (len < 1e-9) continue;
      const nn = Vector3.op_Division(n, len); const ctr = Vector3.op_Division(Vector3.op_Addition(Vector3.op_Addition(a, b2), c2), 3);
      const verts = [a, b2, c2].map(p => Vector3.op_Subtraction(p, ctr)); const back = verts.map(p => Vector3.op_Subtraction(p, Vector3.op_Multiply(nn, T)));
      const all = [...verts, ...back].map(p => new CANNON.Vec3(p.x, p.y, p.z));
      // faces must wind counter-clockwise seen from outside; pick order from the normal
      const ccw = Vector3.Dot(Vector3.Cross(Vector3.op_Subtraction(verts[1], verts[0]), Vector3.op_Subtraction(verts[2], verts[0])), nn) > 0;
      const top = ccw ? [0, 1, 2] : [0, 2, 1], bot = ccw ? [3, 5, 4] : [3, 4, 5];
      const faces = [top, bot]; const ring = ccw ? [0, 1, 2] : [0, 2, 1];
      for (let i = 0; i < 3; i++) { const p0 = ring[i], p1 = ring[(i + 1) % 3]; faces.push([p1, p0, p0 + 3, p1 + 3]); }
      let shape; try { shape = new CANNON.ConvexPolyhedron({ vertices: all, faces }); } catch { continue; }
      add(shape, new Vector3(ctr.x / (s.x || 1), ctr.y / (s.y || 1), ctr.z / (s.z || 1)));
    }
  }
  shapeAABB(shape) { const b = shape.body; const i = b.shapes.indexOf(shape); const pos = new CANNON.Vec3(), q = new CANNON.Quaternion(); b.quaternion.vmult(b.shapeOffsets[i], pos); pos.vadd(b.position, pos); b.quaternion.mult(b.shapeOrientations[i], q); const lo = new CANNON.Vec3(), hi = new CANNON.Vec3(); shape.calculateWorldAABB(pos, q, lo, hi); return { min: UV(lo), max: UV(hi) }; }
  // ---- transforms
  writeTransform(go, pos, rot) {
    const t = go.transform;
    if (pos) t._lp = t._parent ? t._parent.InverseTransformPoint(pos) : pos.clone();
    if (rot) { t._lr = t._parent ? Quaternion.Mul(Quaternion.Inverse(t._parent.rotation), rot) : new Quaternion(rot.x, rot.y, rot.z, rot.w); t._le = null; }
    t.$sync(); this.clearMoved(t);
  }
  clearMoved(t) { t.$moved = false; for (const c of t._children) this.clearMoved(c); }
  movePosition(rb, p) { const e = this.entries.get(this.ownerOf(rb.gameObject)); if (!e) { rb.transform.position = p; return; } e.movePos = p; }
  moveRotation(rb, q) { const e = this.entries.get(this.ownerOf(rb.gameObject)); if (!e) { rb.transform.rotation = q; return; } e.moveRot = q; }
  // ---- step
  step(dt) {
    this.rebuild();
    const g = this.gravity; const g2 = this.engine.U.Physics2D ? this.engine.U.Physics2D.gravity : new Vector2(0, -9.81);
    for (const e of this.entries.values()) {
      const b = e.body, t = e.go.transform;
      if (t.$moved) {
        const p = t.position, r = t.rotation;
        if (b.type === CANNON.Body.KINEMATIC) { b.velocity.set((p.x - b.position.x) / dt, (p.y - b.position.y) / dt, (p.z - b.position.z) / dt); }
        b.position.set(p.x, p.y, p.z); b.quaternion.set(r.x, r.y, r.z, r.w); b.previousPosition.copy(b.position); b.interpolatedPosition.copy(b.position); b.aabbNeedsUpdate = true; if (b.type === CANNON.Body.DYNAMIC) b.wakeUp();
        this.clearMoved(t);
      } else if (b.type === CANNON.Body.KINEMATIC && !e.movePos) b.velocity.set(0, 0, 0);
      if (e.movePos) { const p = e.movePos; if (b.type === CANNON.Body.KINEMATIC) { b.velocity.set((p.x - b.position.x) / dt, (p.y - b.position.y) / dt, (p.z - b.position.z) / dt); } else { b.position.set(p.x, p.y, p.z); } e.movePos = null; }
      if (e.moveRot) { const q = e.moveRot; b.quaternion.set(q.x, q.y, q.z, q.w); e.moveRot = null; }
      if (b.type !== CANNON.Body.DYNAMIC) continue;
      if (e.cc) {
        const cc = e.cc; const want = cc.$wantFrame >= Time.frameCount - 1 && cc.$want ? cc.$want : null;
        b.velocity.set(want ? want.x : 0, want ? want.y : 0, want ? want.z : 0);
        continue;
      }
      if (e.rb && e.rb._gravity) { b.force.x += g.x * b.mass; b.force.y += g.y * b.mass; b.force.z += g.z * b.mass; }
      if (e.rb2) { const s = e.rb2.gravityScale; b.force.x += g2.x * b.mass * s; b.force.y += g2.y * b.mass * s; }
      const mav = e.rb ? e.rb.maxAngularVelocity : 50; const av = b.angularVelocity; const l = av.length(); if (l > mav) av.scale(mav / l, av);
    }
    this.stepping = true;
    this.world.step(dt);
    this.stepping = false;
    // write back
    for (const e of this.entries.values()) {
      const b = e.body;
      if (b.type === CANNON.Body.DYNAMIC && b.sleepState !== CANNON.Body.SLEEPING) this.writeTransform(e.go, UV(b.position), e.cc ? null : UQ(b.quaternion));
      else if (b.type === CANNON.Body.KINEMATIC && (b.velocity.x || b.velocity.y || b.velocity.z)) this.writeTransform(e.go, UV(b.position), null);
      if (e.cc) this.updateCC(e);
    }
    this.dispatchStay();
  }
  updateCC(e) {
    const cc = e.cc; let grounded = false, flags = 0;
    for (const c of this.world.contacts) {
      let n = null;
      if (c.bi === e.body) n = c.ni.negate(new CANNON.Vec3()); else if (c.bj === e.body) n = c.ni.clone(); else continue;
      if (n.y > 0.6) { grounded = true; flags |= CollisionFlags.Below; } else if (n.y < -0.6) flags |= CollisionFlags.Above; else flags |= CollisionFlags.Sides;
    }
    cc.$grounded = grounded; cc.$flags = flags;
  }
  // ---- contacts
  key(a, b) { return a.id < b.id ? a.id + ':' + b.id : b.id + ':' + a.id; }
  onBegin(e) {
    const ca = e.shapeA && e.shapeA.$collider, cb = e.shapeB && e.shapeB.$collider; if (!ca || !cb) return;
    const k = this.key(e.shapeA, e.shapeB); if (this.pairs.has(k)) return;
    const trigger = ca._trigger || cb._trigger;
    const ea = e.bodyA.$entry, eb = e.bodyB.$entry;
    if (!trigger && ea && eb && e.bodyA.type !== CANNON.Body.DYNAMIC && e.bodyB.type !== CANNON.Body.DYNAMIC) return;
    const p = { a: ca, b: cb, trigger, bodyA: e.bodyA, bodyB: e.bodyB, is2D: (ea && ea.is2D) || (eb && eb.is2D) };
    this.pairs.set(k, p);
    this.dispatchPair(p, 'Enter');
  }
  onEnd(e) { if (!e.shapeA || !e.shapeB) return; const k = this.key(e.shapeA, e.shapeB); const p = this.pairs.get(k); if (!p) return; this.pairs.delete(k); this.dispatchPair(p, 'Exit'); }
  dispatchStay() { for (const p of [...this.pairs.values()]) this.dispatchPair(p, 'Stay'); }
  contactInfo(p, me) {
    let point = null, normal = null;
    for (const c of this.world.contacts) {
      if ((c.bi === p.bodyA && c.bj === p.bodyB) || (c.bi === p.bodyB && c.bj === p.bodyA)) {
        const pt = new CANNON.Vec3(); c.bi.position.vadd(c.ri, pt); point = UV(pt);
        const n = c.ni.clone(); const meIsI = c.bi === (me === p.a ? p.bodyA : p.bodyB); if (meIsI) n.negate(n); normal = UV(n); break;
      }
    }
    return { point: point || Vector3.Lerp(UV(p.bodyA.position), UV(p.bodyB.position), 0.5), normal: normal || Vector3.up };
  }
  dispatchPair(p, phase) {
    const eng = this.engine;
    if (p.a.$destroyed || p.b.$destroyed) { if (phase !== 'Exit') return; }
    const sides = [[p.a, p.b, p.bodyA, p.bodyB], [p.b, p.a, p.bodyB, p.bodyA]];
    for (const [me, other, myBody, otherBody] of sides) {
      if (!me.gameObject || me.$destroyed && phase !== 'Exit') continue;
      const targets = new Set([me.gameObject]); const rbOwner = myBody.$entry ? myBody.$entry.go : null; if (rbOwner) targets.add(rbOwner);
      let name, arg;
      if (p.trigger) { name = (p.is2D ? 'OnTrigger' + phase + '2D' : 'OnTrigger' + phase); arg = other; }
      else {
        name = p.is2D ? 'OnCollision' + phase + '2D' : 'OnCollision' + phase;
        const rel = Vector3.op_Subtraction(UV(otherBody.velocity), UV(myBody.velocity));
        const info = this.contactInfo(p, me);
        const cp = new (p.is2D ? ContactPoint2D : ContactPoint)(p.is2D ? Vector2.$conv(info.point) : info.point, p.is2D ? Vector2.$conv(info.normal) : info.normal, me, other);
        arg = p.is2D ? new Collision2D(me, other, Vector2.$conv(rel), [cp]) : new Collision(me, other, rel, [cp]);
        if (me instanceof CharacterController && phase !== 'Exit') { const hit = new ControllerColliderHit(me, other, info.point, info.normal, me.$moveDir || new Vector3()); for (const c of [...me.gameObject.components]) if (c instanceof MonoBehaviour && c._enabled && typeof c.OnControllerColliderHit === 'function') eng.safeCall(c, 'OnControllerColliderHit', [hit]); }
      }
      for (const go of targets) {
        if (go.$destroyed) continue;
        for (const c of [...go.components]) if (c instanceof MonoBehaviour && !c.$destroyed && c._enabled && typeof c[name] === 'function') eng.safeCall(c, name, [arg]);
      }
    }
  }
  isTouching(go, col) { const e = this.entries.get(this.ownerOf(go)); if (!e) return false; for (const p of this.pairs.values()) if ((p.bodyA === e.body && (!col || p.b === col)) || (p.bodyB === e.body && (!col || p.a === col))) return true; return false; }
  isTouchingLayers(go, mask) { const e = this.entries.get(this.ownerOf(go)); if (!e) return false; for (const p of this.pairs.values()) { const other = p.bodyA === e.body ? p.b : p.bodyB === e.body ? p.a : null; if (other && (mask & (1 << other.gameObject.layer))) return true; } return false; }
  // ---- queries
  raycast(origin, dir, maxDist = Infinity, mask = -5, ignoreGO = null, onlyCollider = null, qti = 0) {
    this.rebuild();
    const d = Vector3.$conv(dir).normalized; if (d.sqrMagnitude < 1e-12) return null;
    const dist = Math.min(maxDist === undefined || maxDist === null ? Infinity : maxDist, 100000);
    const from = V(origin), to = V(Vector3.op_Addition(Vector3.$conv(origin), Vector3.op_Multiply(d, dist)));
    const hits = [];
    this.world.raycastAll(from, to, { skipBackfaces: true, collisionFilterMask: mask, checkCollisionResponse: false }, (r) => {
      const col = r.shape && r.shape.$collider; if (!col) return;
      if (onlyCollider && col !== onlyCollider) return;
      if (ignoreGO && col.gameObject === ignoreGO) return;
      if (col._trigger && (qti === QueryTriggerInteraction.Ignore || (qti === 0 && this.engine.U.Physics.queriesHitTriggers === false))) return;
      hits.push({ dist: r.distance, point: UV(r.hitPointWorld), normal: UV(r.hitNormalWorld), col });
    });
    if (!hits.length) return null;
    hits.sort((a, b) => a.dist - b.dist);
    const h = hits[0]; const out = new RaycastHit(); out.point = h.point; out.normal = h.normal.normalized; out.distance = h.dist; out.collider = h.col; return out;
  }
  raycastAll(origin, dir, maxDist = Infinity, mask = -5, qti = 0) {
    this.rebuild();
    const d = Vector3.$conv(dir).normalized; const dist = Math.min(maxDist ?? Infinity, 100000);
    const from = V(origin), to = V(Vector3.op_Addition(Vector3.$conv(origin), Vector3.op_Multiply(d, dist)));
    const out = []; const seen = new Set();
    this.world.raycastAll(from, to, { skipBackfaces: true, collisionFilterMask: mask, checkCollisionResponse: false }, (r) => {
      const col = r.shape && r.shape.$collider; if (!col || seen.has(col)) return; if (col._trigger && qti === 1) return; seen.add(col);
      const h = new RaycastHit(); h.point = UV(r.hitPointWorld); h.normal = UV(r.hitNormalWorld); h.distance = r.distance; h.collider = col; out.push(h);
    });
    return out;
  }
  overlapSphere(center, radius, mask = -1, qti = 0) {
    this.rebuild();
    const out = []; const c = Vector3.$conv(center);
    for (const e of this.entries.values()) {
      if (!(mask & e.body.collisionFilterGroup)) continue;
      for (const s of e.shapes) {
        if (out.includes(s.collider)) continue; if (s.collider._trigger && qti === 1) continue;
        const bb = this.shapeAABB(s.shape); const cl = new Vector3(Mathf.Clamp(c.x, bb.min.x, bb.max.x), Mathf.Clamp(c.y, bb.min.y, bb.max.y), Mathf.Clamp(c.z, bb.min.z, bb.max.z));
        if (Vector3.Distance(cl, c) <= radius) out.push(s.collider);
      }
    }
    return out;
  }
  overlapBox(center, half, mask = -1) {
    this.rebuild(); const out = []; const c = Vector3.$conv(center);
    for (const e of this.entries.values()) { if (!(mask & e.body.collisionFilterGroup)) continue; for (const s of e.shapes) { const bb = this.shapeAABB(s.shape); if (bb.max.x >= c.x - half.x && bb.min.x <= c.x + half.x && bb.max.y >= c.y - half.y && bb.min.y <= c.y + half.y && bb.max.z >= c.z - half.z && bb.min.z <= c.z + half.z && !out.includes(s.collider)) out.push(s.collider); } }
    return out;
  }
}

/* ------------------------------------------------------------------ static API */
function parseRay(args) {
  let origin, dir, rest;
  if (args[0] instanceof Ray) { origin = args[0].origin; dir = args[0].direction; rest = args.slice(1); }
  else { origin = args[0]; dir = args[1]; rest = args.slice(2); }
  let hitRef = null; if (isRef(rest[0])) hitRef = rest.shift();
  return { origin, dir, hitRef, maxDistance: rest[0] ?? Infinity, mask: rest[1] ?? -5, qti: rest[2] ?? 0 };
}
const W = () => ctx.engine && ctx.engine.physics;
export const Physics = {
  DefaultRaycastLayers: -5, AllLayers: -1, IgnoreRaycastLayer: 4, queriesHitTriggers: true, autoSyncTransforms: true, bounceThreshold: 2, defaultSolverIterations: 6, sleepThreshold: 0.005,
  get gravity() { const g = ctx.engine.settings.gravity || [0, -9.81, 0]; return new Vector3(g[0], g[1], g[2]); },
  set gravity(v) { ctx.engine.settings.gravity = [v.x, v.y, v.z]; },
  Raycast(...args) {
    const r = parseRay(args); const w = W(); if (!w) return false;
    const h = w.raycast(r.origin, r.dir, r.maxDistance, r.mask, null, null, r.qti);
    if (r.hitRef) r.hitRef.v = h || new RaycastHit();
    return !!h;
  },
  RaycastAll(...args) { const r = parseRay(args); const w = W(); return w ? w.raycastAll(r.origin, r.dir, r.maxDistance, r.mask, r.qti) : []; },
  RaycastNonAlloc(ray, results, max, mask) { const hits = Physics.RaycastAll(ray, max, mask); hits.forEach((h, i) => { if (i < results.length) results[i] = h; }); return Math.min(hits.length, results.length); },
  Linecast(a, b, ...rest) { let hitRef = null; if (isRef(rest[0])) hitRef = rest.shift(); const d = Vector3.op_Subtraction(b, a); const w = W(); if (!w) return false; const h = w.raycast(a, d, d.magnitude, rest[0] ?? -5); if (hitRef) hitRef.v = h || new RaycastHit(); return !!h; },
  SphereCast(...args) {
    let origin, radius, dir, rest;
    if (args[0] instanceof Ray) { origin = args[0].origin; dir = args[0].direction; radius = args[1]; rest = args.slice(2); } else { origin = args[0]; radius = args[1]; dir = args[2]; rest = args.slice(3); }
    let hitRef = null; if (isRef(rest[0])) hitRef = rest.shift(); const max = rest[0] ?? Infinity, mask = rest[1] ?? -5;
    const w = W(); if (!w) return false; const d = Vector3.$conv(dir).normalized;
    let best = w.raycast(origin, d, max, mask);
    const perp = Vector3.Cross(d, Math.abs(d.y) < 0.9 ? Vector3.up : Vector3.right).normalized; const perp2 = Vector3.Cross(d, perp);
    for (const off of [perp, Vector3.op_UnaryNegation(perp), perp2, Vector3.op_UnaryNegation(perp2)]) { const h = w.raycast(Vector3.op_Addition(origin, Vector3.op_Multiply(off, radius * 0.9)), d, max, mask); if (h && (!best || h.distance < best.distance)) best = h; }
    if (hitRef) hitRef.v = best || new RaycastHit(); return !!best;
  },
  SphereCastAll(origin, radius, dir, max, mask) { return Physics.RaycastAll(origin, dir, max, mask); },
  CapsuleCast(p1, p2, radius, dir, ...rest) { const c = Vector3.Lerp(p1, p2, 0.5); return Physics.SphereCast(c, radius, dir, ...rest); },
  BoxCast(center, half, dir, ...rest) { let hitRef = null; if (isRef(rest[0])) hitRef = rest.shift(); return Physics.SphereCast(center, Math.max(half.x, half.y), dir, ...(hitRef ? [hitRef] : []), ...rest.slice(1)); },
  OverlapSphere(c, r, mask = -1, qti = 0) { const w = W(); return w ? w.overlapSphere(c, r, mask, qti) : []; },
  OverlapSphereNonAlloc(c, r, results, mask = -1) { const a = Physics.OverlapSphere(c, r, mask); a.forEach((x, i) => { if (i < results.length) results[i] = x; }); return Math.min(a.length, results.length); },
  OverlapBox(c, half, rot, mask = -1) { const w = W(); return w ? w.overlapBox(c, half, mask) : []; },
  OverlapCapsule(a, b, r, mask = -1) { const w = W(); return w ? w.overlapSphere(Vector3.Lerp(a, b, 0.5), r + Vector3.Distance(a, b) / 2, mask) : []; },
  CheckSphere(c, r, mask = -1, qti = 0) { return Physics.OverlapSphere(c, r, mask, qti).length > 0; },
  CheckBox(c, half, rot, mask = -1) { return Physics.OverlapBox(c, half, rot, mask).length > 0; },
  CheckCapsule(a, b, r, mask = -1) { return Physics.OverlapCapsule(a, b, r, mask).length > 0; },
  IgnoreCollision() {},
  IgnoreLayerCollision(a, b, ignore = true) { const eng = ctx.engine; eng.ignoredLayerPairs = eng.ignoredLayerPairs || new Set(); const k = Math.min(a, b) + ':' + Math.max(a, b); if (ignore) eng.ignoredLayerPairs.add(k); else eng.ignoredLayerPairs.delete(k); const w = W(); if (w) { w.ignoredLayers = eng.ignoredLayerPairs; for (const r of eng.roots) w.markDirty(r); } },
  GetIgnoreLayerCollision(a, b) { const s = ctx.engine.ignoredLayerPairs; return !!(s && s.has(Math.min(a, b) + ':' + Math.max(a, b))); },
  SyncTransforms() {}, Simulate(dt) { const w = W(); if (w) w.step(dt); },
  ClosestPoint(p, col) { return col.ClosestPoint(p); },
  ComputePenetration() { return false; },
};
export const Physics2D = {
  _g: new Vector2(0, -9.81), get gravity() { return this._g.clone(); }, set gravity(v) { this._g = Vector2.$conv(v); },
  DefaultRaycastLayers: -5, AllLayers: -1, queriesHitTriggers: true, queriesStartInColliders: true,
  Raycast(origin, dir, distance = Infinity, mask = -5) {
    const w = W(); const out = new RaycastHit2D(); if (!w) return out;
    const h = w.raycast(new Vector3(origin.x, origin.y, 0), new Vector3(dir.x, dir.y, 0), distance, mask, null, null, 0);
    if (h) { out.point = new Vector2(h.point.x, h.point.y); out.normal = new Vector2(h.normal.x, h.normal.y).normalized; out.distance = h.distance; out.collider = h.collider; out.fraction = distance !== Infinity ? h.distance / distance : 0; }
    return out;
  },
  RaycastAll(origin, dir, distance = Infinity, mask = -5) { const w = W(); if (!w) return []; return w.raycastAll(new Vector3(origin.x, origin.y, 0), new Vector3(dir.x, dir.y, 0), distance, mask).map(h => { const o = new RaycastHit2D(); o.point = new Vector2(h.point.x, h.point.y); o.normal = new Vector2(h.normal.x, h.normal.y); o.distance = h.distance; o.collider = h.collider; return o; }); },
  Linecast(a, b, mask = -5) { const d = Vector2.op_Subtraction(b, a); return Physics2D.Raycast(a, d, d.magnitude, mask); },
  CircleCast(origin, r, dir, distance = Infinity, mask = -5) { return Physics2D.Raycast(origin, dir, distance, mask); },
  BoxCast(origin, size, angle, dir, distance = Infinity, mask = -5) { return Physics2D.Raycast(origin, dir, distance, mask); },
  OverlapCircle(p, r, mask = -1) { const w = W(); if (!w) return null; return w.overlapSphere(new Vector3(p.x, p.y, 0), r, mask)[0] || null; },
  OverlapCircleAll(p, r, mask = -1) { const w = W(); return w ? w.overlapSphere(new Vector3(p.x, p.y, 0), r, mask) : []; },
  OverlapPoint(p, mask = -1) { return Physics2D.OverlapCircle(p, 0.001, mask); },
  OverlapBox(p, size, angle, mask = -1) { const w = W(); if (!w) return null; return w.overlapBox(new Vector3(p.x, p.y, 0), new Vector3(size.x / 2, size.y / 2, 50), mask)[0] || null; },
  OverlapBoxAll(p, size, angle, mask = -1) { const w = W(); return w ? w.overlapBox(new Vector3(p.x, p.y, 0), new Vector3(size.x / 2, size.y / 2, 50), mask) : []; },
  OverlapArea(a, b, mask = -1) { return Physics2D.OverlapBox(Vector2.Lerp(a, b, 0.5), new Vector2(Math.abs(b.x - a.x), Math.abs(b.y - a.y)), 0, mask); },
  IgnoreCollision() {}, IgnoreLayerCollision(a, b, i) { Physics.IgnoreLayerCollision(a, b, i); },
};
export class LayerMaskValue {}
