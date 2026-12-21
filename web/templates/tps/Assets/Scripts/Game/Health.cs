using UnityEngine;
using UnityEngine.Events;

// Health for the player and the enemies. Other scripts listen to OnDamaged and OnDied.
public class Health : MonoBehaviour, IDamageable
{
    public float maxHealth = 100f;
    [Tooltip("Seconds after being hurt when no more damage is taken")]
    public float invulnerableTime = 0f;

    [Header("Events")]
    public UnityEvent onDied;

    public float Current { get; private set; }
    public bool IsDead { get; private set; }
    public float Fraction { get { return maxHealth > 0f ? Current / maxHealth : 0f; } }

    // amount, hit point, direction of the hit
    public event System.Action<float, Vector3, Vector3> Damaged;
    public event System.Action Died;

    private float lastHitTime = -100f;

    void Awake()
    {
        Current = maxHealth;
    }

    public void TakeDamage(float amount, Vector3 hitPoint, Vector3 hitDirection)
    {
        if (IsDead || amount <= 0f) return;
        if (Time.time - lastHitTime < invulnerableTime) return;
        lastHitTime = Time.time;

        Current = Mathf.Max(0f, Current - amount);
        if (Damaged != null) Damaged(amount, hitPoint, hitDirection);

        if (Current <= 0f)
        {
            IsDead = true;
            if (Died != null) Died();
            onDied.Invoke();
        }
    }

    public void Heal(float amount)
    {
        if (IsDead) return;
        Current = Mathf.Min(maxHealth, Current + amount);
    }
}
