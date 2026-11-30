using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.AI;

namespace PH2
{
    /// <summary>The psychopath: patrols, hears noises, sees the player, chases and catches. Uses the original
    /// butcher model, its Animator states (Caminar, Golpear, Alerta, MirandoLaTelevision) and its ragdoll.</summary>
    public class PH2Killer : MonoBehaviour
    {
        public enum State { Sleeping, Patrol, Investigate, Chase, Attack, Stunned }
        public State state = State.Sleeping;

        NavMeshAgent agent;
        Animator anim;
        AudioSource voice, feet;
        Vector3 home;
        Quaternion homeRot;
        List<Vector3> patrol = new List<Vector3>();
        Vector3 investigatePoint, lastSeen;
        float stateTime, lostSightTime, nextLook, nextStep, nextVoice, sleepUntil;
        bool seesPlayer;
        int lastPatrol = -1;
        readonly List<Rigidbody> bones = new List<Rigidbody>();
        readonly List<Collider> boneColliders = new List<Collider>();
        Collider[] doorHits = new Collider[8];
        readonly RaycastHit[] hits = new RaycastHit[16];
        float baseOffset = 0.9f;
        string currentAnim = "";
        public bool Ready { get; private set; }

        void Awake()
        {
            agent = GetComponent<NavMeshAgent>();
            if (agent == null) agent = gameObject.AddComponent<NavMeshAgent>();
            agent.enabled = false;
            baseOffset = agent.baseOffset;
            anim = GetComponent<Animator>();
            Rigidbody rb = GetComponent<Rigidbody>();
            if (rb != null) { rb.isKinematic = true; rb.useGravity = false; }
            foreach (Rigidbody b in GetComponentsInChildren<Rigidbody>(true))
            {
                if (b.gameObject == gameObject) continue;
                bones.Add(b);
                b.isKinematic = true;
                b.useGravity = true;
            }
            foreach (Collider c in GetComponentsInChildren<Collider>(true))
            {
                if (c.gameObject == gameObject) continue;
                boneColliders.Add(c);
                c.enabled = false;
            }
            foreach (CharacterJoint j in GetComponentsInChildren<CharacterJoint>(true)) j.enableProjection = true;
            voice = gameObject.AddComponent<AudioSource>();
            feet = gameObject.AddComponent<AudioSource>();
            foreach (AudioSource a in new[] { voice, feet })
            {
                a.spatialBlend = 1f;
                a.rolloffMode = AudioRolloffMode.Linear;
                a.minDistance = 1.5f;
                a.maxDistance = 28f;
                a.playOnAwake = false;
            }
            Transform vista = PH2Find.Deep(transform, "Vista");
            if (vista != null)
            {
                foreach (Renderer r in vista.GetComponents<Renderer>()) r.enabled = false;
                foreach (Collider c in vista.GetComponents<Collider>()) c.enabled = false;
            }
            home = transform.position;
            homeRot = transform.rotation;
            PH2Noise.Heard += OnNoise;
        }

        void OnDestroy()
        {
            PH2Noise.Heard -= OnNoise;
        }

        public void Init(List<Vector3> points)
        {
            patrol = points;
            NavMeshHit hit;
            if (NavMesh.SamplePosition(home, out hit, 3f, NavMesh.AllAreas)) home = hit.position;
            agent.enabled = true;
            agent.Warp(home);
            agent.baseOffset = baseOffset;
            agent.radius = 0.3f;
            agent.height = 1.8f;
            agent.acceleration = 14f;
            agent.angularSpeed = 540f;
            agent.stoppingDistance = 0.3f;
            agent.autoBraking = true;
            agent.obstacleAvoidanceType = ObstacleAvoidanceType.LowQualityObstacleAvoidance;
            Ready = agent.isOnNavMesh;
            Sleep(PH2Settings.KillerSleep);
        }

        void Sleep(float seconds)
        {
            state = State.Sleeping;
            sleepUntil = Time.time + seconds;
            if (agent.isOnNavMesh) agent.isStopped = true;
            Play("MirandoLaTelevision", 1f);
        }

        public void ResetHome(float sleep)
        {
            StopAllCoroutines();
            SetRagdoll(false);
            if (agent.enabled && agent.isOnNavMesh) agent.Warp(home);
            else transform.position = home;
            transform.rotation = homeRot;
            seesPlayer = false;
            Sleep(sleep);
        }

        // ------------------------------------------------------------------------------ senses
        void OnNoise(Vector3 pos, float radius, GameObject source)
        {
            if (!Ready || state == State.Stunned || state == State.Attack || state == State.Chase) return;
            if (source != null && PH2Find.IsUnder(source.transform, transform)) return;
            float d = Vector3.Distance(pos, transform.position);
            if (d > radius) return;
            if (state == State.Sleeping)
            {
                PH2Hud.Instance.Message("Something woke him up...", 2.5f);
                PH2Audio.PlayAt("Voz_" + Random.Range(1, 7), transform.position, 1f, 30f);
            }
            investigatePoint = pos;
            SetState(State.Investigate);
        }

        bool CanSeePlayer()
        {
            PH2Player p = PH2Player.Instance;
            if (p == null || p.HiddenIn != null || p.InputLocked) return false;
            Vector3 eye = transform.position + Vector3.up * (1.68f - baseOffset);
            Vector3 target = p.EyePosition + Vector3.down * 0.2f;
            Vector3 to = target - eye;
            float dist = to.magnitude;
            float range = p.Crouching ? 9f : 14f;
            if (dist > range) return false;
            float angle = Vector3.Angle(transform.forward, to);
            bool close = dist < 2.2f;
            if (angle > 65f && !close) return false;
            int n = Physics.RaycastNonAlloc(eye, to / dist, hits, dist, ~0, QueryTriggerInteraction.Ignore);
            for (int i = 0; i < n; i++)
            {
                Collider c = hits[i].collider;
                if (PH2Find.IsUnder(c.transform, transform) || PH2Find.IsUnder(c.transform, p.transform)) continue;
                if (c.GetComponentInParent<PH2Item>() != null) continue;
                return false;
            }
            return true;
        }

        // ------------------------------------------------------------------------------ brain
        void SetState(State s)
        {
            state = s;
            stateTime = Time.time;
            if (!agent.isOnNavMesh) return;
            agent.isStopped = false;
            switch (s)
            {
                case State.Patrol:
                    agent.speed = PH2Settings.KillerWalk;
                    agent.SetDestination(NextPatrol());
                    break;
                case State.Investigate:
                    agent.speed = PH2Settings.KillerWalk * 1.35f;
                    agent.SetDestination(Snap(investigatePoint));
                    break;
                case State.Chase:
                    agent.speed = PH2Settings.KillerRun;
                    break;
            }
        }

        Vector3 Snap(Vector3 p)
        {
            NavMeshHit hit;
            return NavMesh.SamplePosition(p, out hit, 2.5f, NavMesh.AllAreas) ? hit.position : p;
        }

        Vector3 NextPatrol()
        {
            if (patrol.Count == 0) return home;
            int i = Random.Range(0, patrol.Count);
            if (i == lastPatrol) i = (i + 1) % patrol.Count;
            // now and then, check on the player's room
            if (PH2Player.Instance != null && Random.value < 0.3f)
            {
                lastPatrol = -1;
                return Snap(PH2Player.Instance.transform.position + Random.insideUnitSphere * 3f);
            }
            lastPatrol = i;
            return Snap(patrol[i]);
        }

        void Update()
        {
            if (!Ready) return;
            PH2Player p = PH2Player.Instance;
            if (state == State.Stunned || state == State.Attack) return;
            if (state == State.Sleeping)
            {
                if (Time.time > sleepUntil)
                {
                    PH2Audio.PlayAt("Voz_" + Random.Range(1, 7), transform.position, 1f, 30f);
                    SetState(State.Patrol);
                }
                return;
            }

            if (Time.time > nextLook)
            {
                nextLook = Time.time + 0.15f;
                seesPlayer = CanSeePlayer();
                if (seesPlayer && p != null)
                {
                    lastSeen = p.transform.position;
                    lostSightTime = Time.time;
                    if (state != State.Chase)
                    {
                        SetState(State.Chase);
                        PH2Game.Instance.OnChaseStarted();
                        PH2Audio.PlayAt(Random.value < 0.5f ? "Grito_2" : "Voz_" + Random.Range(1, 7), transform.position, 1f, 35f);
                    }
                }
            }

            switch (state)
            {
                case State.Patrol:
                    if (Arrived()) agent.SetDestination(NextPatrol());
                    break;
                case State.Investigate:
                    if (Arrived())
                    {
                        agent.isStopped = true;
                        if (Time.time - stateTime > 1f && currentAnim != "Alerta") Play("Alerta", 1f);
                        if (Time.time - stateTime > 6f) SetState(State.Patrol);
                    }
                    else if (Time.time - stateTime > 20f) SetState(State.Patrol);
                    break;
                case State.Chase:
                    if (p != null)
                    {
                        Vector3 goal = seesPlayer ? p.transform.position : lastSeen;
                        agent.SetDestination(Snap(goal));
                        float d = Vector3.Distance(transform.position, p.transform.position);
                        if (seesPlayer && d < 1.35f && Mathf.Abs(p.transform.position.y - transform.position.y) < 1.6f)
                        {
                            StartCoroutine(AttackRoutine());
                            return;
                        }
                        if (p.HiddenIn != null && d < 2.5f && Time.time - lostSightTime < 1.2f)
                        {
                            // saw the player climb in: drag them out
                            StartCoroutine(AttackRoutine());
                            return;
                        }
                        if (!seesPlayer && Time.time - lostSightTime > 5f)
                        {
                            investigatePoint = lastSeen;
                            SetState(State.Investigate);
                            PH2Game.Instance.OnChaseEnded();
                        }
                    }
                    if (Time.time > nextVoice)
                    {
                        nextVoice = Time.time + Random.Range(4f, 8f);
                        AudioClip c = PH2Assets.Clip("Voz_" + Random.Range(1, 7));
                        if (c != null) voice.PlayOneShot(c, 0.9f);
                    }
                    break;
            }
            OpenDoorsAhead();
            Animate();
        }

        bool Arrived()
        {
            if (agent.pathPending) return false;
            return agent.remainingDistance <= agent.stoppingDistance + 0.25f;
        }

        void OpenDoorsAhead()
        {
            Vector3 probe = transform.position + Vector3.up * 1f + transform.forward * 0.8f;
            int n = Physics.OverlapSphereNonAlloc(probe, 0.9f, doorHits, ~0, QueryTriggerInteraction.Ignore);
            for (int i = 0; i < n; i++)
            {
                PH2Door d = doorHits[i].GetComponentInParent<PH2Door>();
                if (d != null && !d.IsOpen) d.OpenAwayFrom(transform.position);
            }
        }

        void Animate()
        {
            float v = agent.velocity.magnitude;
            if (state == State.Investigate && agent.isStopped) return;
            if (v > 0.15f)
            {
                Play("Caminar", Mathf.Clamp(v / 1.1f, 0.6f, 2.6f));
                if (Time.time > nextStep)
                {
                    nextStep = Time.time + Mathf.Clamp(0.95f / Mathf.Max(0.5f, v), 0.28f, 0.8f);
                    AudioClip c = PH2Assets.Clip("STEPS Wood_ Creaky_ Run 0" + Random.Range(1, 10));
                    if (c != null) feet.PlayOneShot(c, 0.9f);
                }
            }
            else if (currentAnim == "Caminar")
            {
                Play("Alerta", 1f);
            }
        }

        void Play(string st, float speed)
        {
            if (anim == null) return;
            anim.speed = speed;
            if (currentAnim == st) return;
            currentAnim = st;
            int estado = st == "Alerta" ? 1 : st == "Golpear" ? 2 : 0;
            foreach (AnimatorControllerParameter prm in anim.parameters)
                if (prm.name == "Estado") anim.SetInteger("Estado", estado);
            int h = Animator.StringToHash(st);
            if (anim.HasState(0, h)) anim.CrossFadeInFixedTime(h, 0.2f, 0);
        }

        IEnumerator AttackRoutine()
        {
            state = State.Attack;
            PH2Player p = PH2Player.Instance;
            agent.isStopped = true;
            agent.velocity = Vector3.zero;
            p.InputLocked = true;
            Vector3 to = p.transform.position - transform.position;
            to.y = 0;
            if (to.sqrMagnitude > 0.01f) transform.rotation = Quaternion.LookRotation(to);
            Play("Golpear", 1.2f);
            PH2Audio.PlayAt("Grito_Y_Musica", transform.position, 1f, 40f);
            // turn the player's view to the killer
            float t = 0;
            Quaternion startYaw = p.transform.rotation;
            Vector3 back = transform.position - p.transform.position;
            back.y = 0;
            Quaternion lookYaw = back.sqrMagnitude > 0.001f ? Quaternion.LookRotation(back) : startYaw;
            while (t < 0.5f)
            {
                t += Time.deltaTime;
                p.transform.rotation = Quaternion.Slerp(startYaw, lookYaw, t / 0.5f);
                yield return null;
            }
            yield return new WaitForSeconds(0.6f);
            PH2Game.Instance.OnCaught();
        }

        // ------------------------------------------------------------------------------ stun
        public void Stun(float seconds)
        {
            if (state == State.Stunned) return;
            StopAllCoroutines();
            StartCoroutine(StunRoutine(seconds));
        }

        IEnumerator StunRoutine(float seconds)
        {
            state = State.Stunned;
            if (agent.isOnNavMesh) agent.isStopped = true;
            PH2Audio.PlayAt("Grito_2", transform.position, 1f, 35f);
            SetRagdoll(true);
            PH2Game.Instance.OnChaseEnded();
            yield return new WaitForSeconds(seconds);
            SetRagdoll(false);
            if (agent.isOnNavMesh) agent.Warp(home);
            transform.rotation = homeRot;
            PH2Hud.Instance.Message("You hear him moving again...", 3f);
            Sleep(2f);
        }

        void SetRagdoll(bool on)
        {
            if (anim != null) anim.enabled = !on;
            foreach (Rigidbody b in bones) b.isKinematic = !on;
            foreach (Collider c in boneColliders) c.enabled = on;
            if (!on && anim != null)
            {
                anim.Rebind();
                anim.Update(0f);
                currentAnim = "";
            }
        }
    }
}
