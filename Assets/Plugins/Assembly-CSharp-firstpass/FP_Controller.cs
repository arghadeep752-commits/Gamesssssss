using UnityEngine;

public class FP_Controller : MonoBehaviour
{
	public bool canControl;

	public bool esconderCursor;

	public float gravity;

	public float walkSpeed;

	public float runSpeed;

	public float jumpForce;

	public float crouchSpeed;

	public float crouchHeight;

	[HideInInspector]
	public bool enMovimiento;

	public KeyCode crouchKey;

	public KeyCode runKey;

	public KeyCode jumpKey;

	public bool airControl;

	public bool canCrouch;

	public bool canJump;

	public bool canRun;

	[HideInInspector]
	public CharacterController controller;

	private Vector3 moveDirection;

	private Vector3 contactPoint;

	private Vector3 hitNormal;

	private AudioSource JumpLandSource;

	private FP_FootSteps footSteps;

	private Transform myTransform;

	private FP_Input playerInput;

	private RaycastHit hit;

	private bool playerControl;

	private bool isCrouching;

	private bool grounded;

	private bool sliding;

	[HideInInspector]
	public bool crouch;

	private bool jump;

	private bool run;

	private int antiBunnyHopFactor;

	private int jumpTimer;

	private int landTimer;

	private int jumpState;

	private int runState;

	private float antiBumpFactor;

	private float inputModifyFactor;

	private float slideSpeed;

	private float minCrouchHeight;

	private float inputX;

	private float inputZ;

	private float fallStartLevel;

	private float defaultHeight;

	private float rayDistance;

	private float slideLimit;

	private float speed;

	private string surfaceTag;

	private void Awake()
	{
	}

	private void Start()
	{
	}

	private void FixedUpdate()
	{
	}

	private void Update()
	{
	}

	private void OnControllerColliderHit(ControllerColliderHit hit)
	{
	}

	private void PlaySound(AudioClip audio, AudioSource source)
	{
	}

	public bool IsGrounded()
	{
		return false;
	}

	public bool IsCrouching()
	{
		return false;
	}

	public bool IsRunning()
	{
		return false;
	}

	public bool CanStand()
	{
		return false;
	}

	private bool CanSlide()
	{
		return false;
	}

	public string SurfaceTag()
	{
		return null;
	}
}
