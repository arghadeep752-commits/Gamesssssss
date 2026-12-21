using System.Collections;
using UnityEngine;

// A gun: fire rate, damage, ammo, reloading, spread, and its effects (muzzle flash, tracer, impact, sounds).
// The PlayerShooter (or an enemy) calls Shoot() with the point to aim at.
public class Weapon : MonoBehaviour
{
    [Header("Shooting")]
    public float damage = 18f;
    [Tooltip("Shots per second")]
    public float fireRate = 9f;
    public float range = 120f;
    [Tooltip("Random spread in degrees (hip fire)")]
    public float spread = 1.6f;
    [Tooltip("Random spread in degrees while aiming")]
    public float aimSpread = 0.35f;
    public LayerMask hitLayers = -5;

    [Header("Ammo")]
    public int magazineSize = 30;
    public int reserveAmmo = 150;
    public float reloadTime = 1.4f;

    [Header("Effects")]
    [Tooltip("An empty object at the end of the barrel")]
    public Transform muzzle;
    public ParticleSystem muzzleFlash;
    public Light muzzleLight;
    public GameObject impactPrefab;
    public LineRenderer tracerPrefab;
    public float recoilUp = 1.1f;
    public float recoilSideways = 0.45f;

    [Header("Sounds")]
    public AudioClip shotSound;
    public AudioClip reloadSound;
    public AudioClip emptySound;

    public int AmmoInMagazine { get; private set; }
    public bool IsReloading { get; private set; }

    // the shooter gets told when a bullet hits something it can damage (for the hit marker)
    public event System.Action<bool> HitDamageable;

    private float nextShotTime;
    private AudioSource audioSource;

    void Awake()
    {
        AmmoInMagazine = magazineSize;
        audioSource = GetComponent<AudioSource>();
        if (audioSource == null) audioSource = gameObject.AddComponent<AudioSource>();
        if (muzzleLight != null) muzzleLight.enabled = false;
    }

    public bool CanShoot { get { return !IsReloading && Time.time >= nextShotTime; } }

    // Shoots one bullet from the muzzle towards aimPoint. Returns true if a shot was fired.
    public bool Shoot(Vector3 aimPoint, bool aiming, GameObject owner)
    {
        if (!CanShoot) return false;
        if (AmmoInMagazine <= 0)
        {
            nextShotTime = Time.time + 0.3f;
            if (emptySound != null) audioSource.PlayOneShot(emptySound, 0.7f);
            if (reserveAmmo > 0) Reload();
            return false;
        }

        nextShotTime = Time.time + 1f / fireRate;
        AmmoInMagazine--;

        Vector3 origin = muzzle != null ? muzzle.position : transform.position;
        Vector3 direction = (aimPoint - origin).normalized;
        // a little random spread, less when aiming
        float s = aiming ? aimSpread : spread;
        direction = Quaternion.Euler(Random.Range(-s, s), Random.Range(-s, s), 0f) * direction;

        Vector3 end = origin + direction * range;
        RaycastHit hit;
        if (Physics.Raycast(origin, direction, out hit, range, hitLayers, QueryTriggerInteraction.Ignore))
        {
            end = hit.point;
            IDamageable target = hit.collider.GetComponentInParent<IDamageable>();
            bool hurt = false;
            if (target != null && (owner == null || !hit.collider.transform.IsChildOf(owner.transform)))
            {
                target.TakeDamage(damage, hit.point, direction);
                hurt = true;
            }
            if (HitDamageable != null) HitDamageable(hurt);
            if (impactPrefab != null)
            {
                GameObject impact = Instantiate(impactPrefab, hit.point + hit.normal * 0.02f, Quaternion.LookRotation(hit.normal));
                Destroy(impact, 2f);
            }
        }

        PlayEffects(origin, end);
        return true;
    }

    public void Reload()
    {
        if (IsReloading || AmmoInMagazine == magazineSize || reserveAmmo <= 0) return;
        StartCoroutine(ReloadRoutine());
    }

    private IEnumerator ReloadRoutine()
    {
        IsReloading = true;
        if (reloadSound != null) audioSource.PlayOneShot(reloadSound, 0.9f);
        yield return new WaitForSeconds(reloadTime);
        int needed = magazineSize - AmmoInMagazine;
        int taken = Mathf.Min(needed, reserveAmmo);
        AmmoInMagazine += taken;
        reserveAmmo -= taken;
        IsReloading = false;
    }

    public void AddAmmo(int amount)
    {
        reserveAmmo += amount;
    }

    private void PlayEffects(Vector3 from, Vector3 to)
    {
        if (muzzleFlash != null) muzzleFlash.Play();
        if (muzzleLight != null) StartCoroutine(FlashLight());
        if (shotSound != null)
        {
            audioSource.pitch = Random.Range(0.93f, 1.07f);
            audioSource.PlayOneShot(shotSound, 0.8f);
        }
        if (tracerPrefab != null)
        {
            LineRenderer tracer = Instantiate(tracerPrefab, from, Quaternion.identity);
            tracer.positionCount = 2;
            tracer.SetPosition(0, from);
            tracer.SetPosition(1, to);
            Destroy(tracer.gameObject, 0.05f);
        }
    }

    private IEnumerator FlashLight()
    {
        muzzleLight.enabled = true;
        yield return new WaitForSeconds(0.04f);
        muzzleLight.enabled = false;
    }
}
