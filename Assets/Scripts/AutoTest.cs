#if EV_AUTOTEST
using System.Collections;
using UnityEngine;

namespace EvilVlogger
{
    /// <summary>Only in the emulator check build: plays through the whole game and takes a picture at every step.</summary>
    public class AutoTest : MonoBehaviour
    {
        Game g;
        int errors;
        static void Log(string s) { Debug.Log("[EV-TEST] " + s); }

        IEnumerator Snap(string n)
        {
            float ts = Time.timeScale;
            Time.timeScale = 0f;
            for (int i = 0; i < 3; i++) yield return null;
            ScreenCapture.CaptureScreenshot("shot_" + n + ".png");
            yield return null;
            yield return null;
            Log("SNAP " + n);
            yield return new WaitForSecondsRealtime(8f);
            Time.timeScale = ts;
        }

        void At(float x, float y, float z, float lx, float ly, float lz)
        {
            Player p = g.player;
            p.Teleport(new Vector3(x, y + 0.05f, z));
            Vector3 to = new Vector3(lx - x, ly - y - 1.65f, lz - z);
            p.yaw = Mathf.Atan2(to.x, to.z) * Mathf.Rad2Deg;
            p.pitch = Mathf.Atan2(to.y, new Vector2(to.x, to.z).magnitude) * Mathf.Rad2Deg;
            p.Apply();
        }

        void Check(bool ok, string what) { Log((ok ? "OK    " : "WRONG ") + what); if (!ok) errors++; }

        /// <summary>Press a button on the screen by what is written on it.</summary>
        void Press(string text)
        {
            foreach (var b in FindObjectsByType<UnityEngine.UI.Button>(FindObjectsSortMode.None))
            {
                var t = b.GetComponentInChildren<UnityEngine.UI.Text>();
                if (t != null && t.text == text) { b.onClick.Invoke(); return; }
            }
            Check(false, "no button called " + text);
        }

        static bool Stands(Vector3 p) { return !Physics.CheckCapsule(p + Vector3.up * 0.35f, p + Vector3.up * 1.4f, 0.26f, 1, QueryTriggerInteraction.Ignore); }

        IEnumerator Wheels()
        {
            var w = new System.Collections.Generic.List<UnityEngine.UI.Button>();
            foreach (var b in FindObjectsByType<UnityEngine.UI.Button>(FindObjectsSortMode.None)) { var t = b.GetComponentInChildren<UnityEngine.UI.Text>(); if (t != null && t.text == "0") w.Add(b); }
            w.Sort((p, q) => p.transform.position.x.CompareTo(q.transform.position.x));
            Check(w.Count == 3, "three wheels (" + w.Count + ")");
            for (int i = 0; i < w.Count; i++) for (int k = 0; k < g.caseCode[i] - '0'; k++) w[i].onClick.Invoke();
            Press("Open");
            yield return null;
        }

        IEnumerator Room(string n, float x, float y, float z, float lx, float ly, float lz) { At(x, y, z, lx, ly, lz); yield return new WaitForSecondsRealtime(0.6f); yield return Snap(n); }

        IEnumerator Start()
        {
            Application.logMessageReceived += (m, st, t) => { if (t == LogType.Exception || t == LogType.Error) { errors++; } };
            g = GetComponent<Game>();
            Log("files go to " + Application.persistentDataPath);
            yield return new WaitForSecondsRealtime(26f);
            yield return Snap("01-menu");
            g.Modes(); yield return null; yield return Snap("02-modes");
            g.Settings(g.Menu); yield return null; yield return Snap("03-settings");
            g.skip = true;
            g.Begin(1);
            while (g.state != Game.S.Play) yield return null;
            g.skip = false;
            g.vikku.asleep = true;
            yield return new WaitForSecondsRealtime(1.5f);
            yield return Snap("04-wake-up");
            float U = 3f;
            yield return Room("05-bedroom", 3.8f, U, 1f, 0.9f, U + 0.7f, 4.4f);
            yield return Room("06-landing", 6.5f, U, 0.6f, 5.4f, U + 0.9f, 7.5f);
            yield return Room("07-studio", 7.7f, U, 4.4f, 11f, U + 1f, 1.9f);
            yield return Room("08-edit-room", 7.6f, U, 6f, 10.6f, U + 0.9f, 8.4f);
            yield return Room("09-bathroom", 3.8f, U, 8.4f, 0.6f, U + 0.9f, 6.4f);
            yield return Room("10-hall", 6.7f, 0f, 8.3f, 5.6f, 1.1f, 0.8f);
            yield return Room("11-drawing-room", 7.7f, 0f, 1.3f, 11.2f, 0.9f, 4f);
            yield return Room("12-kitchen", 7.6f, 0f, 7.9f, 11.2f, 0.9f, 6.6f);
            yield return Room("13-prop-room", 3.8f, 0f, 0.9f, 0.8f, 0.9f, 4.6f);
            yield return Room("14-store", 3.7f, 0f, 8.4f, 0.6f, 0.8f, 6.2f);
            yield return Room("15-front-door", 6.2f, 0f, 2.1f, 6.2f, 1.15f, 0f);
            g.Note("Upload streak", g.caseCode + " days", "Every square crossed out in red. Under it, in pen: never miss one."); yield return null; yield return Snap("16-calendar"); g.Shut();
            g.CasePanel(); yield return null; yield return Snap("17-case"); g.Shut();
            g.PcPanel(); yield return null; yield return Snap("18-pc"); g.Shut();
            // can he walk to every place, and can you be told on?
            var way = new System.Collections.Generic.List<Vector3>();
            int n = g.world.data.patrol.Length / 3, ok = 0;
            for (int i = 0; i < n; i++) if (g.world.Path(World.V(g.world.data.vikku), World.V(g.world.data.patrol, i * 3), way)) ok++;
            Check(ok == n, "he can walk to " + ok + " of " + n + " places");
            At(10.3f, 0f, 3.55f, 8.9f, 1.3f, 2.7f);
            g.vikku.asleep = false;
            yield return new WaitForSeconds(2.2f);
            yield return Snap("18b-on-camera");
            Check(g.vikku.state == Vikku.State.Investigate || g.vikku.Hunting, "the camera gave me away, he is now: " + g.vikku.state);
            g.vikku.asleep = true;
            g.vikku.transform.SetPositionAndRotation(new Vector3(6.05f, 0f, 3.2f), Quaternion.Euler(0f, 0f, 0f));
            yield return Room("19-vikku", 6.1f, 0f, 6.4f, 6.05f, 1.2f, 3.2f);
            yield return Room("20-vikku-close", 6.1f, 0f, 4.5f, 6.05f, 1.62f, 3.2f);
            g.vikku.asleep = false;
            g.vikku.Reset();
            g.vikku.transform.position = new Vector3(6.1f, 0f, 2.4f);
            At(6.1f, 0f, 7.2f, 6.1f, 1.4f, 2.4f);
            float t = 0f;
            while (g.state == Game.S.Play && t < 14f) { t += Time.deltaTime; if (t > 1.2f && t - Time.deltaTime <= 1.2f) yield return Snap("21-chase"); yield return null; }
            Check(g.state == Game.S.Cut, "he chased and caught me after " + t.ToString("0.0") + " s");
            yield return new WaitForSeconds(0.7f);
            yield return Snap("22-caught");
            while (g.state != Game.S.Play) yield return null;
            Check(g.take == 2, "take " + g.take);
            g.vikku.asleep = true;
            // the whole way out, by the game's own rules
            string u;
            foreach (string it in new[] { "Store Key", "Polaroid", "Polaroid", "Polaroid" })
            {
                u = g.TestUse(it);
                Check(u == "TAKE", "take: " + it + " (" + (u ?? "not there") + ")");
                yield return null; g.Shut(); yield return null;
            }
            u = g.TestUse("Bolt Cutter"); Check(u != "TAKE", "the bolt cutter stays out of reach while the store room is locked");
            // and not through the wall either, from right behind its shelf in the prop room
            World.Item bc = g.world.items.Find(i => i.id == "bolt_cutter");
            Vector3 sp = new Vector3(2.3f, 0.95f, 5.5f);
            At(2.3f, 0f, 4.2f, sp.x, sp.y, sp.z); Physics.SyncTransforms();
            yield return null; yield return null;
            Check(!g.TestAims("Bolt Cutter"), "nothing can be grabbed through a wall");
            if (u != "TAKE")
            {
                u = g.TestUse("Store Room"); Check(u == "UNLOCK", "store room: " + u);
                u = g.TestUse("Store Room"); Check(u == "OPEN", "store room: " + u);
                yield return new WaitForSeconds(1f);
                u = g.TestUse("Bolt Cutter"); Check(u == "TAKE", "bolt cutter: " + u);
            }
            // every hiding place lets you out in its own room, on free floor he could walk to as well
            foreach (World.Hide h in g.world.hides)
            {
                World.Room r = g.world.RoomAt(h.front);
                bool free = Stands(h.front), walk = g.world.Path(World.V(g.world.data.spawn), h.front, way) && Vector3.Distance(way[way.Count - 1], h.front) < 0.35f;
                Check(r != null && r.name == h.p.room && free && walk, "way out of the " + h.p.kind + " in the " + h.p.room + ": " + (r != null ? r.name : "nowhere") + ", free " + free + ", reachable " + walk);
            }
            // every place an item can turn up in, not only the ones drawn this time
            foreach (World.ItemData d in g.world.data.items)
            {
                if (d.id == "grille_key") continue;
                World.Item it = g.world.items.Find(i => i.id == d.id);
                Vector3 was = it.at;
                for (int k = 0; k < d.spots.Length; k += 3)
                {
                    it.at = World.V(d.spots, k);
                    it.taken = false;
                    it.node.gameObject.SetActive(true);
                    Check(g.TestUse(it.label, false, it.at) == "TAKE", "in reach: " + d.id + " place " + (k / 3 + 1));
                    it.taken = true;
                    it.node.gameObject.SetActive(false);
                }
                it.at = was;
            }
            u = g.TestUse("Calendar"); Check(u == "READ", "calendar: " + u); yield return null; g.Shut();
            u = g.TestUse("Photo wall"); Check(u == "READ", "photo wall: " + u); yield return null; g.Shut();
            u = g.TestUse("Prop case"); Check(u == "OPEN", "prop case: " + u); yield return null;
            yield return Wheels();
            Check(g.caseOpen, "the calendar's number opens the prop case"); g.Shut();
            u = g.TestUse("Front door"); Check(u == "UNLOCK", "front door, grille: " + u);
            yield return new WaitForSeconds(1.2f);
            u = g.TestUse("Front door"); Check(u == "CUT", "front door, chain: " + u);
            u = g.TestUse("Front door"); Check(u == "TRY", "front door, bolt still on: " + u);
            foreach (string h in new[] { "Under the bed", "Behind the green screen", "Almirah" })
            {
                u = g.TestUse(h); Check(u == "HIDE" && g.player.hidden, "hide: " + h + " " + u);
                yield return new WaitForSecondsRealtime(1.2f);
                yield return Snap("22-hide-" + h.Split(' ')[0]);
                g.hud.onUse(); g.hud.useHeld = true; yield return null; yield return null; g.hud.useHeld = false; yield return null;
                Check(!g.player.hidden, "leave: " + h);
                Physics.SyncTransforms();
                Check(Stands(g.player.transform.position), "standing free after leaving: " + h);
            }
            u = g.TestUse("His streaming PC"); Check(u == "USE", "streaming PC: " + u); yield return null;
            Press("Clear"); foreach (string w in g.TestOrder) Press(w);
            Press("End stream");
            yield return new WaitForSeconds(6f);
            Check(g.finale, "the three words end the stream");
            yield return Room("23-finale-hall", 6.7f, 0f, 8.3f, 5.6f, 1.1f, 0.8f);
            yield return Room("24-finale-bedroom", 3.8f, U, 1f, 0.9f, U + 0.7f, 4.4f);
            g.Pause(); yield return null; yield return Snap("25-pause");
            Press("Keep going"); yield return null;
            g.vikku.asleep = true;
            u = g.TestUse("Front door"); Check(u == "ESCAPE", "front door at the end: " + u);
            yield return new WaitForSeconds(3f);
            yield return Snap("26-out");
            Log(errors + " problems");
            Log("DONE");
        }
    }
}
#endif
