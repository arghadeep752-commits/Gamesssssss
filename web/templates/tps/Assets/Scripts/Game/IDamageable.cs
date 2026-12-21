using UnityEngine;

// Anything that bullets can hurt (the player, enemies) has a script that implements this interface.
// The weapon only needs: hit.collider.GetComponentInParent<IDamageable>()
public interface IDamageable
{
    void TakeDamage(float amount, Vector3 hitPoint, Vector3 hitDirection);
}
