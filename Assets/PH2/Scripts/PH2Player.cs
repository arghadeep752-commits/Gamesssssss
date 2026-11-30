using System.Collections.Generic;
using UnityEngine;

namespace PH2
{
    /// <summary>First-person player on the original "Jugador" rig: walk, look, crouch, use, carry one item.</summary>
    public class PH2Player : MonoBehaviour
    {
        public static PH2Player Instance { get; private set; }

        CharacterController cc;
        Transform rig, head, cam, hand;
        Camera camera3d;
        float yaw, pitch, vy;
        Vector3 lastSafe; bool hasSafe;
        float rigStandY = 0.65f, rigCrouchY = 0.12f, rigY;
        public bool Crouching { get; private set; }
        public bool InputLocked { get; set; }
        public PH2HideSpot HiddenIn { get; private set; }
        public bool CarryingGirl { get; private set; }
        public PH2Item Held { get; private set; }
        public int Shells { get; private set; }
        public int Darts { get; private set; }
        public PH2Interactable Target { get; private set; }
        PH2Girl girl;
        Dictionary<string, Transform> heldModels = new Dictionary<string, Transform>();
        AudioSource steps;
        float stepDist;
        readonly RaycastHit[] hits = new RaycastHit[16];

        public Camera Cam { get { return camera3d; } }
        public Vector3 EyePosition { get { return cam != null ? cam.position : transform.position + Vector3.up * 0.6f; } }

        public string HeldName
        {
            get
            {
                if (CarryingGirl) return "The girl";
                return Held != null ? Held.displayName : "";
            }
        }

        void Awake()
        {
            Instance = this;
            cc = GetComponent<CharacterController>();
            if (cc == null) cc = gameObject.AddComponent<CharacterController>();
            cc.height = 1.7f;
            cc.radius = 0.28f;
            cc.center = new Vector3(0, -0.05f, 0);
            cc.stepOffset = 0.3f;
            cc.slopeLimit = 50f;
            cc.skinWidth = 0.04f;
            cc.minMoveDistance = 0f;
            foreach (Rigidbody rb in GetComponentsInChildren<Rigidbody>()) rb.isKinematic = true;
            foreach (Collider c in GetComponentsInChildren<Collider>())
                if (c != cc) c.enabled = false;

            rig = PH2Find.Deep(transform, "Camara_Padre");
            head = PH2Find.Deep(transform, "PlayerHead");
            cam = PH2Find.Deep(transform, "MainCamera");
            hand = PH2Find.Deep(transform, "Objetos_En_Mano");
            Transform anim = PH2Find.Deep(transform, "Camara_Con_Animacion");
            foreach (Animator a in GetComponentsInChildren<Animator>(true)) a.enabled = false;
            if (rig != null) { rig.localRotation = Quaternion.identity; rigStandY = 0.65f; rig.localPosition = new Vector3(0, rigStandY, 0); }
            if (anim != null) { anim.localPosition = Vector3.zero; anim.localRotation = Quaternion.identity; }
            if (head == null) head = rig != null ? rig : transform;
            if (cam != null)
            {
                camera3d = cam.GetComponent<Camera>();
                cam.localPosition = new Vector3(0, 0, 0.02f);
                cam.localRotation = Quaternion.identity;
            }
            if (camera3d == null) camera3d = Camera.main;
            if (camera3d != null)
            {
                camera3d.nearClipPlane = 0.05f;
                camera3d.farClipPlane = 45f;
                camera3d.useOcclusionCulling = false;
                camera3d.fieldOfView = 68f;
                camera3d.tag = "MainCamera";
            }
            if (hand != null)
            {
                foreach (Transform t in hand)
                {
                    heldModels[t.name] = t;
                    t.gameObject.SetActive(false);
                    foreach (Collider c in t.GetComponentsInChildren<Collider>(true)) c.enabled = false;
                    foreach (Rigidbody rb in t.GetComponentsInChildren<Rigidbody>(true)) rb.isKinematic = true;
                    foreach (MonoBehaviour mb in t.GetComponentsInChildren<MonoBehaviour>(true)) mb.enabled = false;
                }
            }
            steps = gameObject.AddComponent<AudioSource>();
            steps.spatialBlend = 0f;
            steps.volume = 0.35f;
            yaw = transform.eulerAngles.y;
            rigY = rigStandY;
        }

        void Start()
        {
            PH2Hud hud = PH2Hud.Instance;
            hud.OnUse += Use;
            hud.OnDrop += Drop;
            hud.OnThrow += Throw;
            hud.OnShoot += Shoot;
            hud.OnCrouch += ToggleCrouch;
            RefreshHud();
        }

        public void PlaceAt(Vector3 pos, float yawDeg)
        {
            bool was = cc.enabled;
            cc.enabled = false;
            transform.position = pos;
            yaw = yawDeg;
            pitch = 0;
            transform.rotation = Quaternion.Euler(0, yaw, 0);
            if (head != null) head.localRotation = Quaternion.identity;
            cc.enabled = was;
            vy = 0;
        }

        void Update()
        {
            PH2Hud hud = PH2Hud.Instance;
            if (hud == null) return;
            Vector2 look = hud.ConsumeLook();
            if (InputLocked || hud.Paused)
            {
                hud.SetUse(false, "");
                return;
            }
            float sens = 0.16f * PH2Settings.Sensitivity * (1280f / Mathf.Max(640f, Screen.width));
            yaw += look.x * sens;
            pitch = Mathf.Clamp(pitch - look.y * sens, -75f, 80f);
            transform.rotation = Quaternion.Euler(0, yaw, 0);
            if (HiddenIn != null)
            {
                pitch = Mathf.Clamp(pitch, -25f, 25f);
                if (head != null) head.localRotation = Quaternion.Euler(pitch, 0, 0);
                UpdateTarget(hud);
                return;
            }
            if (head != null) head.localRotation = Quaternion.Euler(pitch, 0, 0);

            Vector2 mv = hud.Move;
            float speed = PH2Settings.PlayerSpeed * (Crouching ? 0.45f : 1f) * (CarryingGirl ? 0.75f : 1f);
            Vector3 dir = transform.right * mv.x + transform.forward * mv.y;
            if (dir.sqrMagnitude > 1f) dir.Normalize();
            float fy = PH2Game.Instance != null && PH2Game.Instance.Layout != null ? PH2Game.Instance.Layout.floorY : -0.46f;
            if (cc.isGrounded && transform.position.y > fy) { lastSafe = transform.position; hasSafe = true; }
            if (transform.position.y < fy - 3f && hasSafe) { PlaceAt(lastSafe + Vector3.up * 0.05f, yaw); return; }
            if (cc.isGrounded && vy < 0) vy = -2f;
            vy += Physics.gravity.y * Time.deltaTime;
            Vector3 move = dir * speed + Vector3.up * vy;
            if (cc.enabled) cc.Move(move * Time.deltaTime);

            float target = Crouching ? rigCrouchY : rigStandY;
            rigY = Mathf.MoveTowards(rigY, target, 2.5f * Time.deltaTime);
            if (rig != null)
            {
                float bob = 0f;
                float hv = new Vector2(cc.velocity.x, cc.velocity.z).magnitude;
                if (hv > 0.3f && cc.isGrounded) bob = Mathf.Sin(Time.time * (Crouching ? 6f : 10f)) * 0.025f * Mathf.Clamp01(hv / 3f);
                rig.localPosition = new Vector3(0, rigY + bob, 0);
                Footsteps(hv);
            }
            UpdateTarget(hud);
        }

        void Footsteps(float hv)
        {
            if (!cc.isGrounded || hv < 0.3f) return;
            stepDist += hv * Time.deltaTime;
            float stride = Crouching ? 0.75f : 0.62f;
            if (stepDist < stride) return;
            stepDist = 0;
            AudioClip c = PH2Assets.Clip("STEPS Wood_ Dense_ Walk 0" + Random.Range(1, 9));
            if (c != null) steps.PlayOneShot(c, Crouching ? 0.35f : 0.8f);
        }

        // --------------------------------------------------------------------------------- targeting
        void UpdateTarget(PH2Hud hud)
        {
            Target = null;
            if (cam == null) return;
            Ray r = new Ray(cam.position, cam.forward);
            int n = Physics.RaycastNonAlloc(r, hits, 2.4f, ~0, QueryTriggerInteraction.Collide);
            System.Array.Sort(hits, 0, n, HitComparer.Instance);
            float firstSolid = float.MaxValue;
            for (int i = 0; i < n; i++)
            {
                Collider c = hits[i].collider;
                if (c == null || PH2Find.IsUnder(c.transform, transform)) continue;
                PH2Interactable it = c.GetComponentInParent<PH2Interactable>();
                if (it != null && it.Passable) continue;
                if (c.isTrigger && it == null) continue;
                if (it == null)
                {
                    if (!c.isTrigger) firstSolid = Mathf.Min(firstSolid, hits[i].distance);
                    if (hits[i].distance > firstSolid + 0.05f) break;
                    continue;
                }
                if (hits[i].distance > firstSolid + 0.25f) break;
                if (HiddenIn != null && it != HiddenIn) continue;
                if (!it.CanInteract(this)) continue;
                Target = it;
                break;
            }
            hud.SetUse(Target != null, Target != null ? Target.Hint(this) : "");
        }

        class HitComparer : IComparer<RaycastHit>
        {
            public static readonly HitComparer Instance = new HitComparer();
            public int Compare(RaycastHit a, RaycastHit b) { return a.distance.CompareTo(b.distance); }
        }

        // --------------------------------------------------------------------------------- actions
        void Use()
        {
            if (InputLocked) return;
            if (Target != null) Target.Interact(this);
            RefreshHud();
        }

        public bool Holding(ItemKind k)
        {
            if (k == ItemKind.Shotgun) return Held != null && Held.kind == ItemKind.Shotgun && Shells > 0;
            return Held != null && Held.kind == k;
        }

        public void PickUp(PH2Item item)
        {
            if (CarryingGirl)
            {
                PH2Hud.Instance.Message("Your hands are full. Get her out first.");
                return;
            }
            PH2Audio.Play2D("Agarrar_Objeto", 0.8f);
            if (item.kind == ItemKind.Shell)
            {
                Shells++;
                item.gameObject.SetActive(false);
                PH2Hud.Instance.Message("Shotgun shell (" + Shells + ")");
                RefreshHud();
                return;
            }
            if (item.kind == ItemKind.Dart)
            {
                Darts++;
                item.gameObject.SetActive(false);
                PH2Hud.Instance.Message("Tranquilizer dart (" + Darts + ")");
                RefreshHud();
                return;
            }
            if (item.kind == ItemKind.Code)
            {
                item.gameObject.SetActive(false);
                PH2Game.Instance.RevealCode("A note with numbers on it. Maybe it opens the safe in the bathroom.");
                RefreshHud();
                return;
            }
            if (Held != null) DropAt(Held, item.transform.position, item.transform.rotation);
            Held = item;
            item.gameObject.SetActive(false);
            ShowHeld(item.heldModel);
            PH2Hud.Instance.Message(item.displayName, 2f);
            RefreshHud();
        }

        void ShowHeld(string model)
        {
            foreach (KeyValuePair<string, Transform> kv in heldModels) kv.Value.gameObject.SetActive(false);
            Transform t;
            if (!string.IsNullOrEmpty(model) && heldModels.TryGetValue(model, out t)) t.gameObject.SetActive(true);
        }

        public void ConsumeHeld()
        {
            if (Held == null) return;
            Held = null;
            ShowHeld(null);
            RefreshHud();
        }

        void Drop()
        {
            if (InputLocked || Held == null) return;
            Vector3 p = cam.position + Vector3.ProjectOnPlane(cam.forward, Vector3.up).normalized * 0.7f;
            RaycastHit hit;
            if (Physics.Raycast(cam.position, (p - cam.position).normalized, out hit, 0.8f, ~0, QueryTriggerInteraction.Ignore))
                p = hit.point - (p - cam.position).normalized * 0.2f;
            if (Physics.Raycast(p, Vector3.down, out hit, 3f, ~0, QueryTriggerInteraction.Ignore)) p = hit.point + Vector3.up * 0.03f;
            DropAt(Held, p, Quaternion.Euler(0, yaw + 90f, 0));
            Held = null;
            ShowHeld(null);
            PH2Audio.PlayAt("Caida_Objeto_1", p, 0.6f);
            RefreshHud();
        }

        void DropAt(PH2Item item, Vector3 p, Quaternion rot)
        {
            item.transform.SetParent(item.homeParent, true);
            item.transform.SetPositionAndRotation(p, rot);
            item.gameObject.SetActive(true);
            item.Body.isKinematic = true;
        }

        public void DropHeldHere()
        {
            if (Held != null)
            {
                Vector3 p = transform.position;
                RaycastHit hit;
                if (Physics.Raycast(p, Vector3.down, out hit, 3f, ~0, QueryTriggerInteraction.Ignore)) p = hit.point + Vector3.up * 0.03f;
                DropAt(Held, p, Quaternion.Euler(0, yaw, 0));
                Held = null;
            }
            if (CarryingGirl && girl != null)
            {
                girl.SetCarried(false);
                CarryingGirl = false;
            }
            ShowHeld(null);
            RefreshHud();
        }

        void Throw()
        {
            if (InputLocked || Held == null || !Held.Throwable) return;
            PH2Item item = Held;
            Held = null;
            ShowHeld(null);
            item.transform.SetParent(item.homeParent, true);
            item.transform.position = cam.position + cam.forward * 0.45f + Vector3.down * 0.1f;
            item.transform.rotation = Random.rotation;
            item.gameObject.SetActive(true);
            foreach (Collider c in item.GetComponentsInChildren<Collider>()) c.isTrigger = false;
            Rigidbody rb = item.Body;
            rb.isKinematic = false;
            rb.useGravity = true;
            rb.collisionDetectionMode = CollisionDetectionMode.ContinuousDynamic;
            rb.linearVelocity = cam.forward * 9f + Vector3.up * 1.2f;
            rb.angularVelocity = Random.insideUnitSphere * 8f;
            PH2Thrown th = item.gameObject.GetComponent<PH2Thrown>();
            if (th == null) th = item.gameObject.AddComponent<PH2Thrown>();
            th.item = item;
            PH2Audio.Play2D("Seleccionar_2", 0.4f);
            RefreshHud();
        }

        void Shoot()
        {
            if (InputLocked) return;
            bool shotgun = Held != null && Held.kind == ItemKind.Shotgun;
            bool blowgun = Held != null && Held.kind == ItemKind.Blowgun;
            if (shotgun && Shells <= 0) { PH2Hud.Instance.Message("No shells. Find shotgun shells."); return; }
            if (blowgun && Darts <= 0) { PH2Hud.Instance.Message("No darts left."); return; }
            if (!shotgun && !blowgun) return;
            if (shotgun) Shells--; else Darts--;
            PH2Audio.Play2D(shotgun ? "Escopeta_Disparo" : "Disparar_Dardo", 1f);
            PH2Noise.Make(transform.position, shotgun ? 40f : 3f, gameObject);
            Ray r = new Ray(cam.position, cam.forward);
            int n = Physics.RaycastNonAlloc(r, hits, 30f, ~0, QueryTriggerInteraction.Collide);
            System.Array.Sort(hits, 0, n, HitComparer.Instance);
            for (int i = 0; i < n; i++)
            {
                Collider c = hits[i].collider;
                if (c == null || PH2Find.IsUnder(c.transform, transform)) continue;
                PH2Killer k = c.GetComponentInParent<PH2Killer>();
                if (k != null)
                {
                    k.Stun(shotgun ? 35f : 22f);
                    PH2Hud.Instance.Message(shotgun ? "You shot him! He's down... for now." : "The dart hit him. He's falling asleep.");
                    break;
                }
                PH2Lock l = c.GetComponentInParent<PH2Lock>();
                if (l != null && shotgun && l.id == 6 && !l.removed)
                {
                    l.Remove();
                    break;
                }
                if (!c.isTrigger) break;
            }
            if (shotgun && Shells == 0) PH2Audio.Play2D("Escopeta_Recarga", 0.3f);
            RefreshHud();
        }

        void ToggleCrouch()
        {
            if (InputLocked || HiddenIn != null) return;
            if (Crouching)
            {
                // stand only if there is room above
                if (Physics.SphereCast(transform.position, 0.25f, Vector3.up, out RaycastHit h, 0.9f, ~0, QueryTriggerInteraction.Ignore)
                    && !PH2Find.IsUnder(h.collider.transform, transform)) return;
                Crouching = false;
                cc.height = 1.7f;
                cc.center = new Vector3(0, -0.05f, 0);
            }
            else
            {
                Crouching = true;
                cc.height = 1.0f;
                cc.center = new Vector3(0, -0.4f, 0);
            }
            PH2Hud.Instance.SetCrouch(Crouching);
        }

        public void CarryGirl(PH2Girl g)
        {
            if (Held != null) DropHeldHere();
            girl = g;
            CarryingGirl = true;
            g.SetCarried(true);
            ShowHeld("Agarrando_Mujer");
            PH2Audio.Play2D("Agarrar_Chica", 1f);
            PH2Game.Instance.OnGirlTaken();
            RefreshHud();
        }

        public void Hide(PH2HideSpot spot)
        {
            HiddenIn = spot;
            cc.enabled = false;
            transform.position = spot.inside + Vector3.up * 0.9f;
            yaw = spot.facing.eulerAngles.y;
            pitch = 0;
            transform.rotation = Quaternion.Euler(0, yaw, 0);
            if (rig != null) rig.localPosition = new Vector3(0, rigStandY, 0);
            PH2Audio.Play2D("Baul_Abrir", 0.6f);
            PH2Hud.Instance.Message("You are hiding. He won't find you unless he saw you get in.");
            RefreshHud();
        }

        public void Unhide()
        {
            if (HiddenIn == null) return;
            Vector3 o = HiddenIn.outside + Vector3.up * 0.92f;
            HiddenIn = null;
            transform.position = o;
            cc.enabled = true;
            PH2Audio.Play2D("Baul_Abrir", 0.6f);
            RefreshHud();
        }

        public void ResetForNewDay(Vector3 pos, float yawDeg)
        {
            if (HiddenIn != null) { HiddenIn = null; cc.enabled = true; }
            DropHeldHere();
            if (Crouching) ToggleCrouch();
            Crouching = false;
            cc.height = 1.7f;
            cc.center = new Vector3(0, -0.05f, 0);
            PlaceAt(pos, yawDeg);
        }

        public void RefreshHud()
        {
            PH2Hud hud = PH2Hud.Instance;
            if (hud == null) return;
            string name = HeldName;
            hud.SetHeld(name, Held != null && Held.Throwable, Held != null);
            bool shotgun = Held != null && Held.kind == ItemKind.Shotgun;
            bool blowgun = Held != null && Held.kind == ItemKind.Blowgun;
            hud.SetShoot(shotgun || blowgun, shotgun ? "Shells: " + Shells : blowgun ? "Darts: " + Darts : (Shells > 0 ? "Shells: " + Shells : (Darts > 0 ? "Darts: " + Darts : "")));
            hud.SetCrouchVisible(HiddenIn == null);
            hud.SetCrouch(Crouching);
        }
    }
}
