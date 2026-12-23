using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

namespace EvilVlogger
{
    /// <summary>What you see while you play: the stream's overlay (LIVE, viewers, chat) and the touch controls.
    /// Left thumb walks, right thumb looks. One round button does whatever is in front of you and says what.</summary>
    public class Hud : MonoBehaviour
    {
        public Vector2 move, look;                    // read by the player: walking (y down) and turning (pixels, y up)
        public Action onUse, onCrouch, onPause;
        public Func<bool> onHold;                     // true while the use button is held down
        public bool useHeld;

        RectTransform root;
        Image joyRing, joyKnob, use, useFill, crouch, live, dot, shade, frame;
        Text verb, thing, crouchText, liveText, viewers, chat, msg, locks, sub, pause;
        readonly List<KeyValuePair<string, float>> lines = new List<KeyValuePair<string, float>>();
        int joy = -1, eye = -1, press = -1;
        Vector2 joyAt, joyTo;
        float msgT, subT;
        bool canUse;
        const float R = 74f;

        public static Hud Create(Transform canvas)
        {
            var h = Ui.Node(canvas, "Hud").gameObject.AddComponent<Hud>();
            h.root = (RectTransform)h.transform;
            h.Build();
            return h;
        }

        void Build()
        {
            shade = Ui.Block(root, new Color(0.02f, 0.02f, 0.02f, 0f));
            frame = Ui.Block(root, Color.clear);
            live = Ui.Put(Ui.Block(root, Ui.Red), 0f, 0f, 36f, 30f, 66f, 30f);
            liveText = Ui.Say(live.transform, "LIVE", Ui.bold, 22, Ui.White, TextAnchor.MiddleCenter);
            viewers = Ui.Put(Ui.Say(root, "", Ui.bold, 24, Ui.White, TextAnchor.MiddleLeft), 0f, 0f, 114f, 30f, 300f, 30f);
            // (every line over the picture carries a soft dark edge, see Edge)
            chat = Ui.Put(Ui.Say(root, "", Ui.text, 21, Ui.White, TextAnchor.UpperLeft), 0f, 0f, 36f, 74f, 380f, 120f);
            locks = Ui.Put(Ui.Say(root, "", Ui.text, 21, Ui.Dim, TextAnchor.UpperRight), 1f, 0f, -108f, 28f, 420f, 90f);
            pause = Ui.Put(Ui.Say(root, "II", Ui.bold, 34, Ui.White, TextAnchor.MiddleCenter), 1f, 0f, -30f, 20f, 60f, 50f);
            joyRing = Ui.Block(root, new Color(1f, 1f, 1f, 0.2f), Ui.Ring);
            joyKnob = Ui.Block(root, new Color(1f, 1f, 1f, 0.34f), Ui.Disc);
            use = Ui.Put(Ui.Block(root, new Color(Ui.White.r, Ui.White.g, Ui.White.b, 0.92f), Ui.Disc), 1f, 1f, -56f, -150f, 138f, 138f);
            useFill = Ui.Put(Ui.Block(root, Ui.Red, Ui.Disc), 1f, 1f, -56f, -150f, 138f, 138f);
            useFill.type = Image.Type.Filled;
            useFill.fillMethod = Image.FillMethod.Radial360;
            useFill.fillOrigin = 2;
            verb = Ui.Put(Ui.Say(root, "", Ui.bold, 27, Ui.Black, TextAnchor.MiddleCenter), 1f, 1f, -56f, -150f, 138f, 138f);
            crouch = Ui.Put(Ui.Block(root, new Color(Ui.Black.r, Ui.Black.g, Ui.Black.b, 0.5f), Ui.Disc), 1f, 1f, -212f, -46f, 96f, 96f);
            crouchText = Ui.Say(crouch.transform, "DUCK", Ui.bold, 21, Ui.White, TextAnchor.MiddleCenter);
            dot = Ui.Put(Ui.Block(root, new Color(1f, 1f, 1f, 0.5f), Ui.Disc), 0.5f, 0.5f, 0f, 0f, 6f, 6f);
            thing = Ui.Put(Ui.Say(root, "", Ui.text, 27, Ui.White, TextAnchor.MiddleCenter), 0.5f, 0.5f, 0f, 58f, 600f, 40f);
            msg = Ui.Put(Ui.Say(root, "", Ui.text, 27, Ui.White, TextAnchor.MiddleCenter), 0.5f, 1f, 0f, -120f, 640f, 70f);
            sub = Ui.Put(Ui.Say(root, "", Ui.text, 25, Ui.Mustard, TextAnchor.LowerCenter), 0.5f, 1f, 0f, -40f, 700f, 60f);
            foreach (Text t in new[] { viewers, chat, locks, pause, thing, msg, sub }) Edge(t);
        }

        static void Edge(Text t) { var s = t.gameObject.AddComponent<Shadow>(); s.effectColor = new Color(0.03f, 0.025f, 0.02f, 0.85f); s.effectDistance = new Vector2(1.4f, -1.4f); var o = t.gameObject.AddComponent<Outline>(); o.effectColor = new Color(0.03f, 0.025f, 0.02f, 0.45f); o.effectDistance = new Vector2(1f, 1f); }

        float W { get { return root.rect.width; } }
        Vector2 Home { get { return new Vector2(188f, 720f - 176f); } }
        static Vector2 ToUi(Vector2 p) { float k = 720f / Mathf.Max(Screen.height, 1); return new Vector2(p.x * k, (Screen.height - p.y) * k); }
        bool Near(Vector2 p, float right, float bottom, float size) { return Vector2.Distance(p, new Vector2(W - right - size / 2f, 720f - bottom - size / 2f)) < size / 2f + 14f; }

        public void Message(string s, float t = 2.6f) { msg.text = s; msgT = t; }
        public void Subtitle(string s, float t = 3.4f) { sub.text = s; subT = t; }
        public void Chat(string who, string s) { lines.Add(new KeyValuePair<string, float>("<color=#E3A62B>" + who + "</color> " + s, 6.5f)); if (lines.Count > 3) lines.RemoveAt(0); }
        public void Locks(string s) { locks.text = s; }
        public void Hidden(bool on) { shade.color = new Color(0.02f, 0.02f, 0.02f, on ? 0.62f : 0f); dot.enabled = !on; }
        public void Release() { joy = eye = press = -1; move = look = Vector2.zero; useHeld = false; }

        public void Target(string verbText, string name, float progress)
        {
            canUse = !string.IsNullOrEmpty(verbText);
            use.enabled = canUse;
            verb.text = canUse ? verbText : "";
            thing.text = name ?? "";
            useFill.fillAmount = progress;
        }

        public void Stream(bool on, int count, bool seen, bool crouched)
        {
            live.enabled = liveText.enabled = viewers.enabled = on;
            live.color = seen && Mathf.Repeat(Time.time, 0.4f) < 0.2f ? Ui.White : Ui.Red;
            viewers.text = count.ToString("#,0", System.Globalization.CultureInfo.InvariantCulture) + (seen ? "  watching YOU" : "  watching");
            crouchText.text = crouched ? "STAND" : "DUCK";
        }

        void Update()
        {
            float dt = Time.unscaledDeltaTime;
            for (int i = 0; i < Input.touchCount; i++) Finger(Input.GetTouch(i));
            Vector2 off = joy >= 0 ? Vector2.ClampMagnitude(joyTo - joyAt, R) : Vector2.zero;
            float m = off.magnitude / R;
            move = m < 0.1f ? Vector2.zero : off / R;
            Vector2 at = joy >= 0 ? joyAt : Home;
            Ui.Put(joyRing, 0f, 0f, at.x - 88f, at.y - 88f, 176f, 176f);
            Ui.Put(joyKnob, 0f, 0f, at.x + off.x - 37f, at.y + off.y - 37f, 74f, 74f);
            string all = "";
            for (int i = lines.Count - 1; i >= 0; i--)
            {
                float t = lines[i].Value - dt;
                if (t <= 0f) lines.RemoveAt(i); else lines[i] = new KeyValuePair<string, float>(lines[i].Key, t);
            }
            foreach (var l in lines) all += l.Key + "\n";
            chat.text = all;
            if ((msgT -= dt) <= 0f) msg.text = "";
            if ((subT -= dt) <= 0f) sub.text = "";
        }

        void Finger(Touch t)
        {
            Vector2 p = ToUi(t.position);
            if (t.phase == TouchPhase.Began)
            {
                if (p.x > W - 100f && p.y < 84f) { if (onPause != null) onPause(); }
                else if (canUse && Near(p, 56f, 150f, 138f)) { press = t.fingerId; useHeld = true; if (onUse != null) onUse(); }
                else if (Near(p, 212f, 46f, 96f)) { if (onCrouch != null) onCrouch(); }
                else if (p.x < W * 0.42f && p.y > 200f && joy < 0) { joy = t.fingerId; joyAt = joyTo = p; }
                else if (eye < 0) eye = t.fingerId;
            }
            else if (t.phase == TouchPhase.Moved || t.phase == TouchPhase.Stationary)
            {
                if (t.fingerId == joy)
                {
                    joyTo = p;
                    Vector2 o = joyTo - joyAt;
                    if (o.magnitude > R) joyAt = joyTo - o.normalized * R;          // the stick follows a thumb that slides away
                }
                else if (t.fingerId == eye) look += t.deltaPosition;
            }
            else
            {
                if (t.fingerId == joy) joy = -1;
                if (t.fingerId == eye) eye = -1;
                if (t.fingerId == press) { press = -1; useHeld = false; }
            }
        }
    }
}
