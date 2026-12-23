using System.Collections.Generic;
using System.IO;
using System.Text;
using UnityEngine;

namespace EvilVlogger
{
    /// <summary>Vikku: his body (mesh and skeleton from tools/vikku), the way he moves, and how he hunts.
    /// He hears noise, sees ahead of him, is told by his viewers when a camera has you, and goes to fix dead cameras.</summary>
    public class Vikku : MonoBehaviour
    {
        public enum State { Patrol, Look, Investigate, Fix, Chase, Search, Hunt, Grab }

        public State state = State.Patrol;
        public World world;
        public Player player;
        public GameAudio sound;
        public Transform phone, head;
        public System.Action onCaught;
        public System.Action<string> onSay;
        public float walk = 1.35f, run = 3.0f, hearing = 1f, viewers;           // viewers 0..1 make him faster
        public bool asleep;

        readonly Dictionary<string, Transform> bone = new Dictionary<string, Transform>();
        readonly Dictionary<string, Vector3> now = new Dictionary<string, Vector3>();
        readonly List<Vector3> way = new List<Vector3>();
        Vector3 goal, lastSeen;
        int at, patrol = -1;
        float shine, phase, speed, timer, repath, seen, lostFor, sayT = 4f, lookYaw, stuck;
        World.Cam fixing;
        Vector3 hips;
        static readonly int Phone = Shader.PropertyToID("_EVPhone"), PhoneDir = Shader.PropertyToID("_EVPhoneDir");

        public bool Hunting { get { return state == State.Chase || state == State.Hunt; } }

        public static Vikku Create(World w, Transform parent)
        {
            var go = new GameObject("Vikku");
            go.transform.SetParent(parent, false);
            var v = go.AddComponent<Vikku>();
            v.world = w;
            v.Body();
            v.transform.position = World.V(w.data.vikku);
            return v;
        }

        void Body()
        {
            using (var r = new BinaryReader(new MemoryStream(World.Bytes("vikku"))))
            {
                r.ReadInt32();
                int n = r.ReadInt32();
                var m = new Mesh { name = "Vikku" };
                m.SetVertices(World.V3(r, n));
                m.SetNormals(World.V3(r, n));
                var uv = new List<Vector2>(n);
                for (int i = 0; i < n; i++) uv.Add(new Vector2(r.ReadSingle(), r.ReadSingle()));
                m.SetUVs(0, uv);
                m.SetColors(World.Colours(r, n));
                var bi = new int[n * 4];
                for (int i = 0; i < bi.Length; i++) bi[i] = r.ReadInt32();
                var bw = new BoneWeight[n];
                for (int i = 0; i < n; i++)
                    bw[i] = new BoneWeight { boneIndex0 = bi[i * 4], boneIndex1 = bi[i * 4 + 1], boneIndex2 = bi[i * 4 + 2], boneIndex3 = bi[i * 4 + 3], weight0 = r.ReadSingle(), weight1 = r.ReadSingle(), weight2 = r.ReadSingle(), weight3 = r.ReadSingle() };
                m.boneWeights = bw;
                int subs = r.ReadInt32();
                m.subMeshCount = subs;
                var mats = new Material[subs];
                for (int s = 0; s < subs; s++)
                {
                    mats[s] = world.Surface(Encoding.UTF8.GetString(r.ReadBytes(r.ReadInt32())), false);
                    var idx = new int[r.ReadInt32()];
                    for (int i = 0; i < idx.Length; i++) idx[i] = r.ReadInt32();
                    m.SetTriangles(idx, s);
                }
                int bones = r.ReadInt32();
                var tr = new Transform[bones];
                var rest = new Vector3[bones];
                var bind = new Matrix4x4[bones];
                for (int i = 0; i < bones; i++)
                {
                    string nm = Encoding.UTF8.GetString(r.ReadBytes(r.ReadInt32()));
                    int p = r.ReadInt32();
                    rest[i] = new Vector3(r.ReadSingle(), r.ReadSingle(), r.ReadSingle());
                    tr[i] = new GameObject(nm).transform;
                    tr[i].SetParent(p < 0 ? transform : tr[p], false);
                    tr[i].localPosition = p < 0 ? rest[i] : rest[i] - rest[p];
                    bind[i] = Matrix4x4.Translate(-rest[i]);
                    bone[nm] = tr[i];
                    now[nm] = Vector3.zero;
                }
                m.bindposes = bind;
                m.RecalculateBounds();
                var sk = gameObject.AddComponent<SkinnedMeshRenderer>();
                sk.sharedMesh = m;
                sk.bones = tr;
                sk.rootBone = tr[0];
                sk.sharedMaterials = mats;
                sk.updateWhenOffscreen = true;
                sk.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
                hips = tr[0].localPosition;
            }
            head = bone["head"];
            phone = new GameObject("Phone light").transform;
            phone.SetParent(bone["handL"], false);
            phone.localPosition = new Vector3(0f, 0.1f, 0.03f);
        }

        // ------------------------------------------------------------------------------------------ moving his body
        void Aim(string b, float x, float y, float z, float dt, float rate = 9f)
        {
            Vector3 v = now[b] = Vector3.Lerp(now[b], new Vector3(x, y, z), 1f - Mathf.Exp(-dt * rate));
            bone[b].localRotation = Quaternion.AngleAxis(-v.z, Vector3.up) * Quaternion.AngleAxis(v.y, Vector3.forward) * Quaternion.AngleAxis(v.x, Vector3.right);
        }

        void Animate(float dt)
        {
            float g = Mathf.Clamp01(speed / 1.2f), fast = Mathf.InverseLerp(1.6f, 3.2f, speed);
            phase += dt * (speed * Mathf.Lerp(4.3f, 3.1f, fast));
            float s = Mathf.Sin(phase), c = Mathf.Cos(phase), limp = 1f + 0.18f * Mathf.Sin(phase * 0.5f);
            float stride = Mathf.Lerp(27f, 44f, fast) * g, breathe = Mathf.Sin(Time.time * 1.7f);
            bone["pelvis"].localPosition = hips + new Vector3(s * 0.014f * g, -0.018f * g * (1f + Mathf.Cos(phase * 2f)) - 0.05f * fast, 0f);
            if (state == State.Grab)
            {
                Aim("spine", 16f, 0f, 0f, dt, 14f); Aim("chest", 18f, 0f, 0f, dt, 14f); Aim("head", -24f, 15f + 3f * Mathf.Sin(Time.time * 31f), 0f, dt, 20f);
                Aim("armR", -86f, 16f, 14f, dt, 16f); Aim("foreR", -14f, 0f, 10f, dt, 16f); Aim("handR", -18f, 0f, 0f, dt, 16f);
                Aim("armL", -44f, -20f, 0f, dt, 14f); Aim("foreL", -104f, 0f, -10f, dt, 14f); Aim("handL", 122f, 0f, 0f, dt, 14f);
                return;
            }
            Aim("pelvis", 2f * g + 6f * fast, 0f, s * 6f * g, dt);
            Aim("spine", 10f + breathe * 0.6f + 6f * fast, 0f, -s * 4f * g, dt);
            Aim("chest", 13f + breathe + 5f * fast, 0f, -s * 5f * g, dt);
            Aim("neck", 4f, 0f, 0f, dt);
            float tilt = Hunting ? 14f : 8f;
            Aim("head", -17f - 8f * fast, tilt + 2f * Mathf.Sin(Time.time * 0.7f), Mathf.Clamp(-lookYaw, -62f, 62f), dt, 6f);
            Aim("armL", Mathf.Lerp(-28f, -44f, fast) + c * 2f * g, -8f, 0f, dt); Aim("foreL", -80f, 0f, -14f, dt); Aim("handL", 102f, 0f, 0f, dt);
            float reach = Hunting ? -58f : 4f;
            Aim("armR", reach + s * Mathf.Lerp(22f, 14f, fast) * g, 7f, 0f, dt); Aim("foreR", -14f - 14f * g - (Hunting ? 12f : 0f), 0f, 0f, dt); Aim("handR", Hunting ? -20f : 0f, 0f, 0f, dt);
            Aim("thighL", -s * stride * limp - 3f, 0f, 0f, dt, 22f); Aim("thighR", s * stride - 3f, 0f, 0f, dt, 22f);
            Aim("shinL", 5f + Mathf.Max(0f, c) * stride * 1.5f, 0f, 0f, dt, 22f); Aim("shinR", 5f + Mathf.Max(0f, -c) * stride * 1.5f, 0f, 0f, dt, 22f);
            Aim("footL", s * 10f * g, 0f, 0f, dt, 20f); Aim("footR", -s * 10f * g, 0f, 0f, dt, 20f);
        }

        float stepSign = 1f;
        void Steps()
        {
            float s = Mathf.Sin(phase);
            if (s * stepSign > -0.6f || speed < 0.3f) return;
            stepSign = -stepSign;
            if (sound != null) sound.Play3D("footstep_" + Random.Range(1, 7), transform.position, Hunting ? -2f : -7f, Random.Range(0.72f, 0.84f));
        }

        // ------------------------------------------------------------------------------------------ hunting
        public void Reset()
        {
            transform.position = World.V(world.data.vikku);
            way.Clear();
            state = State.Patrol;
            fixing = null;
            seen = 0f; timer = 2f; speed = 0f; patrol = -1;
        }

        void Go(Vector3 p) { goal = p; at = 0; repath = 0.6f; world.Path(transform.position, p, way); }

        public void Hear(Vector3 p, float loud)
        {
            if (asleep || state == State.Chase || state == State.Grab) return;
            float d = Vector3.Distance(transform.position, p) + (Mathf.Abs(transform.position.y - p.y) > 1.5f ? 3f : 0f);
            if (d > loud * hearing) return;
            if (state != State.Hunt) { state = State.Investigate; Say("noise"); }
            timer = 0f;
            Go(p);
        }

        /// <summary>The chat has seen you on a camera and tells him where.</summary>
        public void Told(Vector3 p)
        {
            if (asleep || Hunting || state == State.Grab) return;
            if (state != State.Investigate || Vector3.Distance(goal, p) > 1.5f) { Say("chat"); Go(p); }
            state = State.Investigate;
            timer = 0f;
        }

        public void CameraDead(World.Cam c)
        {
            if (asleep || state != State.Patrol && state != State.Look) return;
            fixing = c;
            state = State.Fix;
            Say("camera");
            Go(c.p == null ? c.eye : World.V(c.p.pos) - c.fwd * 0.5f);
        }

        void Say(string what)
        {
            if (state == State.Hunt) return;
            sayT = Random.Range(9f, 17f);
            if (onSay != null) onSay(what);
        }

        bool SeesPlayer()
        {
            if (player == null || player.hidden) return false;
            Vector3 eye = transform.position + Vector3.up * 1.68f, to = player.Head - eye;
            float d = to.magnitude, a = Vector3.Angle(transform.forward, new Vector3(to.x, 0f, to.z));
            float reach = (player.crouched ? 6.5f : 10f) * (world.finale > 0.5f ? 0.65f : 1f);
            if (d > reach || a > (d < 1.4f ? 115f : 58f)) return false;
            return world.Sees(eye, player.Head) || world.Sees(eye, player.transform.position + Vector3.up * 0.7f);
        }

        void Update()
        {
            float dt = Mathf.Min(Time.deltaTime, 0.1f);
            if (dt <= 0f) return;
            if (!asleep && state != State.Grab) Think(dt);
            Animate(dt);
            Steps();
            shine = Mathf.MoveTowards(shine, state == State.Grab ? 1f : 0f, dt * 3f);   // his phone lights the mask for the picture
            world.Relight(this, 1.2f, shine);
        }

        void LateUpdate()
        {
            Vector3 p = phone.position;
            float on = state == State.Hunt ? 0f : 1.7f;                        // in the finale he hunts in the dark
            Shader.SetGlobalVector(Phone, new Vector4(p.x, p.y, p.z, asleep ? 0f : on));
            Vector3 d = (transform.forward + Vector3.down * 0.42f).normalized;
            Shader.SetGlobalVector(PhoneDir, new Vector4(d.x, d.y, d.z, 0f));
        }

        void Think(float dt)
        {
            bool see = SeesPlayer();
            float near = Vector3.Distance(transform.position, player.transform.position);
            seen = Mathf.Clamp01(seen + (see ? dt * (near < 3f ? 5f : 1.9f) : -dt * 0.7f));
            if (see) { lastSeen = player.transform.position; lostFor = 0f; } else lostFor += dt;
            if (seen >= 0.75f && !Hunting)
            {
                state = State.Chase;
                Say("found");
                if (sound != null) sound.Play("spotted", -4f);
            }
            if (state == State.Chase)
            {
                repath -= dt;
                if (lostFor < 1.2f && !player.hidden) lastSeen = player.transform.position;
                if (repath <= 0f) { repath = 0.3f; Go(lastSeen); repath = 0.3f; }
                if (lostFor > 1.2f && Arrived()) { state = State.Search; timer = 0f; Say("lost"); }
            }
            else if (state == State.Hunt)
            {
                repath -= dt;
                if (repath <= 0f)
                {
                    Vector2 off = Random.insideUnitCircle * (see ? 0f : 2.2f);       // he has no feed now, only a rough idea
                    Go(player.hidden ? goal : player.transform.position + new Vector3(off.x, 0f, off.y));
                    repath = see ? 0.3f : 2.6f;
                }
            }
            else if (Arrived())
            {
                timer += dt;
                float wait = state == State.Search ? 5.5f : state == State.Investigate ? 3.4f : state == State.Fix ? 2.2f : 1.7f;
                lookYaw = Mathf.Lerp(lookYaw, Mathf.Sin(timer * 1.9f) * 58f, dt * 4f);
                if (timer > wait)
                {
                    if (state == State.Fix && fixing != null) { fixing.on = true; fixing.offFor = 0f; fixing = null; if (sound != null) sound.Play3D("switch", transform.position, -8f); }
                    state = State.Patrol;
                    timer = 0f;
                    int n = world.data.patrol.Length / 3, next;
                    do next = Random.Range(0, n); while (next == patrol && n > 1);
                    patrol = next;
                    Go(World.V(world.data.patrol, next * 3));
                }
            }
            if ((sayT -= dt) <= 0f) Say(state == State.Patrol ? "vlog" : "");
            Move(dt, see);
            if (!player.hidden && near < 0.95f && Mathf.Abs(transform.position.y - player.transform.position.y) < 0.9f && (Hunting || seen > 0.3f) && world.Sees(transform.position + Vector3.up * 1.2f, player.transform.position + Vector3.up * 0.8f))
            {
                state = State.Grab;
                speed = 0f;
                if (onCaught != null) onCaught();
            }
        }

        bool Arrived() { return at >= way.Count; }

        void Move(float dt, bool see)
        {
            float want = Arrived() ? 0f : (Hunting ? run : state == State.Investigate || state == State.Fix ? walk * 1.35f : walk) * (1f + 0.28f * viewers);
            speed = Mathf.MoveTowards(speed, want, dt * 5f);
            Vector3 p = transform.position;
            if (!Arrived())
            {
                Vector3 to = way[at] - p;
                to.y = 0f;
                if (to.magnitude < 0.14f) { at++; stuck = 0f; }
                else
                {
                    transform.rotation = Quaternion.RotateTowards(transform.rotation, Quaternion.LookRotation(to), dt * (Hunting ? 420f : 240f));
                    p += to.normalized * Mathf.Min(speed * dt, to.magnitude);
                    p.y = Mathf.MoveTowards(p.y, world.FloorY(p, p.y), dt * 6f);
                    transform.position = p;
                    if ((stuck += dt) > 9f) { stuck = 0f; Go(goal); }
                }
                foreach (World.Door d in world.doors)
                {
                    if (d.locked || Mathf.Abs(d.at.y - 1.05f - p.y) > 1f) continue;
                    float dd = new Vector2(d.at.x - p.x, d.at.z - p.z).magnitude;
                    if (dd < 1.0f && d.want < 0.5f) world.Use(d, true, -3f);
                    else if (dd > 1.7f && dd < 2.1f && d.want > 0.5f && !Hunting && Vector3.Dot(d.at - p, transform.forward) < 0f) world.Use(d, false, -5f);
                }
            }
            if (see || Hunting && lostFor < 1f)
            {
                Vector3 l = transform.InverseTransformDirection(player.Head - head.position);
                lookYaw = Mathf.Lerp(lookYaw, Mathf.Atan2(l.x, l.z) * Mathf.Rad2Deg, dt * 8f);
            }
            else if (!Arrived()) lookYaw = Mathf.Lerp(lookYaw, 14f * Mathf.Sin(Time.time * 0.9f), dt * 3f);
        }
    }
}
