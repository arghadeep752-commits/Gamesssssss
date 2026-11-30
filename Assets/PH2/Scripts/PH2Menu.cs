using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

namespace PH2
{
    /// <summary>Main menu over the original masked-killer backdrop: title, play, difficulty, quit.</summary>
    public class PH2Menu : MonoBehaviour
    {
        Text diffName, diffInfo;
        static readonly string[] diffText =
        {
            "3 locks  -  he is slow  -  quiet floors  -  5 days",
            "4 locks  -  he walks fast  -  creaky floors  -  5 days",
            "5 locks  -  he runs fast  -  creaky floors  -  4 days",
            "6 locks  -  he is relentless  -  creaky floors  -  3 days",
        };

        public static void Boot()
        {
            new GameObject("PH2_Menu").AddComponent<PH2Menu>();
        }

        void Start()
        {
            PH2Boot.HideOriginalUi();
            Canvas c = PH2UI.MakeCanvas("PH2_MenuCanvas", 5);
            Transform root = c.transform;

            // darken the edges so the text reads over the 3D backdrop
            PH2UI.Img(root, "ShadeLeft", null, new Color(0, 0, 0, 0.55f), new Vector2(0, 0), new Vector2(0.48f, 1), new Vector2(0, 0.5f), Vector2.zero, Vector2.zero);

            Texture2D title = PH2Assets.GetTexture("title");
            if (title != null)
            {
                Sprite s = Sprite.Create(title, new Rect(0, 0, title.width, title.height), new Vector2(0.5f, 0.5f));
                Image im = PH2UI.Img(root, "Title", s, Color.white, new Vector2(0.24f, 1), new Vector2(0.24f, 1), new Vector2(0.5f, 1),
                                     new Vector2(0, -40), new Vector2(560, 168));
                im.preserveAspect = true;
            }
            else
            {
                PH2UI.Label(root, "Title", PH2Settings.Title, 64, TextAnchor.MiddleCenter, PH2UI.Bone, PH2Assets.TitleFont,
                            new Vector2(0.24f, 1), new Vector2(0.24f, 1), new Vector2(0.5f, 1), new Vector2(0, -40), new Vector2(600, 160));
            }

            Vector2 col = new Vector2(0.24f, 0.5f);
            PH2UI.TextButton(root, "Play", "PLAY", 56, col, col, new Vector2(0.5f, 0.5f), new Vector2(0, 40), new Vector2(420, 100), Play);

            PH2UI.TextButton(root, "Prev", "<", 48, col, col, new Vector2(0.5f, 0.5f), new Vector2(-170, -85), new Vector2(76, 76), () => Change(-1), PH2Assets.TextFont);
            PH2UI.TextButton(root, "Next", ">", 48, col, col, new Vector2(0.5f, 0.5f), new Vector2(170, -85), new Vector2(76, 76), () => Change(1), PH2Assets.TextFont);
            diffName = PH2UI.Label(root, "Difficulty", "", 44, TextAnchor.MiddleCenter, PH2UI.Blood, PH2Assets.TitleFont, col, col,
                                   new Vector2(0.5f, 0.5f), new Vector2(0, -85), new Vector2(260, 80));
            diffInfo = PH2UI.Label(root, "DifficultyInfo", "", 22, TextAnchor.MiddleCenter, PH2UI.Bone, null, col, col,
                                   new Vector2(0.5f, 0.5f), new Vector2(0, -145), new Vector2(560, 40));
            PH2UI.TextButton(root, "Quit", "QUIT", 40, col, col, new Vector2(0.5f, 0.5f), new Vector2(0, -235), new Vector2(300, 78), Application.Quit);

            int last = PlayerPrefs.GetInt("ph2_last_win_difficulty", -1);
            string footer = "PSYCHOPATH HUNT 2  -  v2.0";
            if (last >= 0) footer += "      Last escape: " + PH2Settings.DifficultyNames[last];
            PH2UI.Label(root, "Footer", footer + "\nBased on Butcher's Madness by Paul Cornel (original game and assets)", 18,
                        TextAnchor.LowerLeft, new Color(1, 1, 1, 0.55f), null, new Vector2(0, 0), new Vector2(0, 0), new Vector2(0, 0),
                        new Vector2(24, 16), new Vector2(900, 60));
            Refresh();

            AudioSource music = gameObject.AddComponent<AudioSource>();
            music.clip = PH2Assets.Clip("Musica_Menu");
            music.loop = true;
            music.volume = 0.5f;
            music.Play();
        }

        void Change(int d)
        {
            PH2Settings.Difficulty = (PH2Settings.Difficulty + d + 4) % 4;
            Refresh();
        }

        void Refresh()
        {
            diffName.text = PH2Settings.DifficultyNames[PH2Settings.Difficulty];
            diffInfo.text = diffText[PH2Settings.Difficulty];
        }

        void Play()
        {
            SceneManager.LoadScene("EscenaPatio");
        }
    }
}
