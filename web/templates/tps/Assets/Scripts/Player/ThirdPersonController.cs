using UnityEngine;

// Moves the player with a CharacterController, relative to where the camera looks.
// Not aiming: the character turns to face the way it runs.
// Aiming (or firing): it faces where the camera looks and strafes, and walks slower.
// It also sends values to the Animator: MoveX/MoveZ for the locomotion blend tree, Aiming, Grounded, Jump.
[RequireComponent(typeof(CharacterController))]
public class ThirdPersonController : MonoBehaviour
{
    [Header("Movement")]
    [Tooltip("Speed when running, in meters per second")]
    public float runSpeed = 5.2f;
    [Tooltip("Speed while aiming")]
    public float aimSpeed = 2.6f;
    [Tooltip("How fast the character turns to face the way it moves")]
    [Range(0.0f, 0.3f)]
    public float rotationSmoothTime = 0.1f;
    [Tooltip("Acceleration and deceleration")]
    public float speedChangeRate = 10.0f;

    [Header("Jump and Gravity")]
    public float jumpHeight = 1.1f;
    public float gravity = -18.0f;
    [Tooltip("Time before you can jump again")]
    public float jumpTimeout = 0.35f;

    [Header("Grounded check")]
    public float groundedOffset = -0.1f;
    public float groundedRadius = 0.3f;
    public LayerMask groundLayers = 1;

    [Header("References")]
    public Animator animator;
    public Transform cameraTransform;

    public bool Grounded { get; private set; }
    public bool IsAiming { get; private set; }
    // true when aiming and the character has turned to where the camera looks (ready to shoot)
    public bool FacingCamera { get; private set; }

    private CharacterController controller;
    private PlayerInputs input;
    private Health health;
    private float speed;
    private float rotationVelocity;
    private float verticalVelocity;
    private float jumpTimeoutDelta;

    void Start()
    {
        controller = GetComponent<CharacterController>();
        input = GetComponent<PlayerInputs>();
        health = GetComponent<Health>();
        if (cameraTransform == null && Camera.main != null) cameraTransform = Camera.main.transform;
        if (animator == null) animator = GetComponentInChildren<Animator>();
        if (health != null) health.Died += OnDied;
    }

    private void OnDied()
    {
        if (animator != null) animator.SetTrigger("Die");
    }

    void Update()
    {
        if (health != null && health.IsDead) return;
        GroundedCheck();
        JumpAndGravity();
        Move();
    }

    private void GroundedCheck()
    {
        Vector3 spherePosition = new Vector3(transform.position.x, transform.position.y - groundedOffset, transform.position.z);
        Grounded = controller.isGrounded || Physics.CheckSphere(spherePosition, groundedRadius, groundLayers, QueryTriggerInteraction.Ignore);
        if (animator != null) animator.SetBool("Grounded", Grounded);
    }

    private void JumpAndGravity()
    {
        if (Grounded)
        {
            if (verticalVelocity < 0.0f) verticalVelocity = -2f; // stay stuck to the ground

            if (input.jump && jumpTimeoutDelta <= 0.0f)
            {
                // the velocity needed to reach jumpHeight: v = sqrt(h * -2 * g)
                verticalVelocity = Mathf.Sqrt(jumpHeight * -2f * gravity);
                if (animator != null) animator.SetTrigger("Jump");
                jumpTimeoutDelta = jumpTimeout;
            }
            if (jumpTimeoutDelta > 0.0f) jumpTimeoutDelta -= Time.deltaTime;
        }
        input.jump = false;
        verticalVelocity += gravity * Time.deltaTime;
    }

    private void Move()
    {
        IsAiming = input.aim || input.fire;
        float targetSpeed = IsAiming ? aimSpeed : runSpeed;

        Vector2 move = input.move;
        float inputMagnitude = Mathf.Clamp01(move.magnitude);
        if (inputMagnitude < 0.05f) targetSpeed = 0.0f;
        else targetSpeed *= inputMagnitude;

        // smooth speed changes
        speed = Mathf.Lerp(speed, targetSpeed, Time.deltaTime * speedChangeRate);
        if (Mathf.Abs(speed - targetSpeed) < 0.01f) speed = targetSpeed;

        float cameraYaw = cameraTransform != null ? cameraTransform.eulerAngles.y : 0f;
        Vector3 inputDirection = new Vector3(move.x, 0.0f, move.y).normalized;

        if (IsAiming)
        {
            // face where the camera looks
            float yaw = Mathf.SmoothDampAngle(transform.eulerAngles.y, cameraYaw, ref rotationVelocity, 0.05f);
            transform.rotation = Quaternion.Euler(0.0f, yaw, 0.0f);
            FacingCamera = Mathf.Abs(Mathf.DeltaAngle(yaw, cameraYaw)) < 25f;
        }
        else if (inputMagnitude >= 0.05f)
        {
            FacingCamera = false;
            // face the way we run
            float targetRotation = Mathf.Atan2(inputDirection.x, inputDirection.z) * Mathf.Rad2Deg + cameraYaw;
            float yaw = Mathf.SmoothDampAngle(transform.eulerAngles.y, targetRotation, ref rotationVelocity, rotationSmoothTime);
            transform.rotation = Quaternion.Euler(0.0f, yaw, 0.0f);
        }

        // move relative to the camera
        Vector3 moveDirection = Quaternion.Euler(0.0f, cameraYaw, 0.0f) * inputDirection;
        controller.Move(moveDirection * (speed * Time.deltaTime) + new Vector3(0.0f, verticalVelocity, 0.0f) * Time.deltaTime);

        if (animator != null)
        {
            // the direction we move, seen from the character: x = right, z = forward (blend tree parameters)
            Vector3 local = transform.InverseTransformDirection(moveDirection) * (speed / runSpeed);
            animator.SetFloat("MoveX", local.x, 0.08f, Time.deltaTime);
            animator.SetFloat("MoveZ", local.z, 0.08f, Time.deltaTime);
            animator.SetFloat("Speed", speed);
            animator.SetBool("Aiming", IsAiming);
        }
    }
}
