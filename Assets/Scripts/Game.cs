using System;
using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;
using Random = UnityEngine.Random;

namespace EvilVlogger
{
    /// <summary>EVIL VLOGGER. Menu, four takes, three locks on the front door, the cameras that give you away, and the
    /// finale in the dark after you end his stream. See DESIGN.md.</summary>
    public class Game : MonoBehaviour
    {
        public enum S { Menu, Play, Panel, Pause, Cut }
        class Target { public Func<bool> on; public Func<string> verb, label; public Func<Vector3> at; public float reach = 1.9f, hold; public Action go; }

        public S state = S.Menu;
        public World world; public Player player; public Vikku vikku; public Hud hud; public GameAudio sound;
        public int take = 1, mode = 1;
        public bool finale, grilleOpen, chainCut, caseOpen;
        public string caseCode, password;

        static readonly string[] ModeName = { "Rehearsal", "On air", "Viral" }, ModeNote = { "He is slow and half deaf.", "The way he likes it.", "Everyone is watching." };
        static readonly string[] Words = { "monsoon", "biscuit", "lantern", "harmonium", "kite", "mustard", "ferry", "jackfruit" };
        static readonly string[] Pics = { "a", "b", "c" }, PicName = { "the lake", "the rooftop", "the birthday" };
        static readonly string[] Fans = { "riya_04", "teapot99", "bapi.exe", "nightbus", "moumita", "zero_sugar", "Gopal K", "lowbattery" };
        readonly HashSet<string> have = new HashSet<string>();
        readonly Dictionary<string, string> word = new Dictionary<string, string>();
        readonly List<Target> targets = new List<Target>();
        readonly List<string> typed = new List<string>();
        string[] order, choices;
        Canvas canvas; RectTransform panel; Image fade; Text big, small; Camera menuCam; Transform ears;
        Target aim; float held, heat, told, idleChat, chase = -60f;
        bool seen, fired;
        float sens, vol; int gfx;

        // ================================================================================================ start
        void Awake()
        {
            Application.targetFrameRate = 60;
            Screen.sleepTimeout = SleepTimeout.NeverSleep;
            Time.timeScale = 1f;
            Shader.SetGlobalFloat("_EVExposure", 2.2f);
            sens = PlayerPrefs.GetFloat("sens", 1f); vol = PlayerPrefs.GetFloat("vol", 1f); gfx = PlayerPrefs.GetInt("gfx", 1);
            AudioListener.volume = vol;
            Graphics();
            Ui.Load();
            ears = new GameObject("Ears").transform;
            ears.gameObject.AddComponent<AudioListener>();
            sound = new GameObject("Sound").AddComponent<GameAudio>();
            world = new GameObject("World").AddComponent<World>();
            world.sound = sound;
            world.Build();
            vikku = Vikku.Create(world, null);
            vikku.sound = sound;
            vikku.asleep = true;
            menuCam = new GameObject("Menu camera").AddComponent<Camera>();
            Setup(menuCam, 46f);
            canvas = Ui.Canvas("Screen");
            hud = Hud.Create(canvas.transform);
            hud.onUse = () => { held = 0f; fired = false; };
            hud.onCrouch = () => { if (state == S.Play && !player.hidden) player.SetCrouch(!player.crouched); };
            hud.onPause = Pause;
            panel = Ui.Node(canvas.transform, "Panel");
            fade = Ui.Block(canvas.transform, Color.clear);
            big = Ui.Say(canvas.transform, "", Ui.title, 92, Ui.White, TextAnchor.MiddleCenter);
            small = Ui.Put(Ui.Say(canvas.transform, "", Ui.text, 28, Ui.Dim, TextAnchor.UpperCenter), 0.5f, 0.5f, 0f, 110f, 820f, 80f);
            Menu();
#if EV_AUTOTEST
            gameObject.AddComponent<AutoTest>();
#endif
        }

        static void Setup(Camera c, float fov)
        {
            c.fieldOfView = fov; c.nearClipPlane = 0.04f; c.farClipPlane = 40f; c.allowHDR = false; c.allowMSAA = true;
            c.clearFlags = CameraClearFlags.SolidColor; c.backgroundColor = new Color(0.008f, 0.01f, 0.018f);
        }

        void Graphics()
        {
            int h = Display.main.systemHeight, w = Display.main.systemWidth;
            float k = gfx == 0 ? 0.6f : gfx == 1 ? 0.8f : 1f;
            if (w > 0 && h > 0) Screen.SetResolution(Mathf.RoundToInt(Mathf.Max(w, h) * k), Mathf.RoundToInt(Mathf.Min(w, h) * k), true);
            QualitySettings.antiAliasing = gfx == 0 ? 0 : gfx == 1 ? 2 : 4;
        }

        // ================================================================================================ menus
        public void Clear() { foreach (Transform t in panel) Destroy(t.gameObject); }

        public void Menu()
        {
            state = S.Menu;
            hud.gameObject.SetActive(false);
            Clear();
            vikku.transform.SetPositionAndRotation(new Vector3(6.02f, 0f, 4.35f), Quaternion.Euler(0f, 4f, 0f));
            menuCam.transform.position = new Vector3(6.32f, 1.38f, 7.7f);
            menuCam.transform.LookAt(new Vector3(6.62f, 1.3f, 4.3f));
            sound.Loop("menu_music", -12f);
            sound.Loop("night", -16f);
            Ui.Put(Ui.Say(panel, "EVIL\nVLOGGER", Ui.title, 116, Ui.White), 0f, 0f, 70f, 70f, 620f, 300f).lineSpacing = 0.84f;
            Ui.Put(Ui.Block(panel, Ui.Red), 0f, 0f, 74f, 52f, 66f, 26f);
            Ui.Put(Ui.Say(panel, "LIVE", Ui.bold, 20, Ui.White, TextAnchor.MiddleCenter), 0f, 0f, 74f, 52f, 66f, 26f);
            Ui.Put(Ui.Press(panel, "Start", 32, Modes, true), 0f, 0f, 74f, 390f, 280f, 62f);
            Ui.Put(Ui.Press(panel, "Settings", 28, () => Settings(Menu)), 0f, 0f, 74f, 462f, 280f, 54f);
            Ui.Put(Ui.Press(panel, "Quit", 28, Application.Quit), 0f, 0f, 74f, 526f, 280f, 54f);
        }

        public void Modes()
        {
            Clear();
            Ui.Put(Ui.Say(panel, "How big is his audience?", Ui.title, 52, Ui.White), 0f, 0f, 70f, 90f, 800f, 80f);
            for (int i = 0; i < 3; i++)
            {
                int m = i;
                Ui.Put(Ui.Press(panel, ModeName[i], 32, () => Begin(m), i == 1), 0f, 0f, 74f, 200f + i * 92f, 280f, 62f);
                Ui.Put(Ui.Say(panel, ModeNote[i], Ui.text, 25, Ui.Dim, TextAnchor.MiddleLeft), 0f, 0f, 376f, 200f + i * 92f, 420f, 62f);
            }
            Ui.Put(Ui.Press(panel, "Back", 26, Menu), 0f, 0f, 74f, 526f, 180f, 54f);
        }

        public void Settings(Action back)
        {
            Clear();
            Ui.Block(panel, new Color(Ui.Black.r, Ui.Black.g, Ui.Black.b, 0.82f));
            Ui.Put(Ui.Say(panel, "Settings", Ui.title, 52, Ui.White), 0f, 0f, 70f, 80f, 600f, 80f);
            Row("Look speed", 0); Ui.Put(Ui.Slide(panel, sens, 0.4f, 2.4f, v => { sens = v; Save(); }), 0f, 0f, 320f, 190f, 380f, 56f);
            Row("Volume", 1); Ui.Put(Ui.Slide(panel, vol, 0f, 1f, v => { vol = v; Save(); }), 0f, 0f, 320f, 266f, 380f, 56f);
            Row("Picture", 2);
            string[] g = { "Smooth", "Balanced", "Sharp" };
            for (int i = 0; i < 3; i++) { int k = i; Ui.Put(Ui.Press(panel, g[i], 25, () => { gfx = k; Graphics(); Save(); Settings(back); }, gfx == i, TextAnchor.MiddleCenter), 0f, 0f, 320f + i * 146f, 342f, 136f, 54f); }
            Ui.Put(Ui.Press(panel, "Done", 28, back, true), 0f, 0f, 74f, 526f, 200f, 56f);
        }

        void Row(string s, int i) { Ui.Put(Ui.Say(panel, s, Ui.text, 28, Ui.White, TextAnchor.MiddleLeft), 0f, 0f, 74f, 190f + i * 76f, 240f, 56f); }

        void Save()
        {
            PlayerPrefs.SetFloat("sens", sens); PlayerPrefs.SetFloat("vol", vol); PlayerPrefs.SetInt("gfx", gfx);
            AudioListener.volume = vol;
            if (player != null) player.sensitivity = sens;
        }

        public void Pause()
        {
            if (state != S.Play && state != S.Pause) return;
            state = S.Pause;
            Time.timeScale = 0f;
            hud.Release();
            hud.gameObject.SetActive(false);
            Clear();
            Ui.Block(panel, new Color(Ui.Black.r, Ui.Black.g, Ui.Black.b, 0.82f));
            Ui.Put(Ui.Say(panel, "Paused", Ui.title, 64, Ui.White), 0f, 0f, 70f, 80f, 600f, 90f);
            Ui.Put(Ui.Say(panel, "Take " + take + " of 4", Ui.text, 27, Ui.Dim), 0f, 0f, 74f, 176f, 400f, 40f);
            Ui.Put(Ui.Press(panel, "Keep going", 30, Resume, true), 0f, 0f, 74f, 250f, 280f, 60f);
            Ui.Put(Ui.Press(panel, "Settings", 28, () => Settings(Pause)), 0f, 0f, 74f, 322f, 280f, 54f);
            Ui.Put(Ui.Press(panel, "Leave the game", 28, Again), 0f, 0f, 74f, 388f, 280f, 54f);
        }

        void Resume() { Clear(); Time.timeScale = 1f; hud.gameObject.SetActive(true); state = S.Play; }
        void Again() { Time.timeScale = 1f; SceneManager.LoadScene(0); }

        // ================================================================================================ a new game
        public void Begin(int m) { mode = m; StartCoroutine(Opening()); }

        IEnumerator Opening()
        {
            state = S.Cut;
            Clear();
            sound.Stop("menu_music");
            fade.color = Color.black;
            foreach (string s in new[] { "You answered an ad: background actor, one day, cash.", "The door locked behind you.", "He has not stopped filming since." })
            {
                small.text = s;
                small.color = Ui.White;
                yield return Wait(2.7f);
            }
            small.text = "";
            Prepare();
            yield return Take();
        }

        public bool skip;
        IEnumerator Wait(float t) { while (t > 0f && !skip) { t -= Time.unscaledDeltaTime; if (Input.touchCount > 0 && Input.GetTouch(0).phase == TouchPhase.Began && t < 2f) break; yield return null; } yield return null; }

        public void Prepare()
        {
            player = Player.Create(null);
            Setup(player.cam, 66f);
            player.hud = hud; player.sound = sound; player.sensitivity = sens;
            player.onStep = quiet => { if (!quiet) world.Noise(player.transform.position, 3.4f); };
            menuCam.enabled = false;
            vikku.player = player;
            float[] w = { 1.15f, 1.4f, 1.65f }, r = { 2.6f, 3.05f, 3.35f }, h = { 0.65f, 1f, 1.3f };
            vikku.walk = w[mode]; vikku.run = r[mode]; vikku.hearing = h[mode];
            vikku.onCaught = () => StartCoroutine(Caught());
            vikku.onSay = Talk;
            world.onNoise = vikku.Hear;
            caseCode = Random.Range(112, 989).ToString();
            var pool = new List<string>(Words);
            choices = new string[6];
            for (int i = 0; i < 6; i++) { int k = Random.Range(0, pool.Count); choices[i] = pool[k]; pool.RemoveAt(k); }
            for (int i = 0; i < 3; i++) word[Pics[i]] = choices[i];
            for (int i = 5; i > 0; i--) { int k = Random.Range(0, i + 1); string t = choices[i]; choices[i] = choices[k]; choices[k] = t; }
            var o = new List<string>(Pics);
            order = new string[3];
            for (int i = 0; i < 3; i++) { int k = Random.Range(0, o.Count); order[i] = o[k]; o.RemoveAt(k); }
            password = word[order[0]] + " " + word[order[1]] + " " + word[order[2]];
            foreach (World.ItemData d in world.data.items)
            {
                Transform t = world.moving["item_" + d.id];
                int k = Random.Range(0, d.spots.Length / 3) * 3;
                Vector3 at = World.V(d.spots, k);
                t.SetPositionAndRotation(at, Quaternion.Euler(0f, Random.Range(0, 360), 0f));
                var it = new World.Item { id = d.id, label = d.label, node = t, at = at };
                world.items.Add(it);
                world.Relight(t, 0.1f);
                if (d.id == "grille_key") t.gameObject.SetActive(false);
            }
            Targets();
        }

        IEnumerator Take()
        {
            state = S.Cut;
            foreach (World.Cam c in world.cams) { c.on = true; c.offFor = 0f; c.cap.gameObject.SetActive(false); }
            foreach (World.Door d in world.doors) world.Use(d, false, -80f);
            Leave();
            player.SetCrouch(false, true);
            player.Teleport(World.V(world.data.spawn) + Vector3.up * 0.05f);
            player.yaw = 2f; player.pitch = 0f; player.frozen = false; player.cam.fieldOfView = 66f;
            player.Apply();
            vikku.asleep = false;
            vikku.Reset();
            if (finale) vikku.state = Vikku.State.Hunt;
            heat = 0f;
            fade.color = Color.black;
            big.text = "TAKE " + take;
            sound.Play("switch", -4f);
            yield return Wait(1.5f);
            big.text = "";
            hud.gameObject.SetActive(true);
            hud.Release();
            state = S.Play;
            sound.Loop("game_music", -20f);
            Locks();
            if (take == 1 && !finale) hud.Message("Three locks on the front door. Stay out of the cameras.", 5f);
            for (float t = 1f; t > 0f; t -= Time.deltaTime * 1.4f) { fade.color = new Color(0f, 0f, 0f, t); yield return null; }
            fade.color = Color.clear;
        }

        void Locks()
        {
            if (finale) { hud.Locks(grilleOpen && chainCut ? "The door is open. Go." : "Bolt is off" + (grilleOpen ? "" : "\nGrille still locked") + (chainCut ? "" : "\nChain still on")); return; }
            hud.Locks("Front door\n" + (grilleOpen ? "<color=#B9B2A4>Grille open</color>" : "Grille") + "   " + (chainCut ? "<color=#B9B2A4>Chain cut</color>" : "Chain") + "   Smart bolt");
        }

        // ================================================================================================ things you can do
        void Add(Func<Vector3> at, Func<bool> on, Func<string> verb, Func<string> label, Action go, float reach = 1.9f, float hold = 0f)
        { targets.Add(new Target { at = at, on = on, verb = verb, label = label, go = go, reach = reach, hold = hold }); }

        Vector3 Furn(string kind, string room, float up, float fwd)
        {
            foreach (World.Piece p in world.data.furniture)
                if (p.kind == kind && (room == null || p.room == room)) return World.V(p.pos) + Vector3.up * up + Quaternion.Euler(0f, p.yaw, 0f) * Vector3.back * fwd;
            return Vector3.down * 99f;
        }

        void Targets()
        {
            foreach (World.Door d0 in world.doors)
            {
                World.Door d = d0;
                if (d.d.name == "door_main") continue;
                Add(() => d.at, () => true, () => d.locked ? (have.Contains(d.d.@lock) ? "UNLOCK" : "TRY") : d.want > 0.5f ? "SHUT" : "OPEN", () => d.d.label, () =>
                {
                    if (d.locked && !have.Contains(d.d.@lock)) { sound.Play3D("door_locked", d.at, -4f); hud.Message("Locked. The key must be lying around."); world.Noise(d.at, 4f); return; }
                    if (d.locked) { d.locked = false; sound.Play3D("unlock", d.at, -4f); return; }
                    world.Use(d, d.want < 0.5f);
                    world.Noise(d.at, player.crouched ? 2.5f : 5f);
                });
            }
            foreach (World.Item i0 in world.items)
            {
                World.Item i = i0;
                Add(() => i.at, () => !i.taken && i.node.gameObject.activeSelf, () => "TAKE", () => i.label, () => Got(i), 1.8f);
            }
            foreach (World.Cam c0 in world.cams)
            {
                World.Cam c = c0;
                Add(() => c.eye - c.fwd * 0.18f, () => c.on && !finale, () => "HOLD", () => "Cut this camera", () =>
                {
                    c.on = false; c.offFor = 0f; c.watching = 0f; c.cap.gameObject.SetActive(true);
                    sound.Play3D("switch", c.eye, -12f);
                    hud.Chat(Fans[Random.Range(0, Fans.Length)], "camera's gone??");
                }, 1.5f, 1.4f);
            }
            foreach (World.Hide h0 in world.hides)
            {
                World.Hide h = h0;
                Vector3 look = World.V(h.p.pos) + Vector3.up * (h.p.kind == "bed" ? 0.45f : 1.2f);
                Add(() => look, () => true, () => "HIDE", () => h.p.kind == "bed" ? "Under the bed" : h.p.kind == "green_screen" ? "Behind the green screen" : "Almirah", () => HideIn(h), 2.1f);
            }
            Add(() => Furn("calendar", null, 0.22f, 0.02f), () => true, () => "READ", () => "Calendar", () => Note("Upload streak", caseCode + " days", "Every square crossed out in red. Under it, in pen: never miss one."));
            Add(() => Furn("polaroid_wall", null, 0.4f, 0.02f), () => true, () => "READ", () => "Photo wall", () => Note("Red thread, photo to photo", Name(order[0]) + ", " + Name(order[1]) + ", " + Name(order[2]), "Three photos are missing from their pins."));
            Add(() => Furn("prop_case", null, 0.3f, 0.2f), () => !caseOpen, () => "OPEN", () => "Prop case", CasePanel);
            Add(() => Furn("pc_desk", null, 1.05f, 0f), () => !finale, () => "USE", () => "His streaming PC", PcPanel);
            Add(() => new Vector3(6.2f, 1.2f, 0.2f), () => true, DoorVerb, () => "Front door", DoorUse, 2f);
        }

        static string Name(string p) { return PicName[p[0] - 'a']; }

        void Got(World.Item i)
        {
            i.taken = true;
            i.node.gameObject.SetActive(false);
            have.Add(i.id);
            sound.Play("pickup", -6f);
            if (i.id.StartsWith("polaroid")) { string p = i.id.Substring(9); Note("A photo of " + Name(p), "\u201C" + word[p] + "\u201D", "Written on the back."); }
            else hud.Message(i.id == "bolt_cutter" ? "Bolt cutter. That chain will not last." : i.id == "store_key" ? "A key with a red tag: STORE." : "The grille key.");
        }

        string DoorVerb() { return finale && grilleOpen && chainCut ? "ESCAPE" : !grilleOpen && have.Contains("grille_key") ? "UNLOCK" : grilleOpen && !chainCut && have.Contains("bolt_cutter") ? "CUT" : "TRY"; }

        void DoorUse()
        {
            string v = DoorVerb();
            Vector3 at = new Vector3(6.2f, 1.1f, 0.2f);
            if (v == "ESCAPE") { StartCoroutine(Out()); return; }
            if (v == "UNLOCK")
            {
                grilleOpen = true;
                sound.Play3D("unlock", at, -2f);
                StartCoroutine(Fold());
                world.Noise(at, 8f);
            }
            else if (v == "CUT")
            {
                chainCut = true;
                world.moving["door_chain"].gameObject.SetActive(false);
                sound.Play3D("padlock", at, 0f);
                world.Noise(at, 9f);
                hud.Message(finale ? "The chain drops. Go." : "The chain drops. The smart bolt only opens when his stream ends.", 4f);
            }
            else
            {
                sound.Play3D("door_locked", at, -3f);
                world.Noise(at, 4f);
                hud.Message(!grilleOpen ? "A folding grille, locked. His keys will be with his props." : !chainCut ? "A chain, thick as a thumb. It has to be cut." : "The smart bolt runs off his stream. End it from his PC.", 4f);
            }
            Locks();
        }

        IEnumerator Fold()
        {
            Transform g = world.moving["folding_grille"];
            sound.Play3D("drawer", g.position, 0f, 0.7f);
            for (float t = 0f; t < 1f; t += Time.deltaTime * 1.1f) { g.localScale = new Vector3(Mathf.Lerp(1f, 0.16f, Mathf.SmoothStep(0f, 1f, t)), 1f, 1f); yield return null; }
        }

        World.Hide inside;
        void HideIn(World.Hide h)
        {
            if (vikku.Hunting && Vector3.Distance(vikku.transform.position, player.transform.position) < 4f && world.Sees(vikku.head.position, player.Head)) { hud.Message("He is looking right at you."); return; }
            inside = h;
            player.hidden = true;
            player.hideEye = h.p.kind == "bed" ? 0.11f : 0f;
            player.Teleport(h.inside);
            player.SetCrouch(h.p.kind == "bed", true);
            player.Face(h.look);
            hud.Hidden(true);
            sound.Play("door_close", -16f, 1.2f);
        }

        void Leave()
        {
            if (inside == null) return;
            player.hidden = false;
            player.hideEye = 0f;
            player.Teleport(inside.front + Vector3.up * 0.05f);
            player.SetCrouch(false, true);
            hud.Hidden(false);
            inside = null;
        }

        // ================================================================================================ things you read and work
        RectTransform Card(float w, float h)
        {
            state = S.Panel;
            hud.Release();
            hud.gameObject.SetActive(false);
            Clear();
            Image back = Ui.Block(panel, new Color(0f, 0f, 0f, 0.55f));
            back.raycastTarget = true;
            back.gameObject.AddComponent<Button>().onClick.AddListener(Shut);
            Image c = Ui.Put(Ui.Block(panel, Ui.Black), 0.5f, 0.5f, 0f, 0f, w, h);
            c.raycastTarget = true;
            return c.rectTransform;
        }

        public void Shut() { Clear(); if (state != S.Panel) return; hud.gameObject.SetActive(true); state = S.Play; }

        public void Note(string head, string main, string foot)
        {
            Image c = Card(620f, 280f).GetComponent<Image>();
            c.color = Ui.White;
            Ui.Put(Ui.Say(c.transform, head, Ui.text, 25, new Color(0.35f, 0.32f, 0.28f)), 0f, 0f, 36f, 28f, 560f, 40f);
            Ui.Put(Ui.Say(c.transform, main, Ui.title, main.Length > 18 ? 38 : 66, Ui.Black), 0f, 0f, 36f, 84f, 560f, 100f);
            Ui.Put(Ui.Say(c.transform, foot, Ui.text, 25, new Color(0.35f, 0.32f, 0.28f)), 0f, 0f, 36f, 204f, 560f, 60f);
        }

        public void CasePanel()
        {
            RectTransform c = Card(460f, 330f);
            Ui.Put(Ui.Say(c, "Three wheels", Ui.text, 27, Ui.Dim), 0f, 0f, 34f, 24f, 300f, 40f);
            var n = new int[3];
            for (int i = 0; i < 3; i++)
            {
                int k = i;
                Button b = null;
                b = Ui.Put(Ui.Press(c, "0", 72, () => { n[k] = (n[k] + 1) % 10; b.GetComponentInChildren<Text>().text = n[k].ToString(); sound.Play("ui_click", -10f); }, false, TextAnchor.MiddleCenter), 0f, 0f, 34f + i * 134f, 76f, 124f, 140f);
                b.GetComponent<Image>().color = new Color(0.17f, 0.155f, 0.145f);
            }
            Ui.Put(Ui.Press(c, "Open", 28, () =>
            {
                if ("" + n[0] + n[1] + n[2] != caseCode) { sound.Play("door_locked", -8f); world.Noise(player.transform.position, 4f); return; }
                caseOpen = true;
                sound.Play("safe_open", -6f);
                foreach (World.Item i in world.items) if (i.id == "grille_key") Got(i);
                Shut();
                hud.Message("The grille key.");
            }, true, TextAnchor.MiddleCenter), 0f, 0f, 34f, 238f, 392f, 58f);
        }

        public void PcPanel()
        {
            RectTransform c = Card(760f, 420f);
            Ui.Put(Ui.Say(c, "End stream", Ui.title, 44, Ui.White), 0f, 0f, 36f, 26f, 500f, 60f);
            Ui.Put(Ui.Say(c, "Recovery phrase, three words, in order", Ui.text, 25, Ui.Dim), 0f, 0f, 38f, 92f, 600f, 40f);
            Text line = Ui.Put(Ui.Say(c, "", Ui.bold, 34, Ui.Mustard, TextAnchor.MiddleLeft), 0f, 0f, 38f, 130f, 680f, 50f);
            Action show = () => { string s = string.Join("   ", typed); for (int i = typed.Count; i < 3; i++) s += (s == "" ? "" : "   ") + "_____"; line.text = s; };
            typed.Clear();
            show();
            for (int i = 0; i < 6; i++)
            {
                string w = choices[i];
                Button b = Ui.Put(Ui.Press(c, w, 27, () => { if (typed.Count < 3) typed.Add(w); sound.Play("keypad_beep", -12f); show(); }, false, TextAnchor.MiddleCenter), 0f, 0f, 36f + i % 3 * 232f, 196f + i / 3 * 64f, 222f, 54f);
                b.GetComponent<Image>().color = new Color(0.17f, 0.155f, 0.145f);
            }
            Ui.Put(Ui.Press(c, "Clear", 27, () => { typed.Clear(); show(); }, false, TextAnchor.MiddleCenter), 0f, 0f, 36f, 340f, 222f, 54f);
            Ui.Put(Ui.Press(c, "End stream", 27, () =>
            {
                if (string.Join(" ", typed) != password) { sound.Play("keypad_bad", -2f); world.Noise(player.transform.position, 9f); typed.Clear(); show(); return; }
                Shut();
                StartCoroutine(EndStream());
            }, true, TextAnchor.MiddleCenter), 0f, 0f, 268f, 340f, 454f, 54f);
        }

        // ================================================================================================ the finale, caught, out
        public IEnumerator EndStream()
        {
            finale = true;
            sound.Stop("game_music");
            sound.Play("power_on", 0f, 0.6f);
            hud.Chat("system", "This stream has ended.");
            for (float t = 0f; t < 1f; t += Time.deltaTime * 2.4f) { world.SetFinale(Mathf.Repeat(t * 3f, 1f) < 0.5f ? t : Mathf.Max(0f, t - 0.4f)); yield return null; }
            world.SetFinale(1f);
            sound.Loop("night", -8f);
            Locks();
            yield return new WaitForSeconds(1.2f);
            hud.Subtitle("Guys?  ...Guys?", 3f);
            yield return new WaitForSeconds(3.2f);
            vikku.state = Vikku.State.Hunt;
            hud.Message("He has stopped talking. Get to the front door.", 4f);
        }

        IEnumerator Caught()
        {
            if (state == S.Cut) yield break;
            Shut();
            state = S.Cut;
            player.frozen = true;
            hud.Release();
            hud.gameObject.SetActive(false);
            sound.Stop("chase_music");
            sound.Play("jumpscare", 0f);
            Vector3 d = vikku.transform.position - player.transform.position;
            d.y = 0f;
            d = d.sqrMagnitude > 0.01f ? d.normalized : player.transform.forward;
            Vector3 at = player.transform.position + d * 0.92f;
            vikku.transform.SetPositionAndRotation(new Vector3(at.x, player.transform.position.y, at.z), Quaternion.LookRotation(-d));
            float y0 = player.yaw, p0 = player.pitch;
            for (float t = 0f; t < 1.7f; t += Time.deltaTime)
            {
                Vector3 to = vikku.head.position + Vector3.up * 0.1f - player.Head;
                float k = 1f - Mathf.Pow(1f - Mathf.Clamp01(t * 5f), 3f), shake = Mathf.Max(0f, 0.5f - t) * 5f;
                player.yaw = Mathf.LerpAngle(y0, Mathf.Atan2(to.x, to.z) * Mathf.Rad2Deg, k) + Random.Range(-shake, shake);
                player.pitch = Mathf.Lerp(p0, Mathf.Atan2(to.y, new Vector2(to.x, to.z).magnitude) * Mathf.Rad2Deg, k) + Random.Range(-shake, shake);
                player.cam.fieldOfView = Mathf.Lerp(66f, 40f, k);
                player.Apply();
                yield return null;
            }
            fade.color = Color.white;                                          // he takes the picture
            sound.Play("switch", 0f, 1.5f);
            yield return Wait(0.09f);
            fade.color = Color.black;
            yield return Wait(0.7f);
            take++;
            if (take <= 4) { yield return Take(); yield break; }
            big.text = "THAT'S A WRAP";
            small.text = "He is looking for a new background actor.";
            small.color = Ui.Dim;
            sound.StopAll();
            yield return Wait(5f);
            Again();
        }

        IEnumerator Out()
        {
            state = S.Cut;
            vikku.asleep = true;
            hud.gameObject.SetActive(false);
            World.Door d = world.doors.Find(x => x.d.name == "door_main");
            d.locked = false;
            world.Use(d, true, 0f);
            sound.StopAll();
            sound.Play("door_open", 0f);
            for (float t = 0f; t < 1f; t += Time.deltaTime * 0.7f) { fade.color = new Color(0.05f, 0.06f, 0.09f, t); yield return null; }
            fade.color = new Color(0.05f, 0.06f, 0.09f);
            sound.Loop("night", -4f);
            big.text = "YOU GOT OUT";
            small.color = Ui.White;
            small.text = Peak().ToString("#,0", System.Globalization.CultureInfo.InvariantCulture) + " people watched. Nobody called anyone.";
            yield return Wait(7f);
#if !EV_AUTOTEST
            Again();
#endif
        }

        int peak;
        int Peak() { return Mathf.Max(peak, 912); }

        // ================================================================================================ his voice, his viewers
        static readonly Dictionary<string, string[]> Lines = new Dictionary<string, string[]>
        {
            { "vlog", new[] { "So guys, guess who is still in my house.", "Don't skip this part. Something is about to happen.", "Day four hundred, and we are still trending. Somewhere.", "If you're new here: hi. Lock your doors.", "He thinks the red light means stop.", "I cooked for him and everything, guys." } },
            { "noise", new[] { "Did you hear that? Chat, did you hear that?", "Ooh. Bonus content.", "Shh, shh. Listen, guys." } },
            { "chat", new[] { "Thank you, chat.", "Which room? ...Love you guys.", "There he is. Coming for the collab." } },
            { "camera", new[] { "Why is that one black?", "Technical difficulties, guys. One second." } },
            { "found", new[] { "SMILE!", "And that's the thumbnail!", "Don't run, you're out of focus!" } },
            { "lost", new[] { "Come on. They're leaving the stream.", "Guys, stay. Stay. He's right here." } },
        };

        void Talk(string what)
        {
            string[] l;
            if (!Lines.TryGetValue(what, out l) || state != S.Play) return;
            if (Vector3.Distance(vikku.transform.position, player.transform.position) < 13f) hud.Subtitle(l[Random.Range(0, l.Length)]);
        }

        void Watch(float dt)
        {
            seen = false;
            if (finale) return;
            foreach (World.Cam c in world.cams)
            {
                if (!c.on)
                {
                    if ((c.offFor += dt) > (mode == 2 ? 14f : 24f)) { c.offFor = 4f; vikku.CameraDead(c); }
                    continue;
                }
                if (c.cap.gameObject.activeSelf) c.cap.gameObject.SetActive(false);
                Vector3 to = player.Head - c.eye;
                bool on = !player.hidden && to.magnitude < 6f && Vector3.Angle(c.fwd, to) < 30f && world.Sees(c.eye, player.Head);
                c.watching = Mathf.Clamp(c.watching + (on ? dt : -dt * 1.5f), 0f, 2f);
                if (!on) continue;
                seen = true;
                if (c.watching > 1.2f && told <= 0f)
                {
                    told = 3.2f;
                    vikku.Told(player.transform.position);
                    hud.Chat(Fans[Random.Range(0, Fans.Length)], new[] { "he's in the {0}!!", "{0}. NOW", "lol look at him in the {0}", "behind you bhai, {0}" }[Random.Range(0, 4)].Replace("{0}", (c.room != null ? c.room.label : "house").ToLowerInvariant()));
                }
            }
            told -= dt;
            heat = Mathf.Clamp01(heat + (seen ? 0.1f : player.hidden ? -0.05f : -0.018f) * dt);
            vikku.viewers = heat;
            if ((idleChat -= dt) < 0f)
            {
                idleChat = Random.Range(11f, 22f);
                hud.Chat(Fans[Random.Range(0, Fans.Length)], new[] { "is this real", "first", "who is that guy", "audio is so good today", "why is he hiding", "boring, show his face", "someone check on him?" }[Random.Range(0, 7)]);
            }
        }

        // ================================================================================================ every frame
        void Update()
        {
            float dt = Time.deltaTime;
            if (Input.GetKeyDown(KeyCode.Escape)) { if (state == S.Play) Pause(); else if (state == S.Panel) Shut(); else if (state == S.Pause) Resume(); }
            if (state == S.Menu) menuCam.transform.localPosition = new Vector3(6.32f + Mathf.Sin(Time.time * 0.23f) * 0.05f, 1.38f + Mathf.Sin(Time.time * 0.31f) * 0.02f, 7.7f);
            bool chased = state == S.Play && vikku.Hunting && !finale;
            chase = Mathf.MoveTowards(chase, chased ? -5f : -60f, dt * (chased ? 70f : 16f));
            if (player != null && state != S.Cut) { sound.Loop("chase_music", chase); }
            if (state != S.Play || player == null) return;
            Watch(dt);
            int n = 880 + (int)(heat * heat * 46000f) + (int)(Mathf.PerlinNoise(Time.time * 0.3f, 0f) * 60f);
            peak = Mathf.Max(peak, n);
            hud.Stream(!finale, n, seen, player.crouched);
            float near = Vector3.Distance(player.transform.position, vikku.transform.position);
            sound.Loop("heartbeat", near < 6f ? Mathf.Lerp(-4f, -26f, near / 6f) : -60f);
            Aim(dt);
        }

        void Aim(float dt)
        {
            if (player.hidden)
            {
                hud.Target("LEAVE", "", 0f);
                if (hud.useHeld && !fired) { fired = true; Leave(); }
                return;
            }
            Target best = null;
            float score = 1e9f;
            foreach (Target t in targets)
            {
                if (!t.on()) continue;
                Vector3 v = t.at() - player.Head;
                float d = v.magnitude, a = Vector3.Angle(player.Forward, v);
                if (d > t.reach || a > Mathf.Lerp(48f, 20f, d / t.reach)) continue;
                RaycastHit h;
                if (Physics.Raycast(player.Head, v.normalized, out h, d, 1, QueryTriggerInteraction.Ignore))
                {
                    string n = h.collider.name;                                 // furniture may stand a little in the way, a wall or a shut door never
                    bool solid = n == "Wall" || n == "Slab" || n.StartsWith("door_");
                    if (h.distance < d - (solid ? 0.12f : 0.55f)) continue;
                }
                float s = a + d * 6f;
                if (s < score) { score = s; best = t; }
            }
            if (best != aim) { aim = best; held = 0f; }
            if (aim == null) { hud.Target("", "", 0f); return; }
            if (hud.useHeld && !fired)
            {
                held += dt;
                if (held >= aim.hold) { fired = true; held = 0f; Target go = aim; hud.Target(go.verb(), go.label(), 0f); go.go(); return; }
            }
            else held = 0f;
            hud.Target(aim.verb(), aim.label(), aim.hold > 0f ? held / aim.hold : 0f);
        }

#if EV_AUTOTEST
        /// <summary>Stand near something, look at it and use it, by the same rules as a player. Says what the button read.</summary>
        public string TestUse(string label, bool use = true, Vector3? where = null)
        {
            foreach (Target t in targets)
            {
                if (!t.on() || t.label() != label) continue;
                Vector3 at = t.at();
                if (where != null && Vector3.Distance(at, where.Value) > 0.02f) continue;
                for (int k = 0; k < 64; k++)
                {
                    float a = k % 16 * 22.5f * Mathf.Deg2Rad, r = 0.75f + k / 16 * 0.28f, y = at.y > world.data.storey - 0.05f ? world.data.storey : 0f;
                    Vector3 p = new Vector3(at.x + Mathf.Sin(a) * r, y + 0.03f, at.z + Mathf.Cos(a) * r);
                    World.Room rm = world.RoomAt(p);
                    if (rm == null || world.doors.Exists(x => x.locked && x.d.room == rm.name && x.d.name != "door_main") || Physics.CheckCapsule(p + Vector3.up * 0.35f, p + Vector3.up * 1.4f, 0.27f, 1, QueryTriggerInteraction.Ignore)) continue;
                    player.Teleport(p);
                    Vector3 to = at - (p + Vector3.up * player.eye);
                    player.yaw = Mathf.Atan2(to.x, to.z) * Mathf.Rad2Deg;
                    player.pitch = Mathf.Atan2(to.y, new Vector2(to.x, to.z).magnitude) * Mathf.Rad2Deg;
                    player.Apply();
                    Physics.SyncTransforms();
                    Aim(0f);
                    if (aim != t) continue;
                    string v = t.verb();
                    if (use) t.go();
                    return v;
                }
                return "";
            }
            return null;
        }
        public bool TestAims(string label) { return aim != null && aim.label() == label; }
        public string[] TestOrder { get { return password.Split(' '); } }
        public void TestType(string[] w) { typed.Clear(); typed.AddRange(w); }
#endif

        void LateUpdate()
        {
            Transform c = player != null && player.cam.enabled ? player.cam.transform : menuCam.transform;
            ears.SetPositionAndRotation(c.position, c.rotation);
        }
    }
}
