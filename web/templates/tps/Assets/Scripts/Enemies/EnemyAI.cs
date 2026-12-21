using System.Collections;
using UnityEngine;
using UnityEngine.AI;

// An enemy that hunts the player on the NavMesh and shoots when it can see them.
//   Chase: walk towards the player (NavMeshAgent.SetDestination).
//   Attack: in range and in sight -> stop, turn to the player and fire every few moments.
//   Dead: play the death animation, drop a pickup sometimes, disappear.
[RequireComponent(typeof(NavMeshAgent))]
[RequireComponent(typeof(Health))]
public class EnemyAI : MonoBehaviour
{
    public enum State { Chase, Attack, Dead }

    [Header("Senses")]
    public float attackRange = 14f;
    [Tooltip("Height of the eyes, for line of sight")]
    public float eyeHeight = 1.5f;
    public LayerMask sightBlockers = 1;

    [Header("Attack")]
    public float damage = 6f;
    [Tooltip("Seconds between shots")]
    public float fireInterval = 0.9f;
    [Range(0f, 1f)]
    public float accuracy = 0.45f;
    public Transform muzzle;
    public LineRenderer tracerPrefab;
    public AudioClip shotSound;

    [Header("Feedback")]
    public Animator animator;
    public AudioClip hurtSound;
    public AudioClip deathSound;
    public int scoreValue = 100;

    [Header("Drops")]
    [Range(0f, 1f)]
    public float dropChance = 0.35f;
    public GameObject[] dropPrefabs;

    public State state = State.Chase;

    private NavMeshAgent agent;
    private Health health;
    private Transform player;
    private Health playerHealth;
    private AudioSource audioSource;
    private float nextShot;
    private float nextRepath;
    private float stunnedUntil;

    void Start()
    {
        agent = GetComponent<NavMeshAgent>();
        health = GetComponent<Health>();
        audioSource = GetComponent<AudioSource>();
        if (animator == null) animator = GetComponentInChildren<Animator>();
        GameObject p = GameObject.FindGameObjectWithTag("Player");
        if (p != null)
        {
            player = p.transform;
            playerHealth = p.GetComponent<Health>();
        }
        health.Damaged += OnDamaged;
        health.Died += OnDied;
        nextShot = Time.time + Random.Range(0.8f, 1.6f);
    }

    void Update()
    {
        if (state == State.Dead || player == null) return;
        if (playerHealth != null && playerHealth.IsDead) { agent.isStopped = true; SetSpeed(0f); return; }

        float distance = Vector3.Distance(transform.position, player.position);
        bool canSee = distance < attackRange && CanSeePlayer();
        state = canSee ? State.Attack : State.Chase;

        if (Time.time < stunnedUntil)
        {
            agent.isStopped = true;
        }
        else if (state == State.Chase)
        {
            agent.isStopped = false;
            // finding a path costs time, so only do it a few times a second
            if (Time.time >= nextRepath)
            {
                agent.SetDestination(player.position);
                nextRepath = Time.time + 0.4f;
            }
        }
        else
        {
            agent.isStopped = true;
            FacePlayer();
            if (Time.time >= nextShot)
            {
                Shoot();
                nextShot = Time.time + fireInterval * Random.Range(0.8f, 1.3f);
            }
        }
        SetSpeed(agent.velocity.magnitude);
    }

    private void SetSpeed(float speed)
    {
        if (animator != null) animator.SetFloat("Speed", speed / Mathf.Max(0.1f, agent.speed), 0.1f, Time.deltaTime);
    }

    private bool CanSeePlayer()
    {
        Vector3 eye = transform.position + Vector3.up * eyeHeight;
        Vector3 target = player.position + Vector3.up * 1.2f;
        return !Physics.Linecast(eye, target, sightBlockers, QueryTriggerInteraction.Ignore);
    }

    private void FacePlayer()
    {
        Vector3 to = player.position - transform.position;
        to.y = 0f;
        if (to.sqrMagnitude < 0.01f) return;
        Quaternion look = Quaternion.LookRotation(to);
        transform.rotation = Quaternion.RotateTowards(transform.rotation, look, 360f * Time.deltaTime);
    }

    private void Shoot()
    {
        if (animator != null) animator.SetTrigger("Shoot");
        if (shotSound != null && audioSource != null)
        {
            audioSource.pitch = Random.Range(0.9f, 1.05f);
            audioSource.PlayOneShot(shotSound, 0.55f);
        }
        Vector3 from = muzzle != null ? muzzle.position : transform.position + Vector3.up * 1.3f;
        Vector3 target = player.position + Vector3.up * 1.1f;
        bool hits = Random.value < accuracy;
        if (!hits) target += Random.insideUnitSphere * 1.6f;
        if (hits && playerHealth != null) playerHealth.TakeDamage(damage, target, (target - from).normalized);
        if (tracerPrefab != null)
        {
            LineRenderer tracer = Instantiate(tracerPrefab, from, Quaternion.identity);
            tracer.positionCount = 2;
            tracer.SetPosition(0, from);
            tracer.SetPosition(1, target);
            Destroy(tracer.gameObject, 0.05f);
        }
    }

    private void OnDamaged(float amount, Vector3 point, Vector3 direction)
    {
        if (state == State.Dead) return;
        if (animator != null) animator.SetTrigger("Hit");
        if (hurtSound != null && audioSource != null) audioSource.PlayOneShot(hurtSound, 0.6f);
        stunnedUntil = Time.time + 0.18f;
        // when shot from far away, come and look for the player
        nextRepath = 0f;
    }

    private void OnDied()
    {
        state = State.Dead;
        agent.isStopped = true;
        agent.enabled = false;
        foreach (Collider c in GetComponentsInChildren<Collider>()) c.enabled = false;
        if (animator != null) animator.SetTrigger("Die");
        if (deathSound != null && audioSource != null) audioSource.PlayOneShot(deathSound, 0.8f);
        if (GameManager.Instance != null) GameManager.Instance.EnemyKilled(this);
        if (dropPrefabs != null && dropPrefabs.Length > 0 && Random.value < dropChance)
        {
            GameObject drop = dropPrefabs[Random.Range(0, dropPrefabs.Length)];
            if (drop != null) Instantiate(drop, transform.position + Vector3.up * 0.5f, Quaternion.identity);
        }
        Destroy(gameObject, 4f);
    }
}
