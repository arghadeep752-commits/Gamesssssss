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

        IEnumerator Room(string n, float x, float y, float z, float lx, float ly, float lz) { At(x, y, z, lx, ly, lz); yield return new WaitForSecondsRealtime(0.6f); yield return Snap(n); }

        IEnumerator Start()
        {
            Application.logMessageReceived += (m, st, t) => { if (t == LogType.Exception || t == LogType.Error) { errors++; } };
            g = GetComponent<Game>();
            Log("files go to " + Application.persistentDataPath);
            yield return new WaitForSecondsRealtime(2.5f);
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
            StartCoroutine(g.EndStream());
            yield return new WaitForSeconds(6f);
            yield return Room("23-finale-hall", 6.7f, 0f, 8.3f, 5.6f, 1.1f, 0.8f);
            yield return Room("24-finale-bedroom", 3.8f, U, 1f, 0.9f, U + 0.7f, 4.4f);
            g.Pause(); yield return null; yield return Snap("25-pause");
            Log(errors + " problems");
            Log("DONE");
        }
    }
}
#endif
