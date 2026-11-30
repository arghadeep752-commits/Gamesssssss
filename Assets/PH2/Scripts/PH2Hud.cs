using System;
using System.Collections;
using UnityEngine;
using UnityEngine.UI;

namespace PH2
{
    /// <summary>In-game touch HUD: joystick, look area, action buttons, messages, fades and end screens.</summary>
    public class PH2Hud : MonoBehaviour
    {
        public static PH2Hud Instance { get; private set; }

        public event Action OnUse, OnDrop, OnThrow, OnShoot, OnCrouch;

        Canvas canvas;
        RectTransform controls;
        PH2TouchStick stick;
        PH2TouchLook look;
        Button useBtn, dropBtn, throwBtn, shootBtn, crouchBtn;
        Text useHint, message, status, held, ammo, bigText;
        Image crosshair, fade, crouchIcon;
        GameObject pausePanel, endPanel;
        Text endTitle, endBody;
        Button endRetry, endMenu;
        float messageUntil;
        public bool Paused { get; private set; }

        public static PH2Hud Create()
        {
            GameObject go = new GameObject("PH2_Hud");
            return go.AddComponent<PH2Hud>();
        }

        void Awake()
        {
            Instance = this;
            canvas = PH2UI.MakeCanvas("PH2_HudCanvas", 10);
            canvas.transform.SetParent(transform, false);
            Transform root = canvas.transform;

            controls = PH2UI.Stretch(root, "Controls");

            // left half: joystick
            Image leftArea = PH2UI.Img(controls, "MoveArea", null, new Color(0, 0, 0, 0), new Vector2(0, 0), new Vector2(0.42f, 0.8f),
                                       new Vector2(0, 0), Vector2.zero, Vector2.zero, true);
            Image ring = PH2UI.Img(leftArea.transform, "Ring", PH2Assets.GetSprite("JoystickOutline"), new Color(1, 1, 1, 0.3f),
                                   Vector2.zero, Vector2.zero, new Vector2(0.5f, 0.5f), new Vector2(190, 170), new Vector2(210, 210));
            Image knob = PH2UI.Img(ring.transform, "Knob", PH2Assets.GetSprite("Joystick"), new Color(1, 1, 1, 0.75f),
                                   new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), Vector2.zero, new Vector2(95, 95));
            stick = leftArea.gameObject.AddComponent<PH2TouchStick>();
            stick.ring = ring.rectTransform;
            stick.knob = knob.rectTransform;

            // right side: look area (buttons are drawn on top of it)
            Image rightArea = PH2UI.Img(controls, "LookArea", null, new Color(0, 0, 0, 0), new Vector2(0.42f, 0), new Vector2(1, 0.88f),
                                        new Vector2(0, 0), Vector2.zero, Vector2.zero, true);
            look = rightArea.gameObject.AddComponent<PH2TouchLook>();

            Vector2 br = new Vector2(1, 0);
            useBtn = PH2UI.IconButton(controls, "Use", PH2Assets.GetSprite("Mano"), "USE", br, new Vector2(-150, 210), 150, () => Fire(OnUse));
            useHint = PH2UI.Label(useBtn.transform, "Hint", "", 22, TextAnchor.LowerCenter, PH2UI.Bone, null,
                                  new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(0.5f, 0f), new Vector2(0, 8), new Vector2(360, 60));
            dropBtn = PH2UI.IconButton(controls, "Drop", PH2Assets.GetSprite("DejarCaer"), "DROP", br, new Vector2(-305, 120), 110, () => Fire(OnDrop));
            throwBtn = PH2UI.IconButton(controls, "Throw", PH2Assets.GetSprite("Arrojar"), "THROW", br, new Vector2(-305, 250), 110, () => Fire(OnThrow));
            shootBtn = PH2UI.IconButton(controls, "Shoot", PH2Assets.GetSprite("Disparar"), "SHOOT", br, new Vector2(-150, 390), 125, () => Fire(OnShoot));
            crouchBtn = PH2UI.IconButton(controls, "Crouch", PH2Assets.GetSprite("HombreParado"), "CROUCH", br, new Vector2(-90, 75), 100, () => Fire(OnCrouch));
            crouchIcon = crouchBtn.transform.Find("Icon") != null ? crouchBtn.transform.Find("Icon").GetComponent<Image>() : null;
            PH2UI.IconButton(root, "Pause", PH2Assets.GetSprite("Configuracion"), "II", new Vector2(1, 1), new Vector2(-60, -60), 80, TogglePause);

            crosshair = PH2UI.Img(root, "Crosshair", PH2Assets.GetSprite("Joystick"), new Color(1, 1, 1, 0.6f), new Vector2(0.5f, 0.5f),
                                  new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), Vector2.zero, new Vector2(14, 14));

            status = PH2UI.Label(root, "Status", "", 26, TextAnchor.UpperLeft, PH2UI.Bone, PH2Assets.TitleFont,
                                 new Vector2(0, 1), new Vector2(0, 1), new Vector2(0, 1), new Vector2(28, -22), new Vector2(520, 90));
            held = PH2UI.Label(root, "Held", "", 24, TextAnchor.LowerCenter, PH2UI.Bone, null,
                               new Vector2(0.5f, 0), new Vector2(0.5f, 0), new Vector2(0.5f, 0), new Vector2(0, 20), new Vector2(600, 40));
            ammo = PH2UI.Label(root, "Ammo", "", 22, TextAnchor.UpperLeft, PH2UI.Bone, null,
                               new Vector2(0, 1), new Vector2(0, 1), new Vector2(0, 1), new Vector2(28, -112), new Vector2(520, 40));
            message = PH2UI.Label(root, "Message", "", 30, TextAnchor.MiddleCenter, PH2UI.Bone, null,
                                  new Vector2(0.5f, 1), new Vector2(0.5f, 1), new Vector2(0.5f, 1), new Vector2(0, -95), new Vector2(980, 120));
            bigText = PH2UI.Label(root, "Big", "", 78, TextAnchor.MiddleCenter, PH2UI.Blood, PH2Assets.TitleFont,
                                  new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, 60), new Vector2(1200, 160));

            fade = PH2UI.Img(root, "Fade", null, new Color(0, 0, 0, 1), Vector2.zero, Vector2.one, new Vector2(0.5f, 0.5f),
                             Vector2.zero, Vector2.zero, false);
            BuildPause(root);
            BuildEnd(root);
            SetUse(false, "");
            SetHeld("", false, false);
        }

        void Fire(Action a)
        {
            if (Paused) return;
            if (a != null) a();
        }

        void BuildPause(Transform root)
        {
            pausePanel = PH2UI.Img(root, "Pause", null, PH2UI.Panel, Vector2.zero, Vector2.one, new Vector2(0.5f, 0.5f),
                                   Vector2.zero, Vector2.zero, true).gameObject;
            PH2UI.Label(pausePanel.transform, "Title", "PAUSED", 70, TextAnchor.MiddleCenter, PH2UI.Blood, PH2Assets.TitleFont,
                        new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, 210), new Vector2(800, 110));
            PH2UI.TextButton(pausePanel.transform, "Resume", "RESUME", 40, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f),
                             new Vector2(0.5f, 0.5f), new Vector2(0, 80), new Vector2(380, 84), TogglePause);
            PH2UI.Label(pausePanel.transform, "SensLabel", "LOOK SENSITIVITY", 24, TextAnchor.MiddleCenter, PH2UI.Bone, null,
                        new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, -10), new Vector2(500, 40));
            Slider s = BuildSlider(pausePanel.transform, new Vector2(0, -55));
            s.minValue = 0.3f;
            s.maxValue = 2.5f;
            s.value = PH2Settings.Sensitivity;
            s.onValueChanged.AddListener(v => PH2Settings.Sensitivity = v);
            PH2UI.TextButton(pausePanel.transform, "Menu", "MAIN MENU", 36, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f),
                             new Vector2(0.5f, 0.5f), new Vector2(0, -150), new Vector2(380, 80), () =>
                             {
                                 Time.timeScale = 1f;
                                 UnityEngine.SceneManagement.SceneManager.LoadScene("EscenaMenu");
                             });
            pausePanel.SetActive(false);
        }

        Slider BuildSlider(Transform parent, Vector2 pos)
        {
            RectTransform rt = PH2UI.Rect(parent, "Slider", new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), pos, new Vector2(460, 36));
            Image bg = rt.gameObject.AddComponent<Image>();
            bg.color = new Color(1, 1, 1, 0.15f);
            RectTransform fillArea = PH2UI.Stretch(rt, "FillArea");
            Image fill = PH2UI.Img(fillArea, "Fill", null, PH2UI.Blood, Vector2.zero, new Vector2(0, 1), new Vector2(0, 0.5f), Vector2.zero, Vector2.zero);
            RectTransform handleArea = PH2UI.Stretch(rt, "HandleArea");
            Image handle = PH2UI.Img(handleArea, "Handle", null, PH2UI.Bone, new Vector2(0, 0), new Vector2(0, 1), new Vector2(0.5f, 0.5f), Vector2.zero, new Vector2(30, 10), true);
            Slider s = rt.gameObject.AddComponent<Slider>();
            s.fillRect = fill.rectTransform;
            s.handleRect = handle.rectTransform;
            s.targetGraphic = handle;
            s.direction = Slider.Direction.LeftToRight;
            return s;
        }

        void BuildEnd(Transform root)
        {
            endPanel = PH2UI.Img(root, "End", null, new Color(0, 0, 0, 0.82f), Vector2.zero, Vector2.one, new Vector2(0.5f, 0.5f),
                                 Vector2.zero, Vector2.zero, true).gameObject;
            endTitle = PH2UI.Label(endPanel.transform, "Title", "", 90, TextAnchor.MiddleCenter, PH2UI.Blood, PH2Assets.TitleFont,
                                   new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, 200), new Vector2(1200, 140));
            endBody = PH2UI.Label(endPanel.transform, "Body", "", 30, TextAnchor.MiddleCenter, PH2UI.Bone, null,
                                  new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, 70), new Vector2(1000, 120));
            endRetry = PH2UI.TextButton(endPanel.transform, "Retry", "PLAY AGAIN", 38, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f),
                                        new Vector2(0.5f, 0.5f), new Vector2(0, -60), new Vector2(420, 84), null);
            endMenu = PH2UI.TextButton(endPanel.transform, "Menu", "MAIN MENU", 38, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f),
                                       new Vector2(0.5f, 0.5f), new Vector2(0, -165), new Vector2(420, 84), null);
            endPanel.SetActive(false);
        }

        public void TogglePause()
        {
            if (endPanel.activeSelf) return;
            Paused = !Paused;
            pausePanel.SetActive(Paused);
            Time.timeScale = Paused ? 0f : 1f;
            AudioListener.pause = Paused;
        }

        // ------------------------------------------------------------------------- input
        public Vector2 Move
        {
            get
            {
                Vector2 v = stick != null ? stick.Value : Vector2.zero;
#if UNITY_EDITOR || UNITY_STANDALONE
                Vector2 k = new Vector2((Input.GetKey(KeyCode.D) ? 1 : 0) - (Input.GetKey(KeyCode.A) ? 1 : 0),
                                        (Input.GetKey(KeyCode.W) ? 1 : 0) - (Input.GetKey(KeyCode.S) ? 1 : 0));
                if (k.sqrMagnitude > 0) v = k.normalized;
#endif
                return v;
            }
        }

        public Vector2 ConsumeLook()
        {
            Vector2 d = look != null ? look.Consume() : Vector2.zero;
#if UNITY_EDITOR || UNITY_STANDALONE
            if (Input.GetMouseButton(1)) d += new Vector2(Input.GetAxis("Mouse X"), Input.GetAxis("Mouse Y")) * 12f;
            if (Input.GetKeyDown(KeyCode.E)) Fire(OnUse);
            if (Input.GetKeyDown(KeyCode.Q)) Fire(OnDrop);
            if (Input.GetKeyDown(KeyCode.F)) Fire(OnThrow);
            if (Input.GetKeyDown(KeyCode.Space)) Fire(OnShoot);
            if (Input.GetKeyDown(KeyCode.C)) Fire(OnCrouch);
#endif
            return d;
        }

        public void SetControlsVisible(bool on)
        {
            controls.gameObject.SetActive(on);
            crosshair.gameObject.SetActive(on);
        }

        // ------------------------------------------------------------------------- state display
        public void SetUse(bool on, string hint)
        {
            useBtn.gameObject.SetActive(on);
            useHint.text = hint ?? "";
            crosshair.color = on ? new Color(1f, 0.25f, 0.2f, 0.95f) : new Color(1, 1, 1, 0.6f);
            crosshair.rectTransform.sizeDelta = on ? new Vector2(22, 22) : new Vector2(14, 14);
        }

        public void SetHeld(string name, bool canThrow, bool canDrop)
        {
            held.text = string.IsNullOrEmpty(name) ? "" : name;
            throwBtn.gameObject.SetActive(canThrow);
            dropBtn.gameObject.SetActive(canDrop);
        }

        public void SetShoot(bool on, string label)
        {
            shootBtn.gameObject.SetActive(on);
            ammo.text = label ?? "";
        }

        public void SetAmmoText(string t)
        {
            ammo.text = t ?? "";
        }

        public void SetCrouch(bool crouching)
        {
            if (crouchIcon != null) crouchIcon.sprite = PH2Assets.GetSprite(crouching ? "HombreAgachado" : "HombreParado");
        }

        public void SetCrouchVisible(bool on)
        {
            crouchBtn.gameObject.SetActive(on);
        }

        public void SetStatus(string s)
        {
            status.text = s;
        }

        public void Message(string text, float seconds = 3.5f)
        {
            message.text = text;
            messageUntil = Time.unscaledTime + seconds;
        }

        public void Big(string text)
        {
            bigText.text = text;
        }

        void Update()
        {
            if (message.text.Length > 0 && Time.unscaledTime > messageUntil) message.text = "";
        }

        public IEnumerator Fade(float to, float seconds)
        {
            fade.raycastTarget = true;
            float from = fade.color.a;
            float t = 0;
            while (t < seconds)
            {
                t += Time.unscaledDeltaTime;
                fade.color = new Color(0, 0, 0, Mathf.Lerp(from, to, Mathf.Clamp01(t / seconds)));
                yield return null;
            }
            fade.color = new Color(0, 0, 0, to);
            fade.raycastTarget = to > 0.5f;
        }

        public void SetFade(float a)
        {
            fade.color = new Color(0, 0, 0, a);
            fade.raycastTarget = a > 0.5f;
        }

        public void ShowEnd(string title, string body, string retryLabel, Action retry, Action menu)
        {
            SetControlsVisible(false);
            endPanel.SetActive(true);
            endTitle.text = title;
            endBody.text = body;
            endRetry.GetComponentInChildren<Text>().text = retryLabel;
            endRetry.onClick.RemoveAllListeners();
            endMenu.onClick.RemoveAllListeners();
            endRetry.onClick.AddListener(() => { if (retry != null) retry(); });
            endMenu.onClick.AddListener(() => { if (menu != null) menu(); });
        }
    }
}
