using UnityEngine;

public class FP_CameraLook : MonoBehaviour
{
	public Transform PlayerHead;

	public float LookSensitivity;

	public float ShootSensitivity;

	public float minimumY;

	public float maximumY;

	public float Smooth;

	private Vector2 lookAt;

	private float sensitivity;

	[HideInInspector]
	public float rotationY;

	public HeadBob headBob;

	private Vector3 originalLocalPos;

	private float nextStepTime;

	private float headBobCycle;

	private float headBobFade;

	private float springPos;

	private float springVelocity;

	private float springElastic;

	private float springDampen;

	private float springVelocityThreshold;

	private float springPositionThreshold;

	private Vector3 prevPosition;

	private Vector3 prevVelocity;

	private Vector3 velocity;

	private Vector3 velocityChange;

	private bool prevGrounded;

	private float flatVelocity;

	private float strideLengthen;

	private float bobFactor;

	private float bobSwayFactor;

	private float speedHeightFactor;

	private float xPos;

	private float yPos;

	private float xTilt;

	private float zTilt;

	private float stepVolume;

	private float InputX;

	private float InputY;

	private AudioSource audioSource;

	private FP_Input playerInput;

	private FP_Controller playerController;

	private FP_FootSteps footSteps;

	private void Awake()
	{
	}

	private void Start()
	{
	}

	private void OnEnable()
	{
	}

	private void Update()
	{
	}

	private void FixedUpdate()
	{
	}
}
