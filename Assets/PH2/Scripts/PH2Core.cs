using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace PH2
{
    /// <summary>Difficulty and options, kept between scenes in PlayerPrefs.</summary>
    public static class PH2Settings
    {
        public const string Title = "PSYCHOPATH HUNT 2";
        public static readonly string[] DifficultyNames = { "EASY", "NORMAL", "HARD", "EXTREME" };

        public static int Difficulty
        {
            get { return Mathf.Clamp(PlayerPrefs.GetInt("ph2_difficulty", 1), 0, 3); }
            set { PlayerPrefs.SetInt("ph2_difficulty", Mathf.Clamp(value, 0, 3)); PlayerPrefs.Save(); }
        }

        public static float Sensitivity
        {
            get { return Mathf.Clamp(PlayerPrefs.GetFloat("ph2_sensitivity", 1f), 0.3f, 2.5f); }
            set { PlayerPrefs.SetFloat("ph2_sensitivity", Mathf.Clamp(value, 0.3f, 2.5f)); PlayerPrefs.Save(); }
        }

        public static int Locks { get { return new[] { 3, 4, 5, 6 }[Difficulty]; } }
        public static int Days { get { return new[] { 5, 5, 4, 3 }[Difficulty]; } }
        public static float KillerWalk { get { return new[] { 1.0f, 1.3f, 1.6f, 1.9f }[Difficulty]; } }
        public static float KillerRun { get { return new[] { 2.2f, 2.75f, 3.2f, 3.8f }[Difficulty]; } }
        public static float KillerSleep { get { return new[] { 25f, 18f, 12f, 6f }[Difficulty]; } }
        public static bool FloorsCreak { get { return Difficulty > 0; } }
        public static float PlayerSpeed { get { return 3.3f; } }
    }

    /// <summary>Sprites, sounds and fonts the new code uses (all under Resources/PH2).</summary>
    public static class PH2Assets
    {
        static readonly Dictionary<string, Sprite> sprites = new Dictionary<string, Sprite>();
        static readonly Dictionary<string, AudioClip> clips = new Dictionary<string, AudioClip>();
        static Font titleFont, textFont;

        public static Sprite GetSprite(string name)
        {
            Sprite s;
            if (sprites.TryGetValue(name, out s)) return s;
            Texture2D t = Resources.Load<Texture2D>("PH2/UI/" + name);
            s = t != null ? UnityEngine.Sprite.Create(t, new Rect(0, 0, t.width, t.height), new Vector2(0.5f, 0.5f), 100f) : null;
            sprites[name] = s;
            return s;
        }

        public static Texture2D GetTexture(string path)
        {
            return Resources.Load<Texture2D>("PH2/" + path);
        }

        public static AudioClip Clip(string name)
        {
            AudioClip c;
            if (clips.TryGetValue(name, out c)) return c;
            c = Resources.Load<AudioClip>("PH2/Sounds/" + name);
            clips[name] = c;
            return c;
        }

        public static AudioClip RandomClip(params string[] names)
        {
            return Clip(names[UnityEngine.Random.Range(0, names.Length)]);
        }

        public static Font TitleFont
        {
            get
            {
                if (titleFont == null) titleFont = Resources.Load<Font>("PH2/Fonts/Adler");
                return titleFont != null ? titleFont : TextFont;
            }
        }

        public static Font TextFont
        {
            get
            {
                if (textFont == null) textFont = Resources.Load<Font>("PH2/Fonts/L_10646");
                if (textFont == null) textFont = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
                return textFont;
            }
        }
    }

    /// <summary>One-shot 2D/3D sound helper.</summary>
    public static class PH2Audio
    {
        static AudioSource ui;

        public static void Play2D(string clip, float volume = 1f)
        {
            AudioClip c = PH2Assets.Clip(clip);
            if (c == null) return;
            if (ui == null)
            {
                GameObject go = new GameObject("PH2_UIAudio");
                UnityEngine.Object.DontDestroyOnLoad(go);
                ui = go.AddComponent<AudioSource>();
                ui.spatialBlend = 0f;
            }
            ui.PlayOneShot(c, volume);
        }

        public static void PlayAt(string clip, Vector3 pos, float volume = 1f, float maxDistance = 25f)
        {
            AudioClip c = PH2Assets.Clip(clip);
            if (c == null) return;
            GameObject go = new GameObject("PH2_Sfx_" + clip);
            go.transform.position = pos;
            AudioSource a = go.AddComponent<AudioSource>();
            a.clip = c;
            a.volume = volume;
            a.spatialBlend = 1f;
            a.rolloffMode = AudioRolloffMode.Linear;
            a.minDistance = 1.5f;
            a.maxDistance = maxDistance;
            a.Play();
            UnityEngine.Object.Destroy(go, c.length + 0.2f);
        }
    }

    [Serializable] public class LRoom { public string name; public float x0, x1, z0, z1, ceil; }
    [Serializable] public class LOpening { public string name, kind, axis, door; public float c0, c1, a, b, top; }
    [Serializable] public class LPoint { public float x, y, z; public Vector3 V { get { return new Vector3(x, y, z); } } }

    /// <summary>The new house plan written by the level builder (Resources/PH2/layout.json).</summary>
    [Serializable]
    public class PH2Layout
    {
        public float floorY, wallTop;
        public float[] bounds;
        public LRoom[] rooms;
        public LOpening[] openings;
        public LPoint[] patrol;
        public float[] player, killer;

        static PH2Layout cached;

        public static PH2Layout Load()
        {
            if (cached != null) return cached;
            TextAsset t = Resources.Load<TextAsset>("PH2/layout");
            cached = t != null ? JsonUtility.FromJson<PH2Layout>(t.text) : new PH2Layout();
            return cached;
        }

        public LRoom RoomAt(Vector3 p)
        {
            if (rooms == null) return null;
            foreach (LRoom r in rooms)
                if (p.x >= r.x0 - 0.1f && p.x <= r.x1 + 0.1f && p.z >= r.z0 - 0.1f && p.z <= r.z1 + 0.1f) return r;
            return null;
        }

        public LRoom Room(string name)
        {
            if (rooms == null) return null;
            foreach (LRoom r in rooms) if (r.name == name) return r;
            return null;
        }
    }

    /// <summary>Scene search helpers (the house objects keep their original Spanish names).</summary>
    public static class PH2Find
    {
        public static List<GameObject> Roots()
        {
            List<GameObject> list = new List<GameObject>();
            SceneManager.GetActiveScene().GetRootGameObjects(list);
            return list;
        }

        public static GameObject Root(string name)
        {
            foreach (GameObject g in Roots()) if (g.name == name) return g;
            return null;
        }

        /// <summary>First object with this name anywhere in the scene (roots first).</summary>
        public static GameObject Any(string name)
        {
            GameObject r = Root(name);
            if (r != null) return r;
            foreach (GameObject g in Roots())
            {
                Transform t = Deep(g.transform, name);
                if (t != null) return t.gameObject;
            }
            return null;
        }

        /// <summary>Finds a transform by path segments; "*" skips any number of levels (inserted placement nodes).</summary>
        public static Transform Deep(Transform from, string name, bool includeInactive = true)
        {
            if (from == null) return null;
            foreach (Transform t in from.GetComponentsInChildren<Transform>(includeInactive))
                if (t.name == name) return t;
            return null;
        }

        public static List<Transform> AllNamed(Transform from, Func<string, bool> match, bool includeInactive = false)
        {
            List<Transform> res = new List<Transform>();
            if (from == null) return res;
            foreach (Transform t in from.GetComponentsInChildren<Transform>(includeInactive))
                if (match(t.name)) res.Add(t);
            return res;
        }

        public static Bounds RendererBounds(Transform t, bool includeInactive = false)
        {
            Renderer[] rs = t.GetComponentsInChildren<Renderer>(includeInactive);
            Bounds b = new Bounds(t.position, Vector3.zero);
            bool first = true;
            foreach (Renderer r in rs)
            {
                if (r is ParticleSystemRenderer) continue;
                if (first) { b = r.bounds; first = false; }
                else b.Encapsulate(r.bounds);
            }
            return b;
        }

        public static bool IsUnder(Transform t, Transform root)
        {
            while (t != null)
            {
                if (t == root) return true;
                t = t.parent;
            }
            return false;
        }
    }
}
