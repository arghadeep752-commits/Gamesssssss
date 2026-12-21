using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.Events;
using UnityEngine.SceneManagement;
using UnityEngine.AI;

// Common Unity code, as found in tutorials and templates. ci/api_test.mjs runs it and reports what fails.
[Serializable]
public class Item { public string name = "a"; public int count = 2; }

public interface IThing { int Value { get; } }

public abstract class Base
{
    public abstract int F();
    public virtual int G() { return 1; }
}

public class Derived : Base, IThing
{
    public override int F() { return 2; }
    public override int G() { return base.G() + 1; }
    public int Value { get { return 5; } }
}

public struct Pair
{
    public int a, b;
    public Pair(int a, int b) { this.a = a; this.b = b; }
    public int Sum => a + b;
}

[Flags]
public enum Mask { None = 0, A = 1, B = 2, C = 4 }

public static class Ext
{
    public static int Twice(this int x) { return x * 2; }
}

[CreateAssetMenu(fileName = "Settings", menuName = "Game/Settings")]
public class GameSettings : ScriptableObject
{
    public float speed = 3f;
}

[RequireComponent(typeof(Rigidbody))]
public class ApiCoverage : MonoBehaviour
{
    public static List<string> results = new List<string>();

    [SerializeField] private float hidden = 3f;
    [HideInInspector] public int h;
    [Range(0, 10)] public int r = 5;
    [Space(10)] [TextArea(2, 4)] public string notes = "x";
    public Item item = new Item();
    public List<Item> items = new List<Item>();
    public UnityEvent<int> onValue = new UnityEvent<int>();
    public event Action<int> Changed;

    private float vel;
    private int invoked;
    private int repeated;
    private const int Answer = 42;
    private static readonly int SpeedHash = Animator.StringToHash("Speed");

    private void Check(string name, Func<bool> f)
    {
        try { results.Add((f() ? "ok   " : "FAIL ") + name); }
        catch (Exception e) { results.Add("ERR  " + name + ": " + e.Message); }
    }

    IEnumerator Start()
    {
        // ---- C# language
        Check("classes, interfaces, virtual/override", () => { Base b = new Derived(); IThing t = (IThing)b; return b.F() == 2 && b.G() == 2 && t.Value == 5 && b is Derived && (b as IThing) != null; });
        Check("structs and expression-bodied members", () => { var p = new Pair(2, 3); var q = p; q.a = 10; return p.Sum == 5 && q.Sum == 13; });
        Check("flags enums", () => { Mask m = Mask.A | Mask.C; return (m & Mask.C) != 0 && m.HasFlag(Mask.A) && !m.HasFlag(Mask.B) && (int)m == 5; });
        Check("extension methods", () => 21.Twice() == Answer);
        Check("string interpolation and formatting", () => $"{Answer} {1.5f:F2}" == "42 1.50" && string.Format("{0}-{1}", 1, "a") == "1-a" && 7.ToString("D3") == "007" && 0.25f.ToString("P0").StartsWith("25"));
        Check("null operators", () => { Item n = null; string s = n?.name ?? "none"; int? x = null; return s == "none" && (x ?? 3) == 3 && !x.HasValue; });
        Check("LINQ", () => { var l = new List<int> { 5, 1, 4, 2 }; return l.Where(v => v > 1).OrderBy(v => v).Select(v => v * 10).ToList().SequenceEqual(new List<int> { 20, 40, 50 }) && l.Sum() == 12 && l.Max() == 5 && l.Any(v => v == 4) && l.FirstOrDefault(v => v > 100) == 0 && l.Count(v => v % 2 == 0) == 2; });
        Check("Dictionary, HashSet, Queue, Stack", () => { var d = new Dictionary<string, int>(); d["a"] = 1; d.Add("b", 2); int v; bool got = d.TryGetValue("b", out v); var hs = new HashSet<int> { 1, 2, 2 }; var q = new Queue<int>(); q.Enqueue(1); q.Enqueue(2); var st = new Stack<int>(); st.Push(1); st.Push(2); return got && v == 2 && d.ContainsKey("a") && d.Count == 2 && hs.Count == 2 && q.Dequeue() == 1 && st.Pop() == 2 && d.Keys.Count == 2; });
        Check("switch on strings and patterns", () => { string s = "b"; int n; switch (s) { case "a": n = 1; break; case "b": n = 2; break; default: n = 0; break; } object o = 3; return n == 2 && o is int; });
        Check("tuples and out/ref", () => { int a = 1, b = 2; Swap(ref a, ref b); var t = (3, "x"); return a == 2 && b == 1 && t.Item1 == 3; });
        Check("lambdas, Action, Func, events", () => { int got = 0; Changed += v => got = v; if (Changed != null) Changed(7); Func<int, int> sq = x => x * x; Action a = () => got += sq(3); a(); return got == 16; });
        Check("arrays and multi-dim", () => { int[] a = new int[3]; a[1] = 2; int[,] g = new int[2, 3]; g[1, 2] = 5; var jag = new int[2][]; jag[0] = new int[] { 1, 2 }; Array.Sort(a); return a.Length == 3 && a[2] == 2 && g[1, 2] == 5 && g.GetLength(1) == 3 && jag[0][1] == 2 && Array.IndexOf(a, 2) == 2; });
        Check("string methods", () => "Hello World".Split(' ')[1] == "World" && "abc".ToUpper() == "ABC" && " x ".Trim() == "x" && "a,b".Contains(",") && "abc".Substring(1, 1) == "b" && string.IsNullOrEmpty("") && "a".PadLeft(3, '0') == "00a" && string.Join("-", new string[] { "a", "b" }) == "a-b");
        Check("parsing", () => int.Parse("12") == 12 && float.Parse("1.5") == 1.5f && int.TryParse("x", out int bad) == false && Convert.ToInt32("7") == 7);
        Check("Math and System.Math", () => Math.Max(1, 2) == 2 && Math.Abs(-2.5) == 2.5 && Math.Round(2.6) == 3 && Mathf.RoundToInt(2.5f) == 2 && Mathf.FloorToInt(-0.5f) == -1);

        // ---- math types
        Check("Mathf", () => Mathf.PingPong(3f, 2f) == 1f && Mathf.Repeat(5f, 2f) == 1f && Mathf.InverseLerp(0f, 10f, 5f) == 0.5f && Mathf.SmoothDamp(0f, 10f, ref vel, 0.1f, 100f, 0.02f) > 0f && Mathf.MoveTowardsAngle(350f, 10f, 5f) == 355f && Mathf.Approximately(Mathf.LerpAngle(350f, 10f, 0.5f), 360f) && Mathf.Sign(-3f) == -1f && Mathf.ClosestPowerOfTwo(30) == 32);
        Check("Vector3", () => { var a = new Vector3(1, 2, 3); var p = Vector3.ProjectOnPlane(new Vector3(1, 1, 0), Vector3.up); return Vector3.Dot(Vector3.right, Vector3.up) == 0 && Vector3.Cross(Vector3.right, Vector3.up) == Vector3.forward && p == Vector3.right && Mathf.Approximately(Vector3.SignedAngle(Vector3.forward, Vector3.right, Vector3.up), 90f) && Vector3.Scale(a, a) == new Vector3(1, 4, 9) && Vector3.Reflect(Vector3.down, Vector3.up) == Vector3.up && a.normalized.magnitude > 0.99f && Vector3.ClampMagnitude(a, 1f).magnitude <= 1.0001f && Vector3.MoveTowards(Vector3.zero, Vector3.one, 10f) == Vector3.one; });
        Check("Vector2 and Vector3Int", () => Vector2.Perpendicular(Vector2.right) == Vector2.up && (Vector2)new Vector3(1, 2, 3) == new Vector2(1, 2) && new Vector3Int(1, 2, 3).x == 1 && Vector2.SignedAngle(Vector2.right, Vector2.up) == 90f);
        Check("Quaternion", () => { var q = Quaternion.Euler(0, 90, 0); var f = q * Vector3.forward; var q2 = Quaternion.FromToRotation(Vector3.forward, Vector3.right); var s = Quaternion.Slerp(Quaternion.identity, q, 0.5f); return Vector3.Distance(f, Vector3.right) < 0.001f && Quaternion.Angle(q, q2) < 0.01f && Mathf.Abs(s.eulerAngles.y - 45f) < 0.01f && Mathf.Abs(Quaternion.AngleAxis(30, Vector3.up).eulerAngles.y - 30f) < 0.01f && Quaternion.Inverse(q) * q == Quaternion.identity; });
        Check("Color and Random", () => { var c = Color.Lerp(Color.black, Color.white, 0.5f); Color32 c32 = Color.red; Random.InitState(5); var x = Random.Range(0, 3); var v = Random.insideUnitCircle; var hsv = Random.ColorHSV(); float hh, ss, vv; Color.RGBToHSV(Color.red, out hh, out ss, out vv); return Mathf.Approximately(c.r, 0.5f) && c32.r == 255 && x >= 0 && x < 3 && v.magnitude <= 1f && hsv.a == 1f && Mathf.Approximately(vv, 1f) && ColorUtility.ToHtmlStringRGB(Color.red) == "FF0000"; });
        Check("Bounds, Rect, Plane, Ray", () => { var b = new Bounds(Vector3.zero, Vector3.one * 2); var pl = new Plane(Vector3.up, Vector3.zero); float d; var ray = new Ray(Vector3.up, Vector3.down); return b.Contains(Vector3.one * 0.5f) && new Rect(0, 0, 10, 10).Contains(new Vector2(5, 5)) && pl.Raycast(ray, out d) && Mathf.Approximately(d, 1f) && ray.GetPoint(2f) == Vector3.down; });

        // ---- GameObjects and components
        Check("GameObject create, find, tag, layer", () => { var g = new GameObject("Probe"); g.tag = "Player"; g.layer = LayerMask.NameToLayer("Water"); var found = GameObject.Find("Probe"); bool ok = found == g && g.CompareTag("Player") && g.layer == 4 && LayerMask.GetMask("Default", "Water") == 17 && LayerMask.LayerToName(4) == "Water"; Destroy(g); return ok; });
        Check("components: Add, Get, TryGet, InParent, InChildren", () => { var p = new GameObject("P"); var c = new GameObject("C"); c.transform.SetParent(p.transform, false); var rb = c.AddComponent<Rigidbody>(); BoxCollider bc; bool tg = c.TryGetComponent(out bc); var inParent = c.GetComponentInParent<Transform>(); var all = p.GetComponentsInChildren<Rigidbody>(true); bool ok = rb != null && !tg && inParent == c.transform && all.Length == 1 && p.transform.childCount == 1 && p.transform.GetChild(0) == c.transform && p.transform.Find("C") == c.transform; Destroy(p); return ok; });
        Check("transform space", () => { var g = new GameObject("T"); var t = g.transform; t.SetPositionAndRotation(new Vector3(1, 0, 0), Quaternion.Euler(0, 90, 0)); t.localScale = Vector3.one * 2; var wp = t.TransformPoint(Vector3.forward); var lp = t.InverseTransformPoint(wp); t.LookAt(new Vector3(1, 0, 5)); t.Translate(0, 0, 1, Space.Self); t.RotateAround(Vector3.zero, Vector3.up, 0f); bool ok = Vector3.Distance(wp, new Vector3(3, 0, 0)) < 0.001f && Vector3.Distance(lp, Vector3.forward) < 0.001f && Vector3.Distance(t.position, new Vector3(1, 0, 1)) < 0.001f && t.forward.z > 0.99f; Destroy(g); return ok; });
        Check("SetParent, sibling index, hierarchy", () => { var a = new GameObject("A"); var b = new GameObject("B"); var c = new GameObject("C"); b.transform.parent = a.transform; c.transform.SetParent(a.transform); c.transform.SetAsFirstSibling(); bool ok = a.transform.GetChild(0) == c.transform && b.transform.GetSiblingIndex() == 1 && b.transform.IsChildOf(a.transform) && b.transform.root == a.transform; Destroy(a); return ok; });
        Check("Instantiate with parent, DontDestroyOnLoad exists", () => { var src = new GameObject("Src"); var parent = new GameObject("Parent"); var copy = Instantiate(src, parent.transform); var copy2 = Instantiate(src, Vector3.one, Quaternion.identity, parent.transform); bool ok = copy.transform.parent == parent.transform && copy2.transform.position == Vector3.one && copy.name == "Src(Clone)"; Destroy(src); Destroy(parent); return ok; });
        Check("ScriptableObject.CreateInstance", () => { var s = ScriptableObject.CreateInstance<GameSettings>(); return s != null && s.speed == 3f; });
        Check("serialized fields", () => hidden == 3f && r == 5 && item != null && item.count == 2 && items != null && notes == "x");
        Check("UnityEvent<T> and AddListener", () => { int got = 0; onValue.AddListener(v => got = v); onValue.Invoke(9); var e = new UnityEvent(); int n = 0; UnityAction act = () => n++; e.AddListener(act); e.Invoke(); e.RemoveListener(act); e.Invoke(); return got == 9 && n == 1; });

        // ---- time, invoke, coroutines
        Invoke("Once", 0.05f);
        InvokeRepeating("Repeat", 0f, 0.05f);
        float t0 = Time.time;
        yield return null;
        yield return new WaitForSeconds(0.2f);
        yield return new WaitUntil(() => invoked > 0);
        yield return new WaitForEndOfFrame();
        CancelInvoke("Repeat");
        Check("Invoke, InvokeRepeating, WaitUntil", () => invoked == 1 && repeated >= 3 && IsInvoking("Once") == false && Time.time > t0);
        var co = StartCoroutine(Forever());
        StopCoroutine(co);
        Check("Time", () => Time.deltaTime > 0f && Time.fixedDeltaTime > 0f && Time.frameCount > 0 && Time.unscaledTime > 0f && Time.realtimeSinceStartup > 0f);

        // ---- physics
        var ground = GameObject.CreatePrimitive(PrimitiveType.Cube); ground.transform.position = new Vector3(0, -0.5f, 20); ground.transform.localScale = new Vector3(10, 1, 10);
        var ball = GameObject.CreatePrimitive(PrimitiveType.Sphere); ball.transform.position = new Vector3(0, 3, 20); var brb = ball.AddComponent<Rigidbody>();
        brb.AddForce(Vector3.forward * 2f, ForceMode.Impulse);
        yield return new WaitForFixedUpdate();
        yield return new WaitForSeconds(0.6f);
        Check("Rigidbody falls and moves", () => ball.transform.position.y < 2.5f && ball.transform.position.z > 20.2f && brb.velocity.z > 0f);
        RaycastHit hit;
        Check("Physics.Raycast, RaycastAll, SphereCast, OverlapSphere", () => Physics.Raycast(new Vector3(0, 5, 22), Vector3.down, out hit, 20f) && hit.collider != null && Physics.RaycastAll(new Vector3(0, 5, 20), Vector3.down, 20f).Length >= 1 && Physics.OverlapSphere(new Vector3(0, 0, 20), 1f).Length >= 1 && Physics.SphereCast(new Vector3(3, 5, 20), 0.3f, Vector3.down, out hit, 20f) && Physics.CheckSphere(new Vector3(0, 0, 20), 0.6f));
        Check("Physics.Linecast and layers", () => Physics.Linecast(new Vector3(0, 5, 25), new Vector3(0, -5, 25)) && !Physics.Raycast(new Vector3(0, 5, 22), Vector3.down, 20f, 1 << 4));
        var trig = GameObject.CreatePrimitive(PrimitiveType.Cube); trig.transform.position = new Vector3(5, 0, 20); trig.GetComponent<Collider>().isTrigger = true; trig.AddComponent<TriggerProbe>();
        var mover = GameObject.CreatePrimitive(PrimitiveType.Sphere); mover.transform.position = new Vector3(4.6f, 3, 20); mover.AddComponent<Rigidbody>(); mover.AddComponent<TriggerProbe>();
        yield return new WaitForSeconds(1.2f);
        Check("OnTriggerEnter and OnCollisionEnter", () => TriggerProbe.entered > 0 && TriggerProbe.collided > 0);
        Destroy(ground); Destroy(ball); Destroy(trig); Destroy(mover);

        // ---- camera and screen
        Check("Camera rays and points", () => { var cam = Camera.main; if (cam == null) return false; var ray = cam.ScreenPointToRay(new Vector3(Screen.width / 2f, Screen.height / 2f, 0)); var sp = cam.WorldToScreenPoint(cam.transform.position + cam.transform.forward * 5f); var vp = cam.WorldToViewportPoint(cam.transform.position + cam.transform.forward * 5f); return Vector3.Angle(ray.direction, cam.transform.forward) < 1f && Mathf.Abs(sp.x - Screen.width / 2f) < 2f && Mathf.Abs(vp.x - 0.5f) < 0.01f && Screen.width > 0; });

        // ---- data
        PlayerPrefs.SetInt("hi", 3); PlayerPrefs.SetString("name", "z"); PlayerPrefs.SetFloat("f", 1.5f); PlayerPrefs.Save();
        Check("PlayerPrefs", () => PlayerPrefs.GetInt("hi") == 3 && PlayerPrefs.GetString("name") == "z" && PlayerPrefs.GetFloat("f") == 1.5f && PlayerPrefs.HasKey("hi") && PlayerPrefs.GetInt("missing", 7) == 7);
        Check("JsonUtility", () => { var json = JsonUtility.ToJson(new Item { name = "b", count = 4 }); var back = JsonUtility.FromJson<Item>(json); return back.name == "b" && back.count == 4; });
        Check("Resources.Load returns null for a missing asset", () => Resources.Load<GameObject>("nothing/here") == null);

        // ---- animator API surface
        Check("Animator hashes and API", () => { var a = gameObject.AddComponent<Animator>(); a.SetFloat(SpeedHash, 1f); a.SetBool("Run", true); a.ResetTrigger("Jump"); var info = a.GetCurrentAnimatorStateInfo(0); bool ok = SpeedHash == Animator.StringToHash("Speed") && !info.IsName("Nothing"); Destroy(a); return ok; });

        // ---- UI
        Check("UI: Image fill, Text, Button listener", () => { var canvasGO = new GameObject("CanvasProbe"); canvasGO.AddComponent<Canvas>(); var imgGO = new GameObject("Img"); imgGO.transform.SetParent(canvasGO.transform, false); var img = imgGO.AddComponent<Image>(); img.type = Image.Type.Filled; img.fillMethod = Image.FillMethod.Radial360; img.fillOrigin = (int)Image.Origin360.Top; img.fillAmount = 0.25f; var btn = imgGO.AddComponent<Button>(); int clicks = 0; btn.onClick.AddListener(() => clicks++); btn.onClick.Invoke(); var txtGO = new GameObject("Txt"); txtGO.transform.SetParent(canvasGO.transform, false); var txt = txtGO.AddComponent<Text>(); txt.text = "hi"; bool ok = img.type == Image.Type.Filled && img.fillAmount == 0.25f && clicks == 1 && txt.text == "hi" && imgGO.GetComponent<RectTransform>() != null; Destroy(canvasGO); return ok; });

        // ---- scenes and app
        Check("SceneManager and Application", () => SceneManager.GetActiveScene().name.Length > 0 && SceneManager.sceneCountInBuildSettings >= 1 && Application.isPlaying && !string.IsNullOrEmpty(Application.version) && Application.platform == RuntimePlatform.Android == Application.isMobilePlatform);
        Debug.DrawRay(transform.position, Vector3.up, Color.red, 1f);
        Debug.DrawLine(Vector3.zero, Vector3.one);
        Debug.Log("API coverage done: " + results.Count);
        results.Add("DONE");
    }

    private void Once() { invoked++; }
    private void Repeat() { repeated++; }
    private IEnumerator Forever() { while (true) yield return null; }
    private static void Swap(ref int a, ref int b) { int t = a; a = b; b = t; }
}

public class TriggerProbe : MonoBehaviour
{
    public static int entered;
    public static int collided;
    void OnTriggerEnter(Collider other) { entered++; }
    void OnCollisionEnter(Collision c) { if (c.contacts.Length > 0 && c.relativeVelocity.magnitude >= 0f) collided++; }
}

// Unity 6 style code: the new Input System, Enum helpers, File IO under persistentDataPath, AnimationCurve
public class ApiCoverage6 : MonoBehaviour
{
    public static List<string> results = new List<string>();
    public AnimationCurve curve = AnimationCurve.EaseInOut(0f, 0f, 1f, 10f);
    public Gradient gradient;
    public enum Difficulty { Easy, Normal, Hard }
    private UnityEngine.InputSystem.InputAction jump;
    private int performed;

    private void Check(string name, Func<bool> f)
    {
        try { results.Add((f() ? "ok   " : "FAIL ") + name); }
        catch (Exception e) { results.Add("ERR  " + name + ": " + e.Message); }
    }

    void Start()
    {
        jump = new InputAction("Jump", InputActionType.Button, "<Keyboard>/space");
        jump.performed += ctx => performed++;
        jump.Enable();
        var move = new InputAction("Move");
        move.AddCompositeBinding("2DVector").With("Up", "<Keyboard>/w").With("Down", "<Keyboard>/s").With("Left", "<Keyboard>/a").With("Right", "<Keyboard>/d");
        move.Enable();
        Check("Input System devices", () => Keyboard.current != null && Mouse.current != null && Gamepad.current == null && !Keyboard.current.spaceKey.isPressed && !Keyboard.current[Key.W].wasPressedThisFrame && Mouse.current.position.ReadValue().x >= 0f && move.ReadValue<Vector2>() == Vector2.zero);
        Check("Enum helpers", () => Enum.GetValues(typeof(Difficulty)).Length == 3 && Enum.GetName(typeof(Difficulty), Difficulty.Hard) == "Hard" && (Difficulty)Enum.Parse(typeof(Difficulty), "Normal") == Difficulty.Normal && Difficulty.Hard.ToString() == "Hard");
        Check("File and Path", () => { string path = Path.Combine(Application.persistentDataPath, "save.json"); File.WriteAllText(path, "{\"score\":5}"); bool ok = File.Exists(path) && File.ReadAllText(path).Contains("5") && Path.GetFileName(path) == "save.json" && Path.GetExtension(path) == ".json"; File.Delete(path); return ok && !File.Exists(path); });
        Check("AnimationCurve and Gradient", () => Mathf.Approximately(curve.Evaluate(0.5f), 5f) && curve.Evaluate(1f) == 10f && curve.keys.Length == 2 && gradient != null && gradient.Evaluate(0.5f).a == 1f);
        StartCoroutine(PressSpace());
    }

    IEnumerator PressSpace()
    {
        yield return null;
        results.Add("PRESS"); // the test presses Space now
        float until = Time.realtimeSinceStartup + 6f;
        yield return new WaitUntil(() => performed > 0 || Time.realtimeSinceStartup > until);
        yield return new WaitForSeconds(0.3f);
        Check("InputAction performed", () => performed == 1 && jump.WasReleasedThisFrame() == false);
        results.Add("DONE");
    }
}
