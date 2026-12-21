using UnityEngine;

// An orbit camera over the player's right shoulder. Drag on the right side of the screen to look around.
// It zooms in while aiming and moves in front of walls so they never block the view.
public class ThirdPersonCamera : MonoBehaviour
{
    [Header("Target")]
    [Tooltip("An empty object on the player at shoulder height")]
    public Transform target;
    public PlayerInputs input;
    public ThirdPersonController player;

    [Header("Orbit")]
    public float distance = 4f;
    public float aimDistance = 2.2f;
    [Tooltip("x: to the right of the player, y: up")]
    public Vector2 shoulderOffset = new Vector2(0.8f, 0.2f);
    public float minPitch = -40f;
    public float maxPitch = 70f;
    public float startPitch = 12f;

    [Header("Field of View")]
    public float normalFieldOfView = 60f;
    public float aimFieldOfView = 42f;

    [Header("Collisions")]
    public float collisionRadius = 0.25f;
    public LayerMask collisionLayers = 1;

    private Camera cam;
    private float yaw;
    private float pitch;
    private float currentDistance;
    private float aimBlend;
    private Vector2 recoil;

    // the point the camera looks at (crosshair), used by the weapon to aim
    public Ray AimRay { get { return new Ray(transform.position, transform.forward); } }

    void Start()
    {
        cam = GetComponent<Camera>();
        if (target != null) yaw = target.eulerAngles.y;
        pitch = startPitch;
        currentDistance = distance;
    }

    // a kick upwards when the weapon fires
    public void AddRecoil(float up, float sideways)
    {
        recoil += new Vector2(Random.Range(-sideways, sideways), up);
    }

    void LateUpdate()
    {
        if (target == null) return;

        Vector2 look = input != null ? input.ConsumeLook() : Vector2.zero;
        // recoil goes in quickly and the view settles back a little
        Vector2 kick = recoil * Mathf.Min(1f, Time.deltaTime * 20f);
        recoil -= kick;
        yaw += look.x + kick.x;
        pitch = Mathf.Clamp(pitch - look.y - kick.y, minPitch, maxPitch);

        bool aiming = player != null && player.IsAiming;
        aimBlend = Mathf.MoveTowards(aimBlend, aiming ? 1f : 0f, Time.deltaTime * 6f);

        Quaternion rotation = Quaternion.Euler(pitch, yaw, 0f);
        Vector3 pivot = target.position + rotation * new Vector3(shoulderOffset.x, shoulderOffset.y, 0f);
        float wanted = Mathf.Lerp(distance, aimDistance, aimBlend);

        // keep the camera in front of walls
        Vector3 back = rotation * Vector3.back;
        RaycastHit hit;
        float allowed = wanted;
        if (Physics.SphereCast(pivot, collisionRadius, back, out hit, wanted, collisionLayers, QueryTriggerInteraction.Ignore))
            allowed = Mathf.Max(0.3f, hit.distance - 0.05f);
        // snap closer at once, move away smoothly
        currentDistance = allowed < currentDistance ? allowed : Mathf.Lerp(currentDistance, allowed, Time.deltaTime * 5f);

        transform.position = pivot + back * currentDistance;
        transform.rotation = rotation;
        if (cam != null) cam.fieldOfView = Mathf.Lerp(normalFieldOfView, aimFieldOfView, aimBlend);
    }
}
