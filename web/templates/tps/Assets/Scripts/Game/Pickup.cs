using UnityEngine;

// Health or ammo lying on the ground. Spins, bobs, and is collected when the player walks into it.
// Needs a trigger collider (Is Trigger ticked).
public class Pickup : MonoBehaviour
{
    public enum Kind { Health, Ammo }

    public Kind kind = Kind.Health;
    public float healthAmount = 35f;
    public int ammoAmount = 45;
    public AudioClip pickupSound;
    public float lifetime = 25f;

    private Vector3 startPosition;

    void Start()
    {
        startPosition = transform.position;
        Destroy(gameObject, lifetime);
    }

    void Update()
    {
        transform.Rotate(0f, 90f * Time.deltaTime, 0f, Space.World);
        transform.position = startPosition + Vector3.up * (0.15f + Mathf.Sin(Time.time * 3f) * 0.08f);
    }

    void OnTriggerEnter(Collider other)
    {
        if (!other.CompareTag("Player")) return;
        if (kind == Kind.Health)
        {
            Health h = other.GetComponent<Health>();
            if (h == null || h.IsDead || h.Current >= h.maxHealth) return;
            h.Heal(healthAmount);
        }
        else
        {
            PlayerShooter s = other.GetComponent<PlayerShooter>();
            if (s == null || s.weapon == null) return;
            s.weapon.AddAmmo(ammoAmount);
        }
        if (pickupSound != null) AudioSource.PlayClipAtPoint(pickupSound, transform.position, 0.9f);
        Destroy(gameObject);
    }
}
