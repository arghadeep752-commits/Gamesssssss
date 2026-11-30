using System;
using System.Runtime.CompilerServices;
using UnityEngine;
using UnityEngine.EventSystems;

public class FP_Joystick : MonoBehaviour, IPointerDownHandler, IEventSystemHandler, IDragHandler, IPointerUpHandler
{
	public RectTransform stick;

	public float returnRate;

	public float dragRadius;

	public AlphaControll colorAlpha;

	[HideInInspector]
	public bool enMovmiento;

	private bool _returnHandle;

	private bool pressed;

	private bool isEnabled;

	private RectTransform _canvas;

	private Vector3 globalStickPos;

	private Vector2 stickOffset;

	private CanvasGroup canvasGroup;

	[CompilerGenerated]
	private Action<FP_Joystick, Vector2> m_OnStartJoystickMovement;

	[CompilerGenerated]
	private Action<FP_Joystick, Vector2> m_OnJoystickMovement;

	[CompilerGenerated]
	private Action<FP_Joystick> m_OnEndJoystickMovement;

	private Vector2 Coordinates
	{
		get
		{
			return default(Vector2);
		}
	}

	public event Action<FP_Joystick, Vector2> OnStartJoystickMovement
	{
		[CompilerGenerated]
		add
		{
		}
		[CompilerGenerated]
		remove
		{
		}
	}

	public event Action<FP_Joystick, Vector2> OnJoystickMovement
	{
		[CompilerGenerated]
		add
		{
		}
		[CompilerGenerated]
		remove
		{
		}
	}

	public event Action<FP_Joystick> OnEndJoystickMovement
	{
		[CompilerGenerated]
		add
		{
		}
		[CompilerGenerated]
		remove
		{
		}
	}

	void IPointerDownHandler.OnPointerDown(PointerEventData eventData)
	{
	}

	void IDragHandler.OnDrag(PointerEventData eventData)
	{
	}

	void IPointerUpHandler.OnPointerUp(PointerEventData eventData)
	{
	}

	private Vector2 GetJoystickOffset(PointerEventData eventData)
	{
		return default(Vector2);
	}

	private void Start()
	{
	}

	private void FixedUpdate()
	{
	}

	public Vector3 MoveInput()
	{
		return default(Vector3);
	}

	public void Rotate(Transform transformToRotate, float speed)
	{
	}

	public bool IsPressed()
	{
		return false;
	}

	public void Enable(bool enable)
	{
	}
}
