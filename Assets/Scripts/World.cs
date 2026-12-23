using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using UnityEngine;
using UnityEngine.Rendering;

namespace EvilVlogger
{
    /// <summary>The filming house: baked meshes, collisions, doors, items, Vikku's cameras and his walk grid.
    /// Everything comes from tools/house (house.bytes, probes.bytes, level.json, nav.json).</summary>
    public class World : MonoBehaviour
    {
        [Serializable] public class Room { public string name, label; public int floor; public float x0, z0, x1, z1; }
        [Serializable] public class Opening { public float a, b, z0, z1; public string kind; }
        [Serializable] public class Wall { public int floor; public bool alongX; public float line, a, b, t; public Opening[] openings; }
        [Serializable] public class DoorData { public string name, room, @lock, label; public int floor, into; public bool alongX; public float line, a, b, h; }
        [Serializable] public class Piece { public string kind, room; public float[] pos, size; public float yaw; public bool solid; }
        [Serializable] public class Spots { public float[] at; }
        [Serializable] public class Stair { public float x0, x1, z0, z1, h; }
        [Serializable] public class ItemData { public string id, label; public float[] spots; }
        [Serializable] public class LevelData
        {
            public Room[] rooms; public Wall[] walls; public DoorData[] doors; public Piece[] furniture; public ItemData[] items;
            public float[] patrol, spawn, vikku; public Stair stair; public float width, depth, storey; public string[] hides;
        }
        [Serializable] class Nav { public float cell; public int nx, ny; public string[] floors; public int[] low, high; }

        public class Door { public DoorData d; public Transform node; public BoxCollider box; public float open, want, side; public bool locked; public Vector3 at; }
        public class Item { public string id, label; public Transform node; public Vector3 at; public bool taken; public Renderer[] rends; }
        public class Cam { public Piece p; public Vector3 eye, fwd; public Room room; public bool on = true; public float offFor, watching; public Transform cap; }
        public class Hide { public Piece p; public Vector3 inside, front, look; }

        public LevelData data;
        public readonly List<Door> doors = new List<Door>();
        public readonly List<Item> items = new List<Item>();
        public readonly List<Cam> cams = new List<Cam>();
        public readonly List<Hide> hides = new List<Hide>();
        public readonly Dictionary<string, Transform> moving = new Dictionary<string, Transform>();
        public GameAudio sound;
        public Action<Vector3, float> onNoise;

        Nav nav;
        bool[][] free;
        Vector3[][] light, dir;
        int px, pz; float pstep;
        readonly Dictionary<string, Material> baked = new Dictionary<string, Material>(), move = new Dictionary<string, Material>();
        MaterialPropertyBlock block;
        static readonly int Amb = Shader.PropertyToID("_Amb"), Dir = Shader.PropertyToID("_Dir"), Finale = Shader.PropertyToID("_EVFinale");
        public float finale;

        public static byte[] Bytes(string n) { return Resources.Load<TextAsset>("Game/" + n).bytes; }
        public static Vector3 V(float[] a, int i = 0) { return new Vector3(a[i], a[i + 1], a[i + 2]); }

        // ------------------------------------------------------------------------------------------ building it
        public void Build()
        {
            block = new MaterialPropertyBlock();
            data = JsonUtility.FromJson<LevelData>(Encoding.UTF8.GetString(Bytes("level")));
            nav = JsonUtility.FromJson<Nav>(Encoding.UTF8.GetString(Bytes("nav")));
            free = new bool[2][];
            for (int f = 0; f < 2; f++)
            {
                free[f] = new bool[nav.nx * nav.ny];
                for (int i = 0; i < free[f].Length; i++) free[f][i] = nav.floors[f][i] == '1';
            }
            Probes();
            using (var r = new BinaryReader(new MemoryStream(Bytes("house"))))
            {
                if (r.ReadInt32() != 0x4C565645) throw new Exception("house.bytes has the wrong format");
                int n = r.ReadInt32();
                for (int i = 0; i < n; i++) ReadObject(r, true);
            }
            using (var r = new BinaryReader(new MemoryStream(Bytes("moving"))))
            {
                int n = r.ReadInt32();
                for (int i = 0; i < n; i++)
                {
                    Transform t = ReadObject(r, false);
                    t.position = new Vector3(r.ReadSingle(), r.ReadSingle(), r.ReadSingle());
                    moving[t.name] = t;
                    Relight(t);
                }
            }
            Collisions();
            Doors();
            foreach (Piece p in data.furniture) Furniture(p);
            SetFinale(0f);
        }

        public Material Surface(string kind, bool isBaked)
        {
            var cache = isBaked ? baked : move;
            Material m;
            if (cache.TryGetValue(kind, out m)) return m;
            m = new Material(Shader.Find(isBaked ? "EvilVlogger/Baked" : "EvilVlogger/Moving")) { name = kind };
            var tex = Resources.Load<Texture2D>("Photos/" + kind);
            if (tex != null) { m.mainTexture = tex; m.SetFloat("_Detail", 1f); m.mainTextureScale = Vector2.one * (kind == "cloth" ? 2.2f : kind == "leather" || kind == "card" ? 1.6f : kind == "wood" ? 0.9f : kind == "metal" ? 0.8f : kind == "tiles" ? 1f : 0.5f); }
            m.SetFloat("_Glow", kind == "glow" ? 1f : 0f);
            if (kind == "sky") m.SetFloat("_Glow", 0.0001f);
            return cache[kind] = m;
        }

        Transform ReadObject(BinaryReader r, bool isBaked)
        {
            string name = Encoding.UTF8.GetString(r.ReadBytes(r.ReadInt32()));
            r.ReadSingle(); r.ReadSingle(); r.ReadSingle();
            int n = r.ReadInt32();
            var mesh = new Mesh { name = name, indexFormat = IndexFormat.UInt32 };
            mesh.SetVertices(V3(r, n));
            mesh.SetNormals(V3(r, n));
            var uv = new List<Vector2>(n);
            for (int i = 0; i < n; i++) uv.Add(new Vector2(r.ReadSingle(), r.ReadSingle()));
            mesh.SetUVs(0, uv);
            mesh.SetColors(Colours(r, n));
            List<Color32> off = Colours(r, n);
            if (name == "outside") for (int i = 0; i < n; i++) off[i] = new Color32((byte)(off[i].r * 0.55f), (byte)(off[i].g * 0.55f), (byte)(off[i].b * 0.55f), 255);   // moonlit walls stay dim
            if (isBaked)
            {
                var o4 = new List<Vector4>(n);
                foreach (Color32 c in off) o4.Add(new Vector4(c.r / 255f, c.g / 255f, c.b / 255f, 1f));
                mesh.SetUVs(1, o4);
            }
            int subs = r.ReadInt32();
            mesh.subMeshCount = subs;
            var mats = new Material[subs];
            for (int s = 0; s < subs; s++)
            {
                mats[s] = Surface(Encoding.UTF8.GetString(r.ReadBytes(r.ReadInt32())), isBaked);
                var idx = new int[r.ReadInt32()];
                Buffer.BlockCopy(r.ReadBytes(idx.Length * 4), 0, idx, 0, idx.Length * 4);
                mesh.SetTriangles(idx, s, false);
            }
            mesh.RecalculateBounds();
            mesh.UploadMeshData(true);
            var go = new GameObject(name);
            go.transform.SetParent(transform, false);
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterials = mats;
            mr.shadowCastingMode = ShadowCastingMode.Off;
            mr.receiveShadows = false;
            mr.lightProbeUsage = LightProbeUsage.Off;
            mr.reflectionProbeUsage = ReflectionProbeUsage.Off;
            return go.transform;
        }

        public static List<Vector3> V3(BinaryReader r, int n)
        {
            var a = new List<Vector3>(n);
            for (int i = 0; i < n; i++) a.Add(new Vector3(r.ReadSingle(), r.ReadSingle(), r.ReadSingle()));
            return a;
        }

        public static List<Color32> Colours(BinaryReader r, int n)
        {
            var a = new List<Color32>(n);
            for (int i = 0; i < n; i++) a.Add(new Color32(r.ReadByte(), r.ReadByte(), r.ReadByte(), 255));
            return a;
        }

        void Box(string n, Vector3 c, Vector3 s, float yaw = 0f, float pitch = 0f)
        {
            var go = new GameObject(n);
            go.transform.SetParent(transform, false);
            go.transform.SetPositionAndRotation(c, Quaternion.Euler(pitch, yaw, 0f));
            go.AddComponent<BoxCollider>().size = s;
        }

        void WallBox(Wall w, float a, float b, float y0, float y1)
        {
            if (b - a < 0.005f || y1 - y0 < 0.005f) return;
            float m = (a + b) / 2f, y = (y0 + y1) / 2f;
            Box("Wall", w.alongX ? new Vector3(m, y, w.line) : new Vector3(w.line, y, m), w.alongX ? new Vector3(b - a, y1 - y0, w.t) : new Vector3(w.t, y1 - y0, b - a));
        }

        void Collisions()
        {
            float h = data.storey;
            foreach (Wall w in data.walls)
            {
                float y = w.floor * h, at = w.a;
                var ops = new List<Opening>(w.openings);
                ops.Sort((p, q) => p.a.CompareTo(q.a));
                foreach (Opening o in ops)
                {
                    WallBox(w, at, o.a, y, y + h);
                    if (o.kind == "window") WallBox(w, o.a, o.b, y, y + h);
                    else WallBox(w, o.a, o.b, y + o.z1, y + h);
                    at = o.b;
                }
                WallBox(w, at, w.b, y, y + h);
            }
            Stair s = data.stair;
            Vector3 c = new Vector3(data.width / 2f, 0f, data.depth / 2f);
            Box("Ground", c + Vector3.down * 0.25f, new Vector3(data.width + 1f, 0.5f, data.depth + 1f));
            Action<float, float, float, float> slab = (x0, z0, x1, z1) => Box("Slab", new Vector3((x0 + x1) / 2f, h - 0.1f, (z0 + z1) / 2f), new Vector3(x1 - x0, 0.2f, z1 - z0));
            slab(0f, 0f, s.x0, data.depth);
            slab(s.x1, 0f, data.width, data.depth);
            slab(s.x0, 0f, s.x1, s.z0);
            slab(s.x0, s.z1, s.x1, data.depth);
            float run = s.z1 - s.z0, len = Mathf.Sqrt(run * run + h * h), ang = Mathf.Atan2(h, run) * Mathf.Rad2Deg;
            var ramp = new Vector3((s.x0 + s.x1) / 2f, h / 2f, (s.z0 + s.z1) / 2f);
            Box("Ramp", ramp + Quaternion.Euler(-ang, 0f, 0f) * new Vector3(0f, -0.1f, 0f), new Vector3(s.x1 - s.x0, 0.2f, len), 0f, -ang);
            Box("Stair rail", new Vector3(s.x1, h * 0.65f, ramp.z), new Vector3(0.06f, h * 1.3f, run));
            Box("Void rail", new Vector3(ramp.x, h + 0.5f, s.z0 - 0.03f), new Vector3(s.x1 - s.x0, 1f, 0.06f));
            Box("Under the stair", new Vector3(ramp.x, 1.3f, s.z1 - 0.04f), new Vector3(s.x1 - s.x0, 2.6f, 0.06f));
        }

        void Doors()
        {
            foreach (DoorData d in data.doors)
            {
                Transform t = moving[d.name];
                var box = t.gameObject.AddComponent<BoxCollider>();
                box.center = d.alongX ? new Vector3((d.b - d.a) / 2f, d.h / 2f, 0f) : new Vector3(0f, d.h / 2f, (d.b - d.a) / 2f);
                box.size = d.alongX ? new Vector3(d.b - d.a, d.h, 0.08f) : new Vector3(0.08f, d.h, d.b - d.a);
                float m = (d.a + d.b) / 2f, y = d.floor * data.storey + 1.05f;
                float side = d.alongX ? -d.into : d.into;                      // which way it has to turn to swing into its room
                doors.Add(new Door { d = d, node = t, box = box, side = side, locked = d.@lock != "", at = d.alongX ? new Vector3(m, y, d.line) : new Vector3(d.line, y, m) });
            }
        }

        Material black;
        Material Black { get { return black != null ? black : black = new Material(Shader.Find("Unlit/Color")) { color = new Color(0.02f, 0.02f, 0.02f) }; } }

        void Furniture(Piece p)
        {
            Vector3 at = V(p.pos);
            Quaternion q = Quaternion.Euler(0f, p.yaw, 0f);
            Vector3 fwd = q * Vector3.back;                                    // a piece's front
            if (p.solid && p.kind != "green_screen") Box(p.kind, at + Vector3.up * p.size[1] / 2f, V(p.size), p.yaw);
            else if (p.solid) Box(p.kind, at + Vector3.up * p.size[1] / 2f, new Vector3(p.size[0], p.size[1], 0.05f), p.yaw);
            if (p.kind == "tripod_cam")
            {
                var cap = GameObject.CreatePrimitive(PrimitiveType.Cube).transform;       // covers the red tally light while it is off
                Destroy(cap.GetComponent<Collider>());
                cap.SetParent(transform, false);
                cap.SetPositionAndRotation(at + q * new Vector3(-0.056f, 1.358f, -0.048f), q);
                cap.localScale = new Vector3(0.016f, 0.016f, 0.008f);
                cap.GetComponent<Renderer>().sharedMaterial = Black;
                cap.gameObject.SetActive(false);
                cams.Add(new Cam { p = p, eye = at + Vector3.up * 1.32f + fwd * 0.18f, fwd = fwd, room = RoomAt(at), cap = cap });
            }
            if (Array.IndexOf(data.hides, p.kind) >= 0)
            {
                Vector3 inside = at, front = at + fwd * (p.size[2] / 2f + 0.45f);
                if (p.kind == "bed") front = at + q * Vector3.left * (p.size[0] / 2f + 0.4f);      // its open side, the other one is the wall
                if (p.kind == "green_screen") { inside = at - fwd * 0.42f; front = at + q * Vector3.left * (p.size[0] / 2f + 0.42f); }
                Vector3 look = front;
                if (p.kind == "bed") inside = at + q * Vector3.left * (p.size[0] / 2f - 0.02f);
                if (p.kind == "green_screen") { inside += q * Vector3.left * 1.05f; look = at + q * Vector3.left * 2.6f + fwd * 1.6f; }   // at its edge, peeking past
                hides.Add(new Hide { p = p, inside = inside, front = front, look = look });
            }
        }

        // ------------------------------------------------------------------------------------------ light
        void Probes()
        {
            using (var r = new BinaryReader(new MemoryStream(Bytes("probes"))))
            {
                px = r.ReadInt32(); pz = r.ReadInt32();
                int layers = r.ReadInt32();
                pstep = r.ReadSingle();
                int n = px * pz * layers;
                light = new Vector3[2][]; dir = new Vector3[2][];
                for (int s = 0; s < 2; s++) { light[s] = V3(r, n).ToArray(); dir[s] = V3(r, n).ToArray(); }
            }
        }

        public void LightAt(Vector3 p, out Vector3 c, out Vector3 d)
        {
            float gx = Mathf.Clamp(p.x / pstep - 0.5f, 0f, px - 1.001f), gz = Mathf.Clamp(p.z / pstep - 0.5f, 0f, pz - 1.001f);
            int x = (int)gx, z = (int)gz, f = p.y > data.storey - 0.4f ? 1 : 0, l = f * 2 + (p.y - f * data.storey > 0.9f ? 1 : 0);
            float fx = gx - x, fz = gz - z;
            c = Vector3.zero; d = Vector3.zero;
            for (int k = 0; k < 4; k++)
            {
                int i = (l * pz + z + (k >> 1)) * px + x + (k & 1);
                float w = ((k & 1) == 1 ? fx : 1f - fx) * ((k >> 1) == 1 ? fz : 1f - fz);
                c += Vector3.Lerp(light[0][i], light[1][i] * 1.9f, finale) * w;
                d += Vector3.Lerp(dir[0][i], dir[1][i], finale) * w;
            }
        }

        public void Relight(Component t, float lift = 0.6f, float boost = 0f)
        {
            Vector3 c, d;
            LightAt(t.transform.position + Vector3.up * lift, out c, out d);
            if (boost > 0f) { c = Vector3.Lerp(c, new Vector3(0.46f, 0.47f, 0.48f), boost); d = Vector3.Lerp(d, t.transform.forward + Vector3.up * 0.3f, boost); }
            foreach (Renderer r in t.GetComponentsInChildren<Renderer>(true))
            {
                r.GetPropertyBlock(block);
                block.SetVector(Amb, c);
                block.SetVector(Dir, d.sqrMagnitude > 1e-4f ? d.normalized : Vector3.up);
                r.SetPropertyBlock(block);
            }
        }

        public void SetFinale(float t)
        {
            finale = t;
            Shader.SetGlobalFloat(Finale, t);
            foreach (Transform m in moving.Values) if (m != null) Relight(m);
            foreach (Item i in items) if (!i.taken) Relight(i.node, 0.1f);
        }

        // ------------------------------------------------------------------------------------------ rooms, doors, noise
        public Room RoomAt(Vector3 p)
        {
            int f = p.y > data.storey - 0.4f ? 1 : 0;
            foreach (Room r in data.rooms) if (r.floor == f && p.x >= r.x0 && p.x <= r.x1 && p.z >= r.z0 && p.z <= r.z1) return r;
            return null;
        }

        public void Noise(Vector3 at, float loud) { if (onNoise != null) onNoise(at, loud); }

        public void Use(Door d, bool open, float volume = -8f)
        {
            float w = open ? 1f : 0f;
            if (Mathf.Approximately(d.want, w)) return;
            d.want = w;
            if (sound != null) sound.Play3D(open ? "door_open" : "door_close", d.at, volume, UnityEngine.Random.Range(0.94f, 1.05f));
        }

        void Update()
        {
            foreach (Door d in doors)
            {
                if (Mathf.Approximately(d.open, d.want)) continue;
                d.open = Mathf.MoveTowards(d.open, d.want, Time.deltaTime * 1.9f);
                d.node.localRotation = Quaternion.Euler(0f, d.side * 98f * Mathf.SmoothStep(0f, 1f, d.open), 0f);
                d.box.isTrigger = d.open > 0.05f;                              // an open or swinging door never traps anyone
            }
        }

        public bool Sees(Vector3 a, Vector3 b)
        {
            RaycastHit h;
            Vector3 v = b - a;
            return !Physics.Raycast(a, v.normalized, out h, v.magnitude - 0.05f, 1, QueryTriggerInteraction.Ignore);
        }

        // ------------------------------------------------------------------------------------------ finding a way (A* on the plan's walk grid)
        int Id(Vector3 p)
        {
            int f = p.y > data.storey * 0.5f ? 1 : 0, bi = -1;
            int ci = Mathf.Clamp((int)(p.x / nav.cell), 0, nav.nx - 1), cj = Mathf.Clamp((int)(p.z / nav.cell), 0, nav.ny - 1);
            float best = 1e9f;
            for (int r = 0; r < 12 && bi < 0; r++)
                for (int j = Mathf.Max(0, cj - r); j <= Mathf.Min(nav.ny - 1, cj + r); j++)
                    for (int i = Mathf.Max(0, ci - r); i <= Mathf.Min(nav.nx - 1, ci + r); i++)
                    {
                        if (!free[f][j * nav.nx + i]) continue;
                        float d = (i - ci) * (i - ci) + (j - cj) * (j - cj);
                        if (d < best) { best = d; bi = j * nav.nx + i; }
                    }
            return bi < 0 ? -1 : f * nav.nx * nav.ny + bi;
        }

        Vector3 Pos(int id)
        {
            int n = nav.nx * nav.ny, f = id / n, k = id % n;
            return new Vector3((k % nav.nx + 0.5f) * nav.cell, f * data.storey, (k / nav.nx + 0.5f) * nav.cell);
        }

        float[] cost; int[] from, stamp; int run;
        readonly List<KeyValuePair<float, int>> heap = new List<KeyValuePair<float, int>>();

        void Push(float k, int v)
        {
            heap.Add(new KeyValuePair<float, int>(k, v));
            for (int i = heap.Count - 1; i > 0;)
            {
                int p = (i - 1) / 2;
                if (heap[p].Key <= heap[i].Key) break;
                var t = heap[p]; heap[p] = heap[i]; heap[i] = t; i = p;
            }
        }

        int Pop()
        {
            int v = heap[0].Value, last = heap.Count - 1;
            heap[0] = heap[last];
            heap.RemoveAt(last);
            for (int i = 0; ;)
            {
                int l = i * 2 + 1, s = i;
                if (l < last && heap[l].Key < heap[s].Key) s = l;
                if (l + 1 < last && heap[l + 1].Key < heap[s].Key) s = l + 1;
                if (s == i) break;
                var t = heap[s]; heap[s] = heap[i]; heap[i] = t; i = s;
            }
            return v;
        }

        public bool Path(Vector3 a, Vector3 b, List<Vector3> way)
        {
            way.Clear();
            int n = nav.nx * nav.ny, s = Id(a), g = Id(b);
            if (s < 0 || g < 0) return false;
            if (cost == null) { cost = new float[n * 2]; from = new int[n * 2]; stamp = new int[n * 2]; }
            run++;
            heap.Clear();
            int lo = nav.low[2] * nav.nx + nav.low[1], hi = n + nav.high[2] * nav.nx + nav.high[1];
            Vector3 goal = Pos(g);
            cost[s] = 0f; from[s] = -1; stamp[s] = run;
            Push(0f, s);
            while (heap.Count > 0)
            {
                int c = Pop();
                if (c == g) break;
                int f = c / n, k = c % n, x = k % nav.nx, z = k / nav.nx;
                for (int q = 0; q < 9; q++)
                {
                    int m; float step;
                    if (q == 8)
                    {
                        if (c == lo) m = hi; else if (c == hi) m = lo; else continue;
                        step = 5.6f;
                    }
                    else
                    {
                        int dx = q < 4 ? (q == 0 ? 1 : q == 1 ? -1 : 0) : (q < 6 ? 1 : -1), dz = q < 4 ? (q == 2 ? 1 : q == 3 ? -1 : 0) : (q % 2 == 0 ? 1 : -1);
                        int i = x + dx, j = z + dz;
                        if (i < 0 || j < 0 || i >= nav.nx || j >= nav.ny || !free[f][j * nav.nx + i]) continue;
                        if (q > 3 && (!free[f][z * nav.nx + i] || !free[f][j * nav.nx + x])) continue;
                        m = f * n + j * nav.nx + i;
                        step = q < 4 ? nav.cell : nav.cell * 1.414f;
                    }
                    float nc = cost[c] + step;
                    if (stamp[m] == run && cost[m] <= nc) continue;
                    stamp[m] = run; cost[m] = nc; from[m] = c;
                    Vector3 h = goal - Pos(m);
                    Push(nc + Mathf.Sqrt(h.x * h.x + h.z * h.z), m);
                }
            }
            if (stamp[g] != run) return false;
            var raw = new List<Vector3>();
            for (int c = g; c >= 0; c = from[c]) raw.Add(Pos(c));
            raw.Reverse();
            for (int i = 0; i < raw.Count;)                                    // straighten it: keep only the corners
            {
                way.Add(raw[i]);
                int j = Mathf.Min(i + 45, raw.Count - 1);
                while (j > i + 1 && !Clear(raw[i], raw[j])) j--;
                i = j > i ? j : i + 1;
            }
            return true;
        }

        bool Clear(Vector3 a, Vector3 b)
        {
            if (Mathf.Abs(a.y - b.y) > 0.1f) return false;
            int f = a.y > 1f ? 1 : 0, n = Mathf.CeilToInt(Vector3.Distance(a, b) / (nav.cell * 0.5f));
            for (int i = 0; i <= n; i++)
            {
                Vector3 p = Vector3.Lerp(a, b, i / (float)Mathf.Max(n, 1));
                if (!free[f][(int)(p.z / nav.cell) * nav.nx + (int)(p.x / nav.cell)]) return false;
            }
            return true;
        }

        /// <summary>Height of the floor on the way between two points (the stair rises in a straight line).</summary>
        public float FloorY(Vector3 p, float now)
        {
            Stair s = data.stair;
            if (p.x > s.x0 - 0.1f && p.x < s.x1 + 0.1f && p.z > s.z0 && p.z < s.z1) return (p.z - s.z0) / (s.z1 - s.z0) * data.storey;
            return now > data.storey * 0.5f ? data.storey : 0f;
        }
    }
}
