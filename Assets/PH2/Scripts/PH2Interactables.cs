using System.Collections;
using System.Collections.Generic;
using UnityEngine;

namespace PH2
{
    /// <summary>Anything the player can tap the hand button on.</summary>
    public abstract class PH2Interactable : MonoBehaviour
    {
        /// <summary>True when the raycast should look past this collider (an opened drawer, a broken lock).</summary>
        public virtual bool Passable { get { return false; } }
        public virtual bool CanInteract(PH2Player p) { return true; }
        public abstract string Hint(PH2Player p);
        public abstract void Interact(PH2Player p);

        protected static void EnsureCollider(GameObject go)
        {
            if (go.GetComponentInChildren<Collider>(true) != null) return;
            BoxCollider bc = go.AddComponent<BoxCollider>();
            Bounds b = LocalBounds(go.transform);
            bc.center = b.center;
            bc.size = Vector3.Max(b.size, new Vector3(0.12f, 0.12f, 0.12f));
        }

        public static Bounds LocalBounds(Transform t)
        {
            Bounds b = new Bounds(Vector3.zero, Vector3.zero);
            bool first = true;
            foreach (MeshFilter mf in t.GetComponentsInChildren<MeshFilter>(true))
            {
                if (mf.sharedMesh == null) continue;
                Bounds mb = mf.sharedMesh.bounds;
                Matrix4x4 m = t.worldToLocalMatrix * mf.transform.localToWorldMatrix;
                Vector3 c = mb.center, e = mb.extents;
                for (int i = 0; i < 8; i++)
                {
                    Vector3 corner = c + new Vector3((i & 1) == 0 ? -e.x : e.x, (i & 2) == 0 ? -e.y : e.y, (i & 4) == 0 ? -e.z : e.z);
                    Vector3 p = m.MultiplyPoint3x4(corner);
                    if (first) { b = new Bounds(p, Vector3.zero); first = false; }
                    else b.Encapsulate(p);
                }
            }
            return b;
        }
    }

    public enum ItemKind { Other, Pliers, Pincers, RedKey, BlueKey, RustyKey, Hammer, Code, Blowtorch, Shotgun, Shell, Blowgun, Dart, Bottle }

    /// <summary>A pick-up item (tools, keys, weapons, bottles).</summary>
    public class PH2Item : PH2Interactable
    {
        public ItemKind kind;
        public string displayName;
        public string heldModel;
        public Vector3 homePos;
        public Quaternion homeRot;
        public Transform homeParent;
        Rigidbody body;

        public void Setup(ItemKind k, string label, string model)
        {
            kind = k;
            displayName = label;
            heldModel = model;
            homePos = transform.position;
            homeRot = transform.rotation;
            homeParent = transform.parent;
            body = GetComponent<Rigidbody>();
            if (body != null)
            {
                body.isKinematic = true;
                body.interpolation = RigidbodyInterpolation.None;
            }
            EnsureCollider(gameObject);
            foreach (Collider c in GetComponentsInChildren<Collider>(true)) c.isTrigger = false;
        }

        public bool Collected { get { return kind == ItemKind.Shell || kind == ItemKind.Dart || kind == ItemKind.Code; } }
        public bool Throwable { get { return kind == ItemKind.Bottle || kind == ItemKind.Hammer; } }

        public override string Hint(PH2Player p) { return "Take " + displayName; }

        public override void Interact(PH2Player p) { p.PickUp(this); }

        public Rigidbody Body
        {
            get
            {
                if (body == null) body = GetComponent<Rigidbody>();
                if (body == null) body = gameObject.AddComponent<Rigidbody>();
                return body;
            }
        }

        public void ResetHome()
        {
            transform.SetParent(homeParent, true);
            transform.SetPositionAndRotation(homePos, homeRot);
            if (body != null) body.isKinematic = true;
            gameObject.SetActive(true);
        }
    }

    /// <summary>A hinged door: swings away from whoever opens it.</summary>
    public class PH2Door : PH2Interactable
    {
        Quaternion closedRot;
        Vector3 hinge;
        Vector3 leafDir;
        float angle, target;
        public bool IsOpen { get { return Mathf.Abs(target) > 1f; } }
        float lastToggle = -10f;
        AudioSource src;

        void Awake()
        {
            closedRot = transform.rotation;
            hinge = transform.position;
            Bounds b = PH2Find.RendererBounds(transform);
            leafDir = b.center - hinge;
            leafDir.y = 0;
            leafDir.Normalize();
            Rigidbody rb = GetComponent<Rigidbody>();
            if (rb != null) rb.isKinematic = true;
            EnsureCollider(gameObject);
            Animator an = GetComponent<Animator>();
            if (an != null) an.enabled = false;
            src = gameObject.GetComponent<AudioSource>();
            if (src == null) src = gameObject.AddComponent<AudioSource>();
            src.spatialBlend = 1f;
            src.playOnAwake = false;
            src.maxDistance = 20f;
            src.rolloffMode = AudioRolloffMode.Linear;
        }

        public override string Hint(PH2Player p) { return IsOpen ? "Close" : "Open"; }

        public override void Interact(PH2Player p) { Toggle(p.transform.position, true); }

        public void Toggle(Vector3 from, bool byPlayer)
        {
            if (Time.time - lastToggle < 0.35f) return;
            lastToggle = Time.time;
            if (IsOpen) target = 0f;
            else
            {
                // swing so the leaf moves away from the one opening it
                Vector3 normal = Vector3.Cross(Vector3.up, leafDir);
                float side = Vector3.Dot(from - hinge, normal);
                target = side > 0 ? 100f : -100f;
            }
            AudioClip c = PH2Assets.Clip(IsOpen ? PickOpen() : "Cerrar_Puerta");
            if (c != null) src.PlayOneShot(c, byPlayer ? 0.8f : 1f);
            PH2Noise.Make(transform.position, byPlayer ? (PH2Player.Instance != null && PH2Player.Instance.Crouching ? 3f : 7f) : 0f, gameObject);
        }

        static string PickOpen()
        {
            string[] o = { "Abrir_Puerta_1", "Abrir_Puerta_2", "Abrir_Puerta_3" };
            return o[Random.Range(0, o.Length)];
        }

        public void OpenAwayFrom(Vector3 from)
        {
            if (!IsOpen) Toggle(from, false);
        }

        public void ForceClose()
        {
            target = 0;
            angle = 0;
            transform.rotation = closedRot;
        }

        void Update()
        {
            if (Mathf.Abs(angle - target) < 0.05f) return;
            angle = Mathf.MoveTowards(angle, target, 260f * Time.deltaTime);
            transform.position = hinge;
            transform.rotation = Quaternion.AngleAxis(angle, Vector3.up) * closedRot;
        }
    }

    /// <summary>Drawers, cupboards, the safe and the car boot: plays the original "Abrir" animation once.</summary>
    public class PH2Drawer : PH2Interactable
    {
        public enum Need { Nothing, Code, RustyKey }
        public Need need;
        public string label = "Open";
        public string sound = "Abrir_Cajon";
        Animator anim;
        bool opened;

        void Awake()
        {
            anim = GetComponent<Animator>();
            EnsureCollider(gameObject);
        }

        public override bool Passable { get { return opened; } }
        public override bool CanInteract(PH2Player p) { return !opened; }

        public override string Hint(PH2Player p)
        {
            if (need == Need.Code && !PH2Game.Instance.KnowsCode && !p.Holding(ItemKind.Hammer)) return "Locked safe";
            if (need == Need.RustyKey && !p.Holding(ItemKind.RustyKey)) return "Locked";
            return label;
        }

        public override void Interact(PH2Player p)
        {
            if (need == Need.Code && !PH2Game.Instance.KnowsCode)
            {
                if (p.Holding(ItemKind.Hammer))
                {
                    PH2Audio.PlayAt("Golpear_Puerta", transform.position);
                    PH2Noise.Make(transform.position, 16f, gameObject);
                    PH2Hud.Instance.Message("You smashed the safe open. That was loud...");
                }
                else
                {
                    PH2Hud.Instance.Message("The safe needs a code. Find the note with the numbers, or smash it with a hammer.");
                    return;
                }
            }
            if (need == Need.RustyKey && !p.Holding(ItemKind.RustyKey))
            {
                PH2Hud.Instance.Message("It's locked. A rusty key would fit.");
                return;
            }
            Open();
            PH2Audio.PlayAt(sound, transform.position, 0.9f);
            PH2Noise.Make(transform.position, p.Crouching ? 2f : 4f, gameObject);
        }

        public void Open()
        {
            if (opened) return;
            opened = true;
            if (anim != null)
            {
                anim.enabled = true;
                anim.Play("Abrir", 0, 0f);
            }
        }
    }

    /// <summary>One of the six locks on the door of the locked room.</summary>
    public class PH2Lock : PH2Interactable
    {
        public int id;
        public bool removed;
        public ItemKind needs;

        public static string NeedName(ItemKind k)
        {
            switch (k)
            {
                case ItemKind.Pliers: return "pliers";
                case ItemKind.RedKey: return "the red key";
                case ItemKind.BlueKey: return "the blue key";
                case ItemKind.Pincers: return "pincers";
                case ItemKind.Blowtorch: return "a blowtorch";
                case ItemKind.Shotgun: return "a loaded shotgun";
            }
            return "something";
        }

        public string Describe()
        {
            switch (id)
            {
                case 1: return "Electric wires";
                case 2: return "Red padlock";
                case 3: return "Chains with a blue padlock";
                case 4: return "Wooden plank";
                case 5: return "Welded pipe";
                case 6: return "Rope on a ceiling hook";
            }
            return "Lock";
        }

        public override bool Passable { get { return removed; } }
        public override bool CanInteract(PH2Player p) { return !removed; }

        public override string Hint(PH2Player p)
        {
            if (p.Holding(needs) && (needs != ItemKind.Shotgun)) return "Use " + p.HeldName;
            if (needs == ItemKind.Shotgun) return Describe() + ": shoot it";
            return Describe() + ": needs " + NeedName(needs);
        }

        public override void Interact(PH2Player p)
        {
            if (needs == ItemKind.Shotgun)
            {
                PH2Hud.Instance.Message(p.Holding(ItemKind.Shotgun) ? "Aim at the hook and press SHOOT." : "The rope is too high. Shoot the hook with a shotgun.");
                return;
            }
            if (!p.Holding(needs))
            {
                PH2Hud.Instance.Message(Describe() + ". You need " + NeedName(needs) + ".");
                return;
            }
            Remove();
            if (needs == ItemKind.RedKey || needs == ItemKind.BlueKey) p.ConsumeHeld();
        }

        public void Remove()
        {
            if (removed) return;
            removed = true;
            Vector3 pos = transform.position;
            switch (id)
            {
                case 1:
                    SetActive("Cable_1", false); SetActive("Cable_2", false);
                    SetActive("Cable_Cortado_1", true); SetActive("Cable_Cortado_2", true);
                    PH2Audio.PlayAt("Cortar", pos);
                    break;
                case 2:
                    Drop("Candado");
                    Drop("Traba");
                    PH2Audio.PlayAt("Desbloquear_Candado", pos);
                    break;
                case 3:
                    Drop("Candado");
                    Drop("Cadenas");
                    PH2Audio.PlayAt("Desbloquear_Candado", pos);
                    break;
                case 4:
                    DropSelf();
                    PH2Audio.PlayAt("Madera_Rompiendose", pos);
                    break;
                case 5:
                    SetActive("Caño_Sano", false);
                    SetActive("Caño_Roto_1", true);
                    PH2Audio.PlayAt("Soplete", pos);
                    break;
                case 6:
                    DropSelf();
                    PH2Audio.PlayAt("Arrastrando_Cuerpo", pos, 0.6f);
                    break;
            }
            foreach (Collider c in GetComponentsInChildren<Collider>()) c.isTrigger = true;
            PH2Noise.Make(pos, 6f, gameObject);
            PH2Game.Instance.OnLockRemoved(this);
        }

        void SetActive(string child, bool on)
        {
            Transform t = PH2Find.Deep(transform, child);
            if (t != null) t.gameObject.SetActive(on);
        }

        void Drop(string child)
        {
            Transform t = PH2Find.Deep(transform, child);
            if (t == null) return;
            StartCoroutine(FallAndHide(t));
        }

        void DropSelf()
        {
            StartCoroutine(FallAndHide(transform));
        }

        IEnumerator FallAndHide(Transform t)
        {
            Rigidbody rb = t.GetComponent<Rigidbody>();
            if (rb == null) rb = t.gameObject.AddComponent<Rigidbody>();
            Animator a = t.GetComponentInParent<Animator>();
            if (a != null) a.enabled = false;
            foreach (Collider c in t.GetComponentsInChildren<Collider>()) c.isTrigger = false;
            rb.isKinematic = false;
            rb.useGravity = true;
            rb.AddForce((Camera.main != null ? -Camera.main.transform.forward : Vector3.back) * 0.6f + Vector3.up * 0.3f, ForceMode.VelocityChange);
            yield return new WaitForSeconds(2.5f);
            rb.isKinematic = true;
            foreach (Collider c in t.GetComponentsInChildren<Collider>()) c.enabled = false;
        }
    }

    /// <summary>The door of the girl's room: opens once every active lock is gone.</summary>
    public class PH2FinalDoor : PH2Interactable
    {
        Quaternion closedRot;
        Vector3 hinge;
        bool open;
        float angle;
        public bool IsOpen { get { return open; } }

        void Awake()
        {
            closedRot = transform.rotation;
            hinge = transform.position;
            Animator an = GetComponent<Animator>();
            if (an != null) an.enabled = false;
            Rigidbody rb = GetComponent<Rigidbody>();
            if (rb != null) rb.isKinematic = true;
            EnsureCollider(gameObject);
        }

        public override bool Passable { get { return open; } }
        public override bool CanInteract(PH2Player p) { return !open; }

        public override string Hint(PH2Player p)
        {
            int left = PH2Game.Instance.LocksLeft;
            return left > 0 ? left + (left == 1 ? " lock left" : " locks left") : "Open the door";
        }

        public override void Interact(PH2Player p)
        {
            int left = PH2Game.Instance.LocksLeft;
            if (left > 0)
            {
                PH2Hud.Instance.Message("The door is still locked. " + left + (left == 1 ? " lock" : " locks") + " to go.");
                PH2Audio.PlayAt("Golpear_Puerta", transform.position, 0.6f);
                return;
            }
            open = true;
            PH2Audio.PlayAt("Abrir_Puerta_De_Metal", transform.position);
            PH2Noise.Make(transform.position, 8f, gameObject);
            PH2Game.Instance.OnFinalDoorOpened();
        }

        void Update()
        {
            if (!open || angle <= -105f) return;
            angle = Mathf.MoveTowards(angle, -105f, 70f * Time.deltaTime);
            transform.position = hinge;
            transform.rotation = Quaternion.AngleAxis(angle, Vector3.up) * closedRot;
        }
    }

    /// <summary>The kidnapped girl on the stretcher.</summary>
    public class PH2Girl : PH2Interactable
    {
        public bool carried;
        public override bool CanInteract(PH2Player p) { return !carried && PH2Game.Instance.FinalDoorOpen; }
        public override string Hint(PH2Player p) { return "Carry her"; }

        public override void Interact(PH2Player p)
        {
            p.CarryGirl(this);
        }

        public void SetCarried(bool on)
        {
            carried = on;
            foreach (Renderer r in GetComponentsInChildren<Renderer>(true)) r.enabled = !on;
            foreach (Collider c in GetComponentsInChildren<Collider>(true)) c.enabled = !on;
        }
    }

    /// <summary>The front door: only opens on the way out, with the girl.</summary>
    public class PH2FrontDoor : PH2Interactable
    {
        public override string Hint(PH2Player p) { return p.CarryingGirl ? "Escape!" : "Front door"; }

        public override void Interact(PH2Player p)
        {
            if (p.CarryingGirl)
            {
                PH2Game.Instance.Win();
                return;
            }
            PH2Audio.PlayAt("Golpear_Puerta", transform.position, 0.7f);
            PH2Noise.Make(transform.position, 9f, gameObject);
            PH2Hud.Instance.Message("It slammed shut behind you and it won't budge from this side. Save the girl first.");
        }
    }

    /// <summary>Wardrobes the player can hide in.</summary>
    public class PH2HideSpot : PH2Interactable
    {
        public Vector3 inside, outside;
        public Quaternion facing;

        void Awake()
        {
            EnsureCollider(gameObject);
            Bounds b = PH2Find.RendererBounds(transform);
            inside = new Vector3(b.center.x, b.min.y, b.center.z);
            // the open side faces into the room: pick the bounds face whose outside point is furthest from walls
            Vector3 best = inside + Vector3.forward;
            float bestFree = -1f;
            Vector3[] dirs = { Vector3.forward, Vector3.back, Vector3.left, Vector3.right };
            foreach (Vector3 d in dirs)
            {
                float reach = Vector3.Dot(b.extents, new Vector3(Mathf.Abs(d.x), 0, Mathf.Abs(d.z))) + 0.55f;
                Vector3 o = inside + d * reach + Vector3.up * 1f;
                RaycastHit hit;
                float free = Physics.Raycast(o, d, out hit, 3f, ~0, QueryTriggerInteraction.Ignore) ? hit.distance : 3f;
                bool blocked = Physics.CheckSphere(o, 0.25f, ~0, QueryTriggerInteraction.Ignore);
                if (!blocked && free > bestFree)
                {
                    bestFree = free;
                    best = inside + d * reach;
                }
            }
            outside = best;
            Vector3 look = outside - inside;
            look.y = 0;
            facing = Quaternion.LookRotation(look.normalized, Vector3.up);
        }

        public override bool CanInteract(PH2Player p) { return !p.CarryingGirl; }
        public override string Hint(PH2Player p) { return p.HiddenIn == this ? "Get out" : "Hide"; }

        public override void Interact(PH2Player p)
        {
            if (p.HiddenIn == this) p.Unhide();
            else p.Hide(this);
        }
    }

    /// <summary>A creaky floor board: wakes the killer unless the player is crouching.</summary>
    public class PH2Creak : MonoBehaviour
    {
        float last = -10f;

        void Awake()
        {
            foreach (Collider c in GetComponents<Collider>()) c.isTrigger = true;
            if (GetComponent<Collider>() == null)
            {
                BoxCollider b = gameObject.AddComponent<BoxCollider>();
                b.isTrigger = true;
                b.size = new Vector3(1f, 0.4f, 1f);
            }
        }

        void OnTriggerEnter(Collider other)
        {
            PH2Player p = other.GetComponentInParent<PH2Player>();
            if (p == null || !PH2Settings.FloorsCreak || p.Crouching || Time.time - last < 1.5f) return;
            last = Time.time;
            string[] c = { "Piso_Cruje_1", "Piso_Cruje_2", "Piso_Cruje_3", "Piso_Cruje_4", "Piso_Cruje_5" };
            PH2Audio.PlayAt(c[Random.Range(0, c.Length)], transform.position, 1f, 30f);
            PH2Noise.Make(transform.position, 12f, gameObject);
        }
    }

    /// <summary>A thrown bottle or tool: breaks / clatters where it lands and draws the killer there.</summary>
    public class PH2Thrown : MonoBehaviour
    {
        public PH2Item item;
        bool done;

        void OnCollisionEnter(Collision c)
        {
            if (done || c.relativeVelocity.magnitude < 1.2f) return;
            done = true;
            Vector3 p = transform.position;
            if (item != null && item.kind == ItemKind.Bottle)
            {
                PH2Audio.PlayAt("Vidrio_Rompiendose", p, 1f, 35f);
                PH2Noise.Make(p, 15f, gameObject);
                gameObject.SetActive(false);
            }
            else
            {
                PH2Audio.PlayAt("Caida_Objeto_" + Random.Range(1, 5), p, 1f, 30f);
                PH2Noise.Make(p, 12f, gameObject);
                StartCoroutine(Settle());
            }
        }

        IEnumerator Settle()
        {
            yield return new WaitForSeconds(1.5f);
            if (item != null) item.Body.isKinematic = true;
            Destroy(this);
        }
    }

    /// <summary>Cosmetic smashables (the painting): need a hammer.</summary>
    public class PH2Breakable : PH2Interactable
    {
        bool broken;
        public override bool Passable { get { return broken; } }
        public override bool CanInteract(PH2Player p) { return !broken; }
        public override string Hint(PH2Player p) { return p.Holding(ItemKind.Hammer) ? "Smash" : "Painting"; }

        void Awake() { EnsureCollider(gameObject); }

        public override void Interact(PH2Player p)
        {
            if (!p.Holding(ItemKind.Hammer))
            {
                PH2Hud.Instance.Message("Something is odd about this painting...");
                return;
            }
            broken = true;
            PH2Audio.PlayAt("Romper_Pintura", transform.position);
            PH2Noise.Make(transform.position, 10f, gameObject);
            foreach (Renderer r in GetComponentsInChildren<Renderer>()) r.enabled = false;
            foreach (Collider c in GetComponentsInChildren<Collider>()) c.enabled = false;
            PH2Game.Instance.RevealCode("Behind the painting someone scratched numbers into the wall.");
        }
    }

    /// <summary>Noise events the killer listens to.</summary>
    public static class PH2Noise
    {
        public static System.Action<Vector3, float, GameObject> Heard;

        public static void Make(Vector3 pos, float radius, GameObject source)
        {
            if (radius <= 0f) return;
            if (Heard != null) Heard(pos, radius, source);
        }
    }
}
