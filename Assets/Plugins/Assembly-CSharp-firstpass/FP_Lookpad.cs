using UnityEngine;
using UnityEngine.EventSystems;

public class FP_Lookpad : MonoBehaviour
{
	private Vector2 touchInput;

	private Vector2 prevDelta;

	private Vector2 dragInput;

	private bool isPressed;

	private EventTrigger eventTrigger;

	private CanvasGroup canvasGroup;

	private void Start()
	{
	}

	private void Update()
	{
	}

	private void SetupListeners()
	{
	}

	public Vector2 LookInput()
	{
		return default(Vector2);
	}

	public bool IsPressed()
	{
		return false;
	}
}
