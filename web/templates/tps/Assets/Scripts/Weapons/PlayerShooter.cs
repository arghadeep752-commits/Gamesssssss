using UnityEngine;

// Fires the player's weapon where the crosshair points (the center of the screen).
// The bullet leaves the gun's muzzle and flies to the point under the crosshair.
public class PlayerShooter : MonoBehaviour
{
    public Weapon weapon;
    public ThirdPersonCamera playerCamera;
    public ThirdPersonController controller;
    public Animator animator;
    [Tooltip("Layers the crosshair can hit (leave the Player layer out)")]
    public LayerMask aimLayers = -5;

    private PlayerInputs input;
    private Health health;
    private HUD hud;

    void Start()
    {
        input = GetComponent<PlayerInputs>();
        health = GetComponent<Health>();
        hud = FindObjectOfType<HUD>();
        if (weapon != null) weapon.HitDamageable += OnWeaponHit;
    }

    void Update()
    {
        if (weapon == null || (health != null && health.IsDead)) return;

        if (input.reload)
        {
            input.reload = false;
            weapon.Reload();
        }

        // wait until the character has turned towards the crosshair before the first shot
        if (input.fire && (controller == null || controller.FacingCamera))
        {
            Vector3 aimPoint = GetAimPoint();
            if (weapon.Shoot(aimPoint, input.aim, gameObject))
            {
                if (playerCamera != null) playerCamera.AddRecoil(weapon.recoilUp, weapon.recoilSideways);
                if (animator != null) animator.SetTrigger("Shoot");
            }
        }

        // reload by itself when the magazine is empty
        if (weapon.AmmoInMagazine == 0 && !weapon.IsReloading && weapon.reserveAmmo > 0) weapon.Reload();
    }

    // the world point under the crosshair
    public Vector3 GetAimPoint()
    {
        Ray ray = playerCamera != null ? playerCamera.AimRay : new Ray(transform.position + Vector3.up * 1.5f, transform.forward);
        RaycastHit hit;
        // start the ray a little in front of the camera so it doesn't hit the player
        Vector3 start = ray.origin + ray.direction * 1.2f;
        if (Physics.Raycast(start, ray.direction, out hit, weapon.range, aimLayers, QueryTriggerInteraction.Ignore))
            return hit.point;
        return ray.origin + ray.direction * weapon.range;
    }

    private void OnWeaponHit(bool hurtSomething)
    {
        if (hurtSomething && hud != null) hud.ShowHitMarker();
    }
}
