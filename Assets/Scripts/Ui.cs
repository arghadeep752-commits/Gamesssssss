using System;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace EvilVlogger
{
    /// <summary>The look of the interface: a stream overlay. Off-black, warm white, tally red, one mustard accent.
    /// No gradients, no glow, no outlines. The canvas is 720 units high; positions are from the top left.</summary>
    public static class Ui
    {
        public static Font title, text, bold, mono;
        public static readonly Color Black = new Color(0.055f, 0.05f, 0.047f), White = new Color(0.94f, 0.91f, 0.84f), Dim = new Color(0.94f, 0.91f, 0.84f, 0.55f),
                                     Red = new Color(0.84f, 0.13f, 0.1f), Mustard = new Color(0.89f, 0.65f, 0.17f);
        static Sprite disc, ring;

        public static void Load()
        {
            title = Resources.Load<Font>("Fonts/Anton-Regular");
            text = Resources.Load<Font>("Fonts/Rajdhani-SemiBold");
            bold = Resources.Load<Font>("Fonts/Rajdhani-Bold");
            mono = Resources.Load<Font>("Fonts/ShareTechMono-Regular");
        }

        public static Sprite Disc { get { return disc != null ? disc : disc = Round(0f); } }
        public static Sprite Ring { get { return ring != null ? ring : ring = Round(0.93f); } }

        static Sprite Round(float hole)
        {
            const int n = 256;
            var t = new Texture2D(n, n, TextureFormat.RGBA32, true);
            var px = new Color32[n * n];
            for (int i = 0; i < px.Length; i++)
            {
                float d = new Vector2(i % n - n / 2f + 0.5f, i / n - n / 2f + 0.5f).magnitude, r = n / 2f - 2f;
                px[i] = new Color32(255, 255, 255, (byte)(255f * Mathf.Clamp01(r - d + 0.5f) * (hole > 0f ? Mathf.Clamp01(d - r * hole + 0.5f) : 1f)));
            }
            t.SetPixels32(px);
            t.Apply(true);
            return Sprite.Create(t, new Rect(0, 0, n, n), new Vector2(0.5f, 0.5f), 100f);
        }

        public static Canvas Canvas(string name)
        {
            var go = new GameObject(name);
            var c = go.AddComponent<Canvas>();
            c.renderMode = RenderMode.ScreenSpaceOverlay;
            var s = go.AddComponent<CanvasScaler>();
            s.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            s.referenceResolution = new Vector2(1280f, 720f);
            s.matchWidthOrHeight = 1f;
            go.AddComponent<GraphicRaycaster>();
            if (EventSystem.current == null)
            {
                var e = new GameObject("Events");
                e.AddComponent<EventSystem>();
                e.AddComponent<StandaloneInputModule>();
            }
            return c;
        }

        public static RectTransform Node(Transform p, string name)
        {
            var rt = (RectTransform)new GameObject(name, typeof(RectTransform)).transform;
            rt.SetParent(p, false);
            rt.anchorMin = Vector2.zero; rt.anchorMax = Vector2.one;
            rt.offsetMin = rt.offsetMax = Vector2.zero;
            return rt;
        }

        /// <summary>ax, ay: which part of the screen it hangs on (0..1, from the top left); x, y: offset from there.</summary>
        public static T Put<T>(T c, float ax, float ay, float x, float y, float w, float h) where T : Component
        {
            var rt = (RectTransform)c.transform;
            rt.anchorMin = rt.anchorMax = rt.pivot = new Vector2(ax, 1f - ay);
            rt.anchoredPosition = new Vector2(x, -y);
            rt.sizeDelta = new Vector2(w, h);
            return c;
        }

        public static Image Block(Transform p, Color c, Sprite s = null)
        {
            var i = Node(p, "Block").gameObject.AddComponent<Image>();
            i.color = c; i.sprite = s; i.raycastTarget = false;
            return i;
        }

        public static Text Say(Transform p, string s, Font f, int size, Color c, TextAnchor a = TextAnchor.UpperLeft)
        {
            var t = Node(p, "Text").gameObject.AddComponent<Text>();
            t.font = f; t.fontSize = size; t.color = c; t.alignment = a; t.text = s;
            t.raycastTarget = false; t.horizontalOverflow = HorizontalWrapMode.Wrap; t.verticalOverflow = VerticalWrapMode.Overflow;
            t.lineSpacing = 0.92f;
            return t;
        }

        /// <summary>A plain text button. The chosen one (main) sits on a red block.</summary>
        public static Button Press(Transform p, string s, int size, Action go, bool main = false, TextAnchor a = TextAnchor.MiddleLeft)
        {
            var i = Block(p, main ? Red : new Color(Black.r, Black.g, Black.b, 0.72f));
            i.raycastTarget = true;
            var b = i.gameObject.AddComponent<Button>();
            ColorBlock cb = b.colors;
            cb.highlightedColor = cb.selectedColor = Color.white; cb.pressedColor = new Color(0.6f, 0.6f, 0.6f); cb.fadeDuration = 0.04f;
            b.colors = cb;
            b.navigation = new Navigation { mode = Navigation.Mode.None };
            Text t = Say(i.transform, s, bold, size, White, a);
            t.rectTransform.offsetMin = new Vector2(a == TextAnchor.MiddleLeft ? 18f : 4f, 0f);
            t.rectTransform.offsetMax = new Vector2(-4f, 0f);
            b.onClick.AddListener(() => go());
            return b;
        }

        public static Slider Slide(Transform p, float v, float lo, float hi, Action<float> set)
        {
            RectTransform rt = Node(p, "Slider");
            var hit = rt.gameObject.AddComponent<Image>();
            hit.color = Color.clear;
            RectTransform tr = Block(rt, new Color(White.r, White.g, White.b, 0.25f)).rectTransform;
            tr.anchorMin = new Vector2(0f, 0.5f); tr.anchorMax = new Vector2(1f, 0.5f); tr.sizeDelta = new Vector2(0f, 4f);
            RectTransform fa = Node(rt, "Fill");
            fa.anchorMin = new Vector2(0f, 0.5f); fa.anchorMax = new Vector2(1f, 0.5f); fa.sizeDelta = new Vector2(0f, 4f);
            Image fill = Block(fa, Mustard), knob = Block(Node(rt, "Knob area"), White, Disc);
            var s = rt.gameObject.AddComponent<Slider>();
            s.fillRect = fill.rectTransform; s.handleRect = knob.rectTransform; s.targetGraphic = knob;
            fill.rectTransform.sizeDelta = Vector2.zero;
            knob.rectTransform.sizeDelta = new Vector2(34f, -22f);
            s.minValue = lo; s.maxValue = hi; s.value = v;
            s.onValueChanged.AddListener(x => set(x));
            return s;
        }
    }
}
