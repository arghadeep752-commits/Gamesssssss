using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.AI;
using UnityEngine.SceneManagement;

namespace PH2
{
    /// <summary>Runs EscenaJuego: wires the original house objects to the new gameplay, days, locks, win and lose.</summary>
    public class PH2Game : MonoBehaviour
    {
        public static PH2Game Instance { get; private set; }

        PH2Layout lay;
        PH2Player player;
        PH2Killer killer;
        PH2Hud hud;
        readonly List<PH2Lock> locks = new List<PH2Lock>();
        Vector3 playerSpawn;
        float playerYaw;
        int day = 1;
        bool ended;
        public bool KnowsCode { get; private set; }
        public bool FinalDoorOpen { get; private set; }
        public int LocksLeft { get { int n = 0; foreach (PH2Lock l in locks) if (l.gameObject.activeInHierarchy && !l.removed) n++; return n; } }
        public int LocksTotal { get { int n = 0; foreach (PH2Lock l in locks) if (l.gameObject.activeInHierarchy) n++; return n; } }
        AudioSource music, heart;
        NavMeshObstacle finalBlock;
        public bool SetupDone { get; private set; }
        public PH2Killer Killer { get { return killer; } }
        public PH2Player Player { get { return player; } }
        public PH2Layout Layout { get { return lay; } }

        public static void Boot()
        {
            if (Instance != null) return;
            new GameObject("PH2_Game").AddComponent<PH2Game>();
        }

        void Awake()
        {
            Instance = this;
            Time.timeScale = 1f;
            AudioListener.pause = false;
            RenderSettings.fogDensity = Mathf.Min(RenderSettings.fogDensity, 0.17f);
            foreach (Camera c in Camera.allCameras) c.useOcclusionCulling = false;
            lay = PH2Layout.Load();
            hud = PH2Hud.Create();
            hud.SetFade(1f);
        }

        IEnumerator Start()
        {
            yield return null;
            Setup();
            yield return null;
            Transform casa = Find("Elementos_De_Escena");
            bool ok = false;
            try { ok = PH2NavBaker.Build(lay, FindRoot("PH2_House"), casa); }
            catch (System.Exception e) { Debug.LogError("[PH2] navmesh failed: " + e); }
            List<Vector3> pts = new List<Vector3>();
            if (lay.patrol != null) foreach (LPoint p in lay.patrol) pts.Add(p.V);
            try { if (killer != null) killer.Init(pts); }
            catch (System.Exception e) { Debug.LogError("[PH2] killer init failed: " + e); }
            Debug.Log("[PH2] navmesh " + ok + ", killer on navmesh: " + (killer != null && killer.Ready));
            UpdateStatus();
            SetupDone = true;
            yield return hud.Fade(0f, 1.2f);
            hud.Big("DAY 1");
            hud.Message("Remove the " + LocksTotal + " locks on the door of the locked room, save the girl and get out.\nDon't let him see you.", 6f);
            yield return new WaitForSeconds(2.5f);
            hud.Big("");
        }

        Transform Find(string root)
        {
            GameObject g = PH2Find.Root(root);
            return g != null ? g.transform : null;
        }

        Transform FindRoot(string name) { return Find(name); }

        // ---------------------------------------------------------------------------------------- setup
        void Step(string name, System.Action a)
        {
            try { a(); }
            catch (System.Exception e) { Debug.LogError("[PH2] setup step '" + name + "' failed: " + e); }
        }

        void Setup()
        {
            // the old camera on the menu/cinematic objects and leftover listeners
            Transform casa = Find("Elementos_De_Escena");
            Transform dyn = PH2Find.Deep(casa, "ObjetosDinamicos");

            // player
            GameObject pj = PH2Find.Any("Jugador");
            player = pj.AddComponent<PH2Player>();
            if (lay.player != null && lay.player.Length == 3)
                playerSpawn = new Vector3(lay.player[0], lay.floorY + 0.92f, lay.player[2]);
            else playerSpawn = pj.transform.position;
            playerYaw = FaceInto(playerSpawn);
            player.PlaceAt(playerSpawn, playerYaw);
            foreach (AudioListener al in FindObjectsByType<AudioListener>(FindObjectsInactive.Exclude, FindObjectsSortMode.None))
                if (!PH2Find.IsUnder(al.transform, pj.transform)) al.enabled = false;
            foreach (Camera cm in FindObjectsByType<Camera>(FindObjectsInactive.Include, FindObjectsSortMode.None))
            {
                bool mine = PH2Find.IsUnder(cm.transform, pj.transform) && cm.targetTexture == null;
                if (!mine && cm.targetTexture == null) cm.enabled = false;
                if (mine) { cm.depth = 10; cm.clearFlags = CameraClearFlags.SolidColor; cm.backgroundColor = Color.black; cm.rect = new Rect(0, 0, 1, 1); }
            }

            // killer
            Transform datos = Find("Psicopata_Datos");
            Transform k = null;
            if (datos != null)
                foreach (Transform t in datos.GetComponentsInChildren<Transform>(true))
                    if (t.name == "Psicopata" && t.GetComponent<NavMeshAgent>() != null) { k = t; break; }
            if (k != null) killer = k.gameObject.AddComponent<PH2Killer>();
            Transform fin = PH2Find.Deep(datos, "PsicopataFinal");
            if (fin != null) fin.gameObject.SetActive(false);
            Transform pack = PH2Find.Deep(datos, "Paquete_Final");
            if (pack != null) pack.gameObject.SetActive(false);

            Step("rigidbodies", () =>
            {
                // every rigidbody in the house holds still until something throws it
                foreach (Rigidbody rb in casa.GetComponentsInChildren<Rigidbody>(true))
                {
                    rb.isKinematic = true;
                    rb.interpolation = RigidbodyInterpolation.None;
                }
                // furniture gets colliders (the original used separate simplified colliders that the new layout dropped)
                AddFurnitureColliders(casa, lay.floorY);
            });

            Step("doors", () =>
            {
                // doors
                Transform doors = PH2Find.Deep(dyn, "PuertasComunes");
                if (doors != null)
                    foreach (Transform t in doors.GetComponentsInChildren<Transform>(false))
                        if (t.name == "Puerta_Modelo") t.gameObject.AddComponent<PH2Door>();
            });

            Step("drawers", () =>
            {
                // drawers, cupboards, safe, car boot
                foreach (string grp in new[] { "Muebles_Que_Guardan", "Extras" })
                {
                    Transform g = PH2Find.Deep(dyn, grp);
                    if (g == null) continue;
                    foreach (Animator a in g.GetComponentsInChildren<Animator>(false))
                    {
                        if (a.runtimeAnimatorController == null || !a.HasState(0, Animator.StringToHash("Abrir"))) continue;
                        a.enabled = false;
                        PH2Drawer d = a.gameObject.AddComponent<PH2Drawer>();
                        if (Under(a.transform, "Caja_Fuerte")) { d.need = PH2Drawer.Need.Code; d.label = "Open the safe"; d.sound = "Baul_Abrir"; }
                        else if (Under(a.transform, "Auto")) { d.need = PH2Drawer.Need.RustyKey; d.label = "Open the boot"; d.sound = "Baul_Abrir"; }
                        else if (Under(a.transform, "Caja_De_Fusibles") || Under(a.transform, "Caja_De_Electricidad")) { d.label = "Open the box"; d.sound = "Baul_Abrir"; }
                        else if (Under(a.transform, "Morza")) { d.label = "Loosen the vice"; d.sound = "Arrastrar_Mueble"; }
                        else if (Under(a.transform, "Globo")) { d.label = "Look inside"; d.sound = "Seleccionar_2"; }
                    }
                }
            });

            Step("items", () =>
            {
                // items
                SetupItems(dyn);
            });

            Step("locks", () =>
            {
                // locks and the final door
                Transform pf = PH2Find.Deep(casa, "Puerta_Final");
                ItemKind[] needs = { ItemKind.Pliers, ItemKind.RedKey, ItemKind.BlueKey, ItemKind.Pincers, ItemKind.Blowtorch, ItemKind.Shotgun };
                int[] order = { 2, 3, 4, 1, 5, 6 };
                int active = PH2Settings.Locks;
                if (pf != null)
                {
                    for (int i = 1; i <= 6; i++)
                    {
                        Transform tr = null;
                        foreach (Transform c in pf) if (c.name.StartsWith("Traba_" + i)) tr = c;
                        if (tr == null) continue;
                        PH2Lock l = tr.gameObject.AddComponent<PH2Lock>();
                        l.id = i;
                        l.needs = needs[i - 1];
                        locks.Add(l);
                        bool on = System.Array.IndexOf(order, i) < active;
                        tr.gameObject.SetActive(on);
                        foreach (Collider c in tr.GetComponentsInChildren<Collider>(true)) c.isTrigger = false;
                        if (i == 1)
                        {
                            Transform cut1 = PH2Find.Deep(tr, "Cable_Cortado_1"), cut2 = PH2Find.Deep(tr, "Cable_Cortado_2");
                            if (cut1 != null) cut1.gameObject.SetActive(false);
                            if (cut2 != null) cut2.gameObject.SetActive(false);
                        }
                        if (i == 5)
                        {
                            Transform broken = PH2Find.Deep(tr, "Caño_Roto_1");
                            if (broken != null) broken.gameObject.SetActive(false);
                        }
                    }
                    Transform leaf = PH2Find.Deep(pf, "Puerta");
                    if (leaf != null)
                    {
                        leaf.gameObject.AddComponent<PH2FinalDoor>();
                        finalBlock = leaf.gameObject.AddComponent<NavMeshObstacle>();
                        finalBlock.shape = NavMeshObstacleShape.Box;
                        Bounds lb = PH2Interactable.LocalBounds(leaf);
                        finalBlock.center = lb.center;
                        finalBlock.size = Vector3.Max(lb.size, new Vector3(0.3f, 0.3f, 0.3f));
                        finalBlock.carving = true;
                    }
                }
            });

            Step("girl", () =>
            {
                // the girl
                Transform mujer = PH2Find.Deep(casa, "Mujer");
                if (mujer != null)
                {
                    MeshCollider mc = mujer.GetComponent<MeshCollider>();
                    if (mc != null) mc.enabled = false;
                    BoxCollider bc = mujer.gameObject.AddComponent<BoxCollider>();
                    Bounds b = PH2Interactable.LocalBounds(mujer);
                    bc.center = b.center;
                    bc.size = b.size + new Vector3(0.2f, 0.3f, 0.2f);
                    mujer.gameObject.AddComponent<PH2Girl>();
                }
            });

            Step("frontdoor", () =>
            {
                // front door (the closed double door in the living room)
                foreach (string n in new[] { "Puerta_Sala (2)", "Puerta_Sala (3)" })
                {
                    Transform t = PH2Find.Deep(casa, n);
                    if (t != null) t.gameObject.AddComponent<PH2FrontDoor>();
                }
                Transform block = PH2Find.Deep(FindRoot("PH2_House"), "FrontDoor_Block");
                if (block != null) block.gameObject.AddComponent<PH2FrontDoor>();
            });

            Step("hide", () =>
            {
                // hiding spots
                Transform hide = PH2Find.Deep(dyn, "Escondites");
                if (hide != null)
                    foreach (Transform t in Kids(hide))
                        if (t.gameObject.activeInHierarchy && t.name.StartsWith("Ropero")) t.gameObject.AddComponent<PH2HideSpot>();
            });

            Step("creak", () =>
            {
                // creaky floors
                Transform creak = PH2Find.Deep(dyn, "Piso_Crujiente");
                if (creak != null)
                    foreach (Transform t in Kids(creak))
                        if (t.gameObject.activeInHierarchy) t.gameObject.AddComponent<PH2Creak>();
            });

            Step("painting", () =>
            {
                // the painting can be smashed
                Transform cuadro = PH2Find.Deep(dyn, "Cuadro");
                if (cuadro != null) cuadro.gameObject.AddComponent<PH2Breakable>();
            });

            Step("sounds", () =>
            {
                // the original sound objects would autoplay: the new code drives the audio
                GameObject sonidos = PH2Find.Root("Sonidos");
                if (sonidos != null) foreach (AudioSource a in sonidos.GetComponentsInChildren<AudioSource>(true)) { a.Stop(); a.enabled = false; }
            });

            Step("music", () =>
            {
                // music: low ambience, heartbeat when chased
                music = gameObject.AddComponent<AudioSource>();
                music.clip = PH2Assets.Clip("Musica_Ambiente_2");
                music.loop = true;
                music.volume = 0.22f;
                music.Play();
                heart = gameObject.AddComponent<AudioSource>();
                heart.clip = PH2Assets.Clip("CorazonPalpitando");
                heart.loop = true;
                heart.volume = 0f;
                heart.Play();
        
            });
        }

        /// <summary>Children of a group, looking through the PH2_Place nodes the level builder inserted.</summary>
        static List<Transform> Kids(Transform parent)
        {
            List<Transform> res = new List<Transform>();
            foreach (Transform t in parent)
            {
                Transform r = t;
                while (r.name.StartsWith("PH2_Place") && r.childCount > 0) r = r.GetChild(0);
                res.Add(r);
            }
            return res;
        }

        static bool Under(Transform t, string name)
        {
            while (t != null)
            {
                if (t.name == name) return true;
                t = t.parent;
            }
            return false;
        }

        float FaceInto(Vector3 pos)
        {
            // look away from the nearest wall, into the room
            float best = 0, bestFree = -1;
            for (int a = 0; a < 360; a += 15)
            {
                Vector3 d = Quaternion.Euler(0, a, 0) * Vector3.forward;
                RaycastHit h;
                float free = Physics.Raycast(pos, d, out h, 12f, ~0, QueryTriggerInteraction.Ignore) ? h.distance : 12f;
                if (free > bestFree) { bestFree = free; best = a; }
            }
            return best;
        }

        /// <summary>Gives furniture colliders. Run by the build in the editor (real meshes) and again at runtime for anything left.</summary>
        public static int AddFurnitureColliders(Transform casa, float floorY)
        {
            int added = 0;
            Transform holder = null;
            foreach (MeshFilter mf in casa.GetComponentsInChildren<MeshFilter>(false))
            {
                if (mf.sharedMesh == null || mf.GetComponent<Collider>() != null) continue;
                Transform t = mf.transform;
                if (Under(t, "PuertasComunes") || Under(t, "Elementos") || Under(t, "Objetos_Para_Arrojar") || Under(t, "Puerta_Final")) continue;
                MeshRenderer r = mf.GetComponent<MeshRenderer>();
                if (r == null || !r.enabled) continue;
                Bounds b = r.bounds;
                if (b.size.y < 0.06f && b.size.x < 0.6f && b.size.z < 0.6f) continue;
                if (b.min.y > floorY + 1.95f) continue;
                Vector3 ls = t.lossyScale;
                if (r.isPartOfStaticBatch || ls.x < 0 || ls.y < 0 || ls.z < 0)
                {
                    // combined static meshes have no usable local bounds: use a world-aligned box from the renderer
                    if (b.size.x > 6f || b.size.z > 6f || b.size.y > 3.5f) continue;
                    if (holder == null)
                    {
                        GameObject h = GameObject.Find("PH2_FurnitureBoxes");
                        if (h == null) h = new GameObject("PH2_FurnitureBoxes");
                        holder = h.transform;
                    }
                    GameObject g = new GameObject(t.name + "_box");
                    g.transform.SetParent(holder, false);
                    g.transform.position = b.center;
                    BoxCollider wb = g.AddComponent<BoxCollider>();
                    wb.size = b.size;
                }
                else if (mf.sharedMesh.vertexCount > 6000)
                {
                    BoxCollider bc = mf.gameObject.AddComponent<BoxCollider>();
                    bc.center = mf.sharedMesh.bounds.center;
                    bc.size = mf.sharedMesh.bounds.size;
                }
                else
                {
                    MeshCollider mc = mf.gameObject.AddComponent<MeshCollider>();
                    mc.sharedMesh = mf.sharedMesh;
                }
                added++;
            }
            return added;
        }

        static readonly Dictionary<string, KeyValuePair<ItemKind, string>> itemTypes = new Dictionary<string, KeyValuePair<ItemKind, string>>
        {
            { "Pinza", new KeyValuePair<ItemKind, string>(ItemKind.Pliers, "Pliers") },
            { "Tenaza", new KeyValuePair<ItemKind, string>(ItemKind.Pincers, "Pincers") },
            { "Llave_Roja", new KeyValuePair<ItemKind, string>(ItemKind.RedKey, "Red key") },
            { "Llave_Azul", new KeyValuePair<ItemKind, string>(ItemKind.BlueKey, "Blue key") },
            { "Llave_Oxidada", new KeyValuePair<ItemKind, string>(ItemKind.RustyKey, "Rusty key") },
            { "Martillo", new KeyValuePair<ItemKind, string>(ItemKind.Hammer, "Hammer") },
            { "Codigo", new KeyValuePair<ItemKind, string>(ItemKind.Code, "Note") },
            { "Soplete", new KeyValuePair<ItemKind, string>(ItemKind.Blowtorch, "Blowtorch") },
            { "Escopeta", new KeyValuePair<ItemKind, string>(ItemKind.Shotgun, "Shotgun") },
            { "Cartucho", new KeyValuePair<ItemKind, string>(ItemKind.Shell, "Shell") },
            { "Bambu", new KeyValuePair<ItemKind, string>(ItemKind.Blowgun, "Blowgun") },
            { "Dardo", new KeyValuePair<ItemKind, string>(ItemKind.Dart, "Dart") },
            { "Botella", new KeyValuePair<ItemKind, string>(ItemKind.Bottle, "Bottle") },
        };

        static string HeldModelFor(ItemKind k, string name)
        {
            switch (k)
            {
                case ItemKind.Pliers: return "Pinza";
                case ItemKind.Pincers: return "Tenaza";
                case ItemKind.RedKey: return "LlaveRoja";
                case ItemKind.BlueKey: return "LlaveAzul";
                case ItemKind.RustyKey: return "LlaveOxidada";
                case ItemKind.Hammer: return "Martillo";
                case ItemKind.Blowtorch: return "Soplete";
                case ItemKind.Shotgun: return "Escopeta";
                case ItemKind.Blowgun: return "Bambu";
                case ItemKind.Bottle:
                    if (name.StartsWith("Botella_1")) return "Botella_1";
                    if (name.StartsWith("Botella_2")) return "Botella_2";
                    return "Botella_3";
            }
            return "";
        }

        void SetupItems(Transform dyn)
        {
            List<Transform> candidates = new List<Transform>();
            Transform elem = PH2Find.Deep(dyn, "Elementos");
            if (elem != null) foreach (Transform grp in elem) foreach (Transform t in Kids(grp)) candidates.Add(t);
            Transform bottles = PH2Find.Deep(dyn, "Objetos_Para_Arrojar");
            if (bottles != null) foreach (Transform t in Kids(bottles)) candidates.Add(t);
            Transform blue = PH2Find.Deep(dyn, "Llave_Azul_1");
            if (blue != null) candidates.Add(blue);

            // placement nodes were inserted above items: walk down to the real item object
            List<Transform> real = new List<Transform>();
            foreach (Transform t in candidates)
            {
                Transform r = t;
                while (r.name.StartsWith("PH2_Place") && r.childCount > 0) r = r.GetChild(0);
                if (r.gameObject.activeInHierarchy) real.Add(r);
            }

            // one of each duplicated tool per game, picked at random
            Dictionary<string, List<PH2Item>> groups = new Dictionary<string, List<PH2Item>>();
            List<PH2Item> all = new List<PH2Item>();
            foreach (Transform t in real)
            {
                foreach (KeyValuePair<string, KeyValuePair<ItemKind, string>> kv in itemTypes)
                {
                    if (!t.name.StartsWith(kv.Key)) continue;
                    PH2Item it = t.gameObject.AddComponent<PH2Item>();
                    it.Setup(kv.Value.Key, kv.Value.Value, HeldModelFor(kv.Value.Key, t.name));
                    all.Add(it);
                    List<PH2Item> g;
                    if (!groups.TryGetValue(kv.Key, out g)) groups[kv.Key] = g = new List<PH2Item>();
                    g.Add(it);
                    break;
                }
            }
            foreach (string key in new[] { "Pinza", "Tenaza", "Martillo", "Codigo", "Llave_Oxidada" })
            {
                List<PH2Item> g;
                if (!groups.TryGetValue(key, out g) || g.Count < 2) continue;
                int keep = Random.Range(0, g.Count);
                for (int i = 0; i < g.Count; i++) if (i != keep) g[i].gameObject.SetActive(false);
            }

            // items lying inside drawers ride along when the drawer slides open
            List<PH2Drawer> drawers = new List<PH2Drawer>(FindObjectsByType<PH2Drawer>(FindObjectsSortMode.None));
            foreach (PH2Item it in all)
            {
                if (!it.gameObject.activeSelf) continue;
                Vector3 p = PH2Find.RendererBounds(it.transform).center;
                foreach (PH2Drawer d in drawers)
                {
                    if (d.GetComponentInParent<PH2Drawer>() != d) continue;
                    Bounds db = PH2Find.RendererBounds(d.transform);
                    db.Expand(0.04f);
                    if (db.Contains(p))
                    {
                        it.transform.SetParent(d.transform, true);
                        it.homeParent = d.transform;
                        break;
                    }
                }
            }
            Debug.Log("[PH2] items: " + all.Count);
        }

        // ---------------------------------------------------------------------------------------- events
        public void RevealCode(string msg)
        {
            KnowsCode = true;
            hud.Message(msg + "\nYou now know the safe code.", 5f);
            PH2Audio.Play2D("Seleccionar", 0.8f);
        }

        public void OnLockRemoved(PH2Lock l)
        {
            UpdateStatus();
            int left = LocksLeft;
            if (left > 0) hud.Message(l.Describe() + " removed. " + left + (left == 1 ? " lock left." : " locks left."));
            else
            {
                hud.Message("The last lock is gone! Open the door.", 5f);
                PH2Audio.Play2D("Suspenso_3", 0.8f);
            }
        }

        public void OnFinalDoorOpened()
        {
            FinalDoorOpen = true;
            if (finalBlock != null) finalBlock.enabled = false;
            hud.Message("There she is. Carry her out through the front door!", 5f);
        }

        public void OnGirlTaken()
        {
            hud.Message("Run to the front door! He knows...", 4f);
            PH2Noise.Make(player.transform.position, 60f, gameObject);
            UpdateStatus();
        }

        Coroutine heartCo;

        public void OnChaseStarted()
        {
            if (heartCo != null) StopCoroutine(heartCo);
            heartCo = StartCoroutine(HeartTo(0.9f));
        }

        public void OnChaseEnded()
        {
            if (heartCo != null) StopCoroutine(heartCo);
            heartCo = StartCoroutine(HeartTo(0f));
        }

        IEnumerator HeartTo(float v)
        {
            if (heart == null) yield break;
            while (Mathf.Abs(heart.volume - v) > 0.01f)
            {
                heart.volume = Mathf.MoveTowards(heart.volume, v, Time.deltaTime * 0.6f);
                yield return null;
            }
        }

        void UpdateStatus()
        {
            int total = LocksTotal;
            string s = "DAY " + day + " / " + PH2Settings.Days + "\nLOCKS " + (total - LocksLeft) + " / " + total;
            if (player != null && player.CarryingGirl) s += "\nGET OUT!";
            hud.SetStatus(s);
        }

        public void OnCaught()
        {
            if (ended) return;
            StartCoroutine(CaughtRoutine());
        }

        IEnumerator CaughtRoutine()
        {
            player.InputLocked = true;
            OnChaseEnded();
            yield return hud.Fade(1f, 0.35f);
            PH2Audio.Play2D("Cambio_De_Hora", 1f);
            day++;
            if (day > PH2Settings.Days)
            {
                ended = true;
                hud.ShowEnd("GAME OVER", "He caught you one time too many.", "PLAY AGAIN",
                            () => SceneManager.LoadScene("EscenaJuego"), () => SceneManager.LoadScene("EscenaMenu"));
                yield return hud.Fade(0.4f, 0.8f);
                yield break;
            }
            player.ResetForNewDay(playerSpawn, playerYaw);
            foreach (PH2Door d in FindObjectsByType<PH2Door>(FindObjectsSortMode.None)) d.ForceClose();
            killer.ResetHome(Mathf.Max(6f, PH2Settings.KillerSleep * 0.6f));
            UpdateStatus();
            hud.Big("DAY " + day);
            yield return new WaitForSeconds(1.2f);
            player.InputLocked = false;
            yield return hud.Fade(0f, 1.0f);
            hud.Message("You woke up at the front door. Your things are where he caught you.", 4f);
            yield return new WaitForSeconds(1.5f);
            hud.Big("");
        }

        public void Win()
        {
            if (ended) return;
            ended = true;
            StartCoroutine(WinRoutine());
        }

        IEnumerator WinRoutine()
        {
            player.InputLocked = true;
            PH2Audio.Play2D("Abrir_Puerta_De_Metal", 1f);
            yield return hud.Fade(1f, 1.2f);
            PlayerPrefs.SetInt("ph2_last_win_difficulty", PH2Settings.Difficulty);
            PlayerPrefs.SetInt("ph2_last_win_day", day);
            PlayerPrefs.Save();
            SceneManager.LoadScene("EscenaSalida");
        }

        void Update()
        {
            if (!SetupDone || killer == null || player == null) return;
            // re-snap the killer if he ever falls off the navmesh
            if (!killer.Ready) return;
        }
    }
}
