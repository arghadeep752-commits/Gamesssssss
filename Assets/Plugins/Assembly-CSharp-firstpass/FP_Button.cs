using System.Collections;
using UnityEngine;
using UnityEngine.EventSystems;

public class FP_Button : MonoBehaviour
{
	public Canvas myCanvas;

	public float defaultAlpha;

	public float activeAlpha;

	public bool Interactable;

	public bool Dynamic;

	private bool isPressed;

	private bool toggle;

	private bool clicked;

	private bool released;

	private CanvasGroup canvasGroup;

	private EventTrigger eventTrigger;

	private Vector2 touchInput;

	private Vector2 prevDelta;

	private Vector2 dragInput;

	private Vector2 defaultPos;

	private Vector2 targetPos;

	private RectTransform rect;

	private void Start()
	{
	}

	private void Update()
	{
	}

	private void SetupListeners()
	{
	}

	private IEnumerator WasClicked()
	{
		return null;
	}

	private IEnumerator WasReleased()
	{
		return null;
	}

	public Vector2 MoveInput()
	{
		return default(Vector2);
	}

	public bool IsPressed()
	{
		return false;
	}

	public bool OnPress()
	{
		return false;
	}

	public bool OnRelease()
	{
		return false;
	}

	public bool Toggle()
	{
		return false;
	}
}
