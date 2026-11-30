using UnityEngine;
using UnityEngine.SceneManagement;

namespace PH2
{
    /// <summary>Starts the right controller for each original scene (menu, intro yard, house, ending).</summary>
    public static class PH2Boot
    {
        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        static void Init()
        {
            Application.targetFrameRate = 60;
            QualitySettings.vSyncCount = 0;
            Screen.sleepTimeout = SleepTimeout.NeverSleep;
            Screen.autorotateToPortrait = false;
            Screen.autorotateToPortraitUpsideDown = false;
            Screen.autorotateToLandscapeLeft = true;
            Screen.autorotateToLandscapeRight = true;
            Screen.orientation = ScreenOrientation.AutoRotation;
            SceneManager.sceneLoaded += OnLoaded;
            OnLoaded(SceneManager.GetActiveScene(), LoadSceneMode.Single);
#if PH2_TEST
            PH2AutoTest.Boot();
#endif
        }

        static void OnLoaded(Scene scene, LoadSceneMode mode)
        {
            Time.timeScale = 1f;
            AudioListener.pause = false;
            switch (scene.name)
            {
                case "EscenaMenu": PH2Menu.Boot(); break;
                case "EscenaPatio": PH2Cutscene.Boot(false); break;
                case "EscenaJuego": PH2Game.Boot(); break;
                case "EscenaSalida": PH2Cutscene.Boot(true); break;
            }
        }

        /// <summary>Turns off the original UI canvases and ad objects of a scene.</summary>
        public static void HideOriginalUi()
        {
            foreach (GameObject g in PH2Find.Roots())
            {
                if (g.name == "Canvas" || g.name == "Interstitial" || g.name == "Bannerads" || g.name == "Publicidad" ||
                    g.name == "EventSystem" || g.name.StartsWith("Canvas"))
                    g.SetActive(false);
            }
        }
    }
}
