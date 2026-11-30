#if PH2_TEST
using System.Collections;
using UnityEngine;
using UnityEngine.SceneManagement;

namespace PH2
{
    /// <summary>Emulator-only play-through: visits every room, starts a chase, gets caught, opens the locks,
    /// carries the girl out. Writes "[TM-TEST] SNAP name" lines and shot_name.png files for the CI.</summary>
    public class PH2AutoTest : MonoBehaviour
    {
        static PH2AutoTest inst;

        public static void Boot()
        {
            if (inst != null) return;
            GameObject go = new GameObject("PH2_AutoTest");
            DontDestroyOnLoad(go);
            inst = go.AddComponent<PH2AutoTest>();
        }

        static void Log(string s) { Debug.Log("[TM-TEST] " + s); }

        IEnumerator Snap(string name)
        {
            yield return new WaitForEndOfFrame();
            string info = "";
            foreach (Camera c in Camera.allCameras) info += c.name + "(d" + c.depth + (c.targetTexture != null ? ",rt" : "") + " @" + c.transform.position.ToString("F1") + " fwd" + c.transform.forward.ToString("F1") + ") ";
            if (PH2Player.Instance != null) info += " player@" + PH2Player.Instance.transform.position.ToString("F2");
            Log("CAM " + name + ": " + info);
            Log("SNAP " + name);
            yield return new WaitForSecondsRealtime(3.2f);
        }

        IEnumerator WaitScene(string scene, float timeout)
        {
            float t = 0;
            while (SceneManager.GetActiveScene().name != scene && t < timeout) { t += Time.unscaledDeltaTime; yield return null; }
        }

        IEnumerator Start()
        {
            Log("files go to " + Application.persistentDataPath);
            yield return WaitScene("EscenaMenu", 60);
            yield return new WaitForSecondsRealtime(4f);
            yield return Snap("01-menu");
            SceneManager.LoadScene("EscenaPatio");
            yield return WaitScene("EscenaPatio", 60);
            yield return new WaitForSecondsRealtime(3.5f);
            yield return Snap("02-intro");
            SceneManager.LoadScene("EscenaJuego");
            yield return WaitScene("EscenaJuego", 60);
            float w = 0;
            while ((PH2Game.Instance == null || !PH2Game.Instance.SetupDone) && w < 90) { w += Time.unscaledDeltaTime; yield return null; }
            yield return new WaitForSecondsRealtime(3f);
            PH2Game g = PH2Game.Instance;
            Log("killer ready " + (g.Killer != null && g.Killer.Ready) + ", locks " + g.LocksTotal);
            yield return Snap("03-start");

            // tour: stand in each room looking across it
            PH2Layout lay = g.Layout;
            int i = 10;
            foreach (LRoom r in lay.rooms)
            {
                Vector3 c = new Vector3((r.x0 + r.x1) * 0.5f, lay.floorY + 0.92f, (r.z0 + r.z1) * 0.5f);
                Vector3 corner = new Vector3(r.x0 + 0.6f, c.y, r.z0 + 0.6f);
                Vector3 stand = FreeSpot(corner, c);
                Vector3 dir = c - stand;
                dir.y = 0;
                float yaw = dir.sqrMagnitude > 0.01f ? Quaternion.LookRotation(dir).eulerAngles.y : 0f;
                g.Player.PlaceAt(stand, yaw);
                yield return new WaitForSecondsRealtime(1.2f);
                yield return Snap((i++) + "-" + r.name.ToLower());
            }

            // the locked door with its locks
            PH2Lock any = FindFirstObjectByType<PH2Lock>();
            if (any != null)
            {
                Vector3 lp = any.transform.position;
                Vector3 back = lp + LockSideNormal(any) * 1.6f;
                back.y = lay.floorY + 0.92f;
                Vector3 d = lp - back;
                d.y = 0;
                g.Player.PlaceAt(back, Quaternion.LookRotation(d).eulerAngles.y);
                yield return new WaitForSecondsRealtime(1.2f);
                yield return Snap("30-locks");
            }

            // chase: stand in front of the killer in the corridor
            PH2Killer k = g.Killer;
            if (k != null && k.Ready)
            {
                LRoom cor = lay.Room("CORRIDOR");
                k.Stun(0.01f);
                yield return new WaitForSecondsRealtime(3f);
                Vector3 kp = new Vector3(cor.x0 + 6f, lay.floorY + 0.92f, (cor.z0 + cor.z1) * 0.5f);
                UnityEngine.AI.NavMeshAgent ag = k.GetComponent<UnityEngine.AI.NavMeshAgent>();
                if (ag != null && ag.isOnNavMesh) ag.Warp(new Vector3(kp.x + 6f, lay.floorY, kp.z));
                k.transform.rotation = Quaternion.LookRotation(Vector3.left);
                g.Player.PlaceAt(kp, 90f);
                PH2Noise.Make(kp, 30f, null);
                float t = 0;
                while (k.state != PH2Killer.State.Chase && t < 12f) { t += Time.unscaledDeltaTime; yield return null; }
                Log("killer state " + k.state);
                yield return Snap("31-chase");
                t = 0;
                while (t < 20f && g.Player.InputLocked == false) { t += Time.unscaledDeltaTime; yield return null; }
                yield return new WaitForSecondsRealtime(4f);
                yield return Snap("32-caught-next-day");
                k.Stun(120f);
            }

            // open every lock and the door, carry the girl out
            foreach (PH2Lock l in FindObjectsByType<PH2Lock>(FindObjectsSortMode.None)) l.Remove();
            yield return new WaitForSecondsRealtime(3f);
            PH2FinalDoor fd = FindFirstObjectByType<PH2FinalDoor>();
            if (fd != null)
            {
                fd.Interact(g.Player);
                yield return new WaitForSecondsRealtime(2.5f);
                LRoom hid = lay.Room("HIDDEN");
                PH2Girl girl = FindFirstObjectByType<PH2Girl>();
                if (girl != null && hid != null)
                {
                    Vector3 gp = girl.transform.position;
                    Vector3 stand = FreeSpot(new Vector3((hid.x0 + hid.x1) * 0.5f, lay.floorY + 0.92f, (hid.z0 + hid.z1) * 0.5f), gp);
                    Vector3 d = gp - stand;
                    d.y = 0;
                    g.Player.PlaceAt(stand, Quaternion.LookRotation(d).eulerAngles.y);
                    yield return new WaitForSecondsRealtime(1f);
                    yield return Snap("40-girl");
                    g.Player.CarryGirl(girl);
                    yield return new WaitForSecondsRealtime(1f);
                    yield return Snap("41-carry");
                }
            }
            g.Win();
            yield return WaitScene("EscenaSalida", 30);
            yield return new WaitForSecondsRealtime(4f);
            yield return Snap("50-ending");
            Log("DONE");
        }

        static Vector3 LockSideNormal(PH2Lock l)
        {
            // the locks sit on the lock-room side of the final door: walk back towards that room's centre
            PH2Layout lay = PH2Game.Instance.Layout;
            LRoom lr = lay.Room("LOCKROOM");
            Vector3 c = new Vector3((lr.x0 + lr.x1) * 0.5f, l.transform.position.y, (lr.z0 + lr.z1) * 0.5f);
            Vector3 d = c - l.transform.position;
            d.y = 0;
            return d.normalized;
        }

        static Vector3 FreeSpot(Vector3 want, Vector3 towards)
        {
            for (int s = 0; s < 12; s++)
            {
                Vector3 p = Vector3.Lerp(want, towards, s / 12f);
                if (!Physics.CheckCapsule(p + Vector3.down * 0.6f, p + Vector3.up * 0.6f, 0.3f, ~0, QueryTriggerInteraction.Ignore)) return p;
            }
            return towards;
        }
    }
}
#endif
