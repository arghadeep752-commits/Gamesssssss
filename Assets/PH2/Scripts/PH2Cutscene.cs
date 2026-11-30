using System.Collections;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

namespace PH2
{
    /// <summary>The yard scenes: arrival before the house (EscenaPatio) and the escape (EscenaSalida).</summary>
    public class PH2Cutscene : MonoBehaviour
    {
        bool ending;
        bool skip;
        Image fade;

        public static void Boot(bool isEnding)
        {
            PH2Cutscene c = new GameObject("PH2_Cutscene").AddComponent<PH2Cutscene>();
            c.ending = isEnding;
        }

        IEnumerator Start()
        {
            PH2Boot.HideOriginalUi();
            foreach (Camera cam in FindObjectsByType<Camera>(FindObjectsSortMode.None))
            {
                Animator a = cam.GetComponent<Animator>();
                if (a != null) a.enabled = true;
            }
            Canvas c = PH2UI.MakeCanvas("PH2_CutsceneCanvas", 8);
            Transform root = c.transform;
            fade = PH2UI.Img(root, "Fade", null, Color.black, Vector2.zero, Vector2.one, new Vector2(0.5f, 0.5f), Vector2.zero, Vector2.zero);
            Text big = PH2UI.Label(root, "Big", "", 72, TextAnchor.MiddleCenter, PH2UI.Blood, PH2Assets.TitleFont,
                                   new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, 120), new Vector2(1200, 140));
            Text body = PH2UI.Label(root, "Body", "", 30, TextAnchor.MiddleCenter, PH2UI.Bone, null,
                                    new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, -20), new Vector2(1050, 200));
            PH2UI.TextButton(root, "Skip", ending ? "MENU" : "SKIP", 32, new Vector2(1, 0), new Vector2(1, 0), new Vector2(1, 0),
                             new Vector2(-30, 30), new Vector2(210, 70), () => skip = true);

            AudioSource amb = gameObject.AddComponent<AudioSource>();
            amb.clip = PH2Assets.Clip(ending ? "Musica_Piano" : "Ambiente_Exterior");
            amb.loop = true;
            amb.volume = 0.6f;
            amb.Play();

            if (!ending)
            {
                big.text = PH2Settings.Title;
                body.text = "Manson's house, on the edge of town.\nThe missing girl is somewhere inside. Bring her home.";
            }
            else
            {
                big.text = "YOU SAVED HER";
                int d = PlayerPrefs.GetInt("ph2_last_win_day", 1);
                body.text = "You escaped on day " + d + " (" + PH2Settings.DifficultyNames[PH2Settings.Difficulty] + ").\nThe police are on their way to the house.";
            }
            yield return Fade(0.35f, 1.5f);
            float t = 0;
            float length = ending ? 10f : 7.5f;
            while (t < length && !skip)
            {
                t += Time.deltaTime;
                if (t > length - 2.5f) body.color = new Color(body.color.r, body.color.g, body.color.b, Mathf.Clamp01((length - t) / 1.5f));
                yield return null;
            }
            yield return Fade(1f, 0.8f);
            SceneManager.LoadScene(ending ? "EscenaMenu" : "EscenaJuego");
        }

        IEnumerator Fade(float to, float seconds)
        {
            float from = fade.color.a, t = 0;
            while (t < seconds)
            {
                t += Time.deltaTime;
                fade.color = new Color(0, 0, 0, Mathf.Lerp(from, to, t / seconds));
                yield return null;
            }
            fade.color = new Color(0, 0, 0, to);
        }
    }
}
