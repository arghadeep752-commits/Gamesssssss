using System;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace PH2
{
    /// <summary>Small helpers to build uGUI from code (no prefabs needed).</summary>
    public static class PH2UI
    {
        public static readonly Color Blood = new Color(0.62f, 0.05f, 0.05f, 1f);
        public static readonly Color Bone = new Color(0.93f, 0.9f, 0.82f, 1f);
        public static readonly Color Panel = new Color(0f, 0f, 0f, 0.72f);

        public static Canvas MakeCanvas(string name, int order)
        {
            GameObject go = new GameObject(name);
            Canvas c = go.AddComponent<Canvas>();
            c.renderMode = RenderMode.ScreenSpaceOverlay;
            c.sortingOrder = order;
            CanvasScaler s = go.AddComponent<CanvasScaler>();
            s.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            s.referenceResolution = new Vector2(1280, 720);
            s.matchWidthOrHeight = 0.6f;
            go.AddComponent<GraphicRaycaster>();
            EnsureEventSystem();
            return c;
        }

        public static void EnsureEventSystem()
        {
            if (EventSystem.current != null && EventSystem.current.isActiveAndEnabled) return;
            EventSystem es = UnityEngine.Object.FindFirstObjectByType<EventSystem>();
            if (es != null && es.isActiveAndEnabled && es.GetComponent<BaseInputModule>() != null) return;
            GameObject go = new GameObject("PH2_EventSystem");
            go.AddComponent<EventSystem>();
            go.AddComponent<StandaloneInputModule>();
        }

        public static RectTransform Rect(Transform parent, string name, Vector2 aMin, Vector2 aMax, Vector2 pivot,
                                         Vector2 pos, Vector2 size)
        {
            GameObject go = new GameObject(name, typeof(RectTransform));
            RectTransform rt = (RectTransform)go.transform;
            rt.SetParent(parent, false);
            rt.anchorMin = aMin;
            rt.anchorMax = aMax;
            rt.pivot = pivot;
            rt.anchoredPosition = pos;
            rt.sizeDelta = size;
            return rt;
        }

        public static RectTransform Stretch(Transform parent, string name)
        {
            RectTransform rt = Rect(parent, name, Vector2.zero, Vector2.one, new Vector2(0.5f, 0.5f), Vector2.zero, Vector2.zero);
            return rt;
        }

        public static Image Img(Transform parent, string name, Sprite sprite, Color color, Vector2 aMin, Vector2 aMax,
                                Vector2 pivot, Vector2 pos, Vector2 size, bool raycast = false)
        {
            RectTransform rt = Rect(parent, name, aMin, aMax, pivot, pos, size);
            Image im = rt.gameObject.AddComponent<Image>();
            im.sprite = sprite;
            im.color = color;
            im.preserveAspect = sprite != null;
            im.raycastTarget = raycast;
            return im;
        }

        public static Text Label(Transform parent, string name, string text, int size, TextAnchor anchor, Color color,
                                 Font font, Vector2 aMin, Vector2 aMax, Vector2 pivot, Vector2 pos, Vector2 box)
        {
            RectTransform rt = Rect(parent, name, aMin, aMax, pivot, pos, box);
            Text t = rt.gameObject.AddComponent<Text>();
            t.font = font != null ? font : PH2Assets.TextFont;
            t.text = text;
            t.fontSize = size;
            t.alignment = anchor;
            t.color = color;
            t.raycastTarget = false;
            t.horizontalOverflow = HorizontalWrapMode.Wrap;
            t.verticalOverflow = VerticalWrapMode.Overflow;
            Shadow sh = rt.gameObject.AddComponent<Shadow>();
            sh.effectColor = new Color(0, 0, 0, 0.85f);
            sh.effectDistance = new Vector2(2, -2);
            return t;
        }

        /// <summary>A text button with a dark plate and a red outline.</summary>
        public static Button TextButton(Transform parent, string name, string label, int fontSize, Vector2 aMin, Vector2 aMax,
                                        Vector2 pivot, Vector2 pos, Vector2 size, Action onClick, Font font = null)
        {
            RectTransform rt = Rect(parent, name, aMin, aMax, pivot, pos, size);
            Image bg = rt.gameObject.AddComponent<Image>();
            bg.color = new Color(0.05f, 0.03f, 0.03f, 0.82f);
            Outline o = rt.gameObject.AddComponent<Outline>();
            o.effectColor = new Color(0.55f, 0.04f, 0.04f, 0.9f);
            o.effectDistance = new Vector2(2, -2);
            Button b = rt.gameObject.AddComponent<Button>();
            ColorBlock cb = b.colors;
            cb.highlightedColor = new Color(0.3f, 0.05f, 0.05f, 1f);
            cb.pressedColor = new Color(0.55f, 0.06f, 0.06f, 1f);
            cb.selectedColor = cb.normalColor;
            b.colors = cb;
            b.targetGraphic = bg;
            Text t = Label(rt, "Label", label, fontSize, TextAnchor.MiddleCenter, Bone, font != null ? font : PH2Assets.TitleFont,
                           Vector2.zero, Vector2.one, new Vector2(0.5f, 0.5f), Vector2.zero, Vector2.zero);
            t.horizontalOverflow = HorizontalWrapMode.Overflow;
            if (onClick != null) b.onClick.AddListener(() => { PH2Audio.Play2D("Seleccionar", 0.7f); onClick(); });
            return b;
        }

        /// <summary>A round icon button for the touch HUD.</summary>
        public static Button IconButton(Transform parent, string name, Sprite icon, string fallback, Vector2 anchor, Vector2 pos,
                                        float size, Action onClick)
        {
            RectTransform rt = Rect(parent, name, anchor, anchor, new Vector2(0.5f, 0.5f), pos, new Vector2(size, size));
            Image bg = rt.gameObject.AddComponent<Image>();
            bg.sprite = PH2Assets.GetSprite("Joystick");
            bg.color = new Color(0f, 0f, 0f, 0.45f);
            Button b = rt.gameObject.AddComponent<Button>();
            b.targetGraphic = bg;
            ColorBlock cb = b.colors;
            cb.pressedColor = new Color(0.7f, 0.15f, 0.15f, 1f);
            b.colors = cb;
            if (icon != null)
            {
                Image im = Img(rt, "Icon", icon, Color.white, Vector2.zero, Vector2.one, new Vector2(0.5f, 0.5f), Vector2.zero,
                               new Vector2(-size * 0.32f, -size * 0.32f));
                im.raycastTarget = false;
            }
            else
            {
                Label(rt, "Label", fallback, (int)(size * 0.22f), TextAnchor.MiddleCenter, Bone, PH2Assets.TitleFont,
                      Vector2.zero, Vector2.one, new Vector2(0.5f, 0.5f), Vector2.zero, Vector2.zero);
            }
            if (onClick != null) b.onClick.AddListener(() => onClick());
            return b;
        }
    }

    /// <summary>Floating joystick: appears where the left thumb touches.</summary>
    public class PH2TouchStick : MonoBehaviour, IPointerDownHandler, IDragHandler, IPointerUpHandler
    {
        public RectTransform ring, knob;
        public float radius = 90f;
        public Vector2 Value { get; private set; }
        int pointer = -1;
        Vector2 home;
        Canvas canvas;

        void Start()
        {
            canvas = GetComponentInParent<Canvas>();
            home = ring.anchoredPosition;
        }

        Vector2 Local(PointerEventData e)
        {
            Vector2 p;
            RectTransformUtility.ScreenPointToLocalPointInRectangle((RectTransform)ring.parent, e.position, e.pressEventCamera, out p);
            return p;
        }

        public void OnPointerDown(PointerEventData e)
        {
            if (pointer != -1) return;
            pointer = e.pointerId;
            ring.anchoredPosition = Local(e);
            knob.anchoredPosition = Vector2.zero;
            ring.GetComponent<Image>().color = new Color(1, 1, 1, 0.55f);
            OnDrag(e);
        }

        public void OnDrag(PointerEventData e)
        {
            if (e.pointerId != pointer) return;
            Vector2 d = Local(e) - ring.anchoredPosition;
            Vector2 c = Vector2.ClampMagnitude(d, radius);
            knob.anchoredPosition = c;
            Value = c / radius;
        }

        public void OnPointerUp(PointerEventData e)
        {
            if (e.pointerId != pointer) return;
            pointer = -1;
            Value = Vector2.zero;
            knob.anchoredPosition = Vector2.zero;
            ring.anchoredPosition = home;
            ring.GetComponent<Image>().color = new Color(1, 1, 1, 0.3f);
        }

        void OnDisable()
        {
            pointer = -1;
            Value = Vector2.zero;
        }
    }

    /// <summary>Right-side drag area that turns the camera.</summary>
    public class PH2TouchLook : MonoBehaviour, IPointerDownHandler, IDragHandler, IPointerUpHandler
    {
        Vector2 delta;
        int pointer = -1;

        public Vector2 Consume()
        {
            Vector2 d = delta;
            delta = Vector2.zero;
            return d;
        }

        public void OnPointerDown(PointerEventData e)
        {
            if (pointer == -1) pointer = e.pointerId;
        }

        public void OnDrag(PointerEventData e)
        {
            if (e.pointerId != pointer) return;
            delta += e.delta;
        }

        public void OnPointerUp(PointerEventData e)
        {
            if (e.pointerId == pointer) pointer = -1;
        }

        void OnDisable()
        {
            pointer = -1;
            delta = Vector2.zero;
        }
    }
}
