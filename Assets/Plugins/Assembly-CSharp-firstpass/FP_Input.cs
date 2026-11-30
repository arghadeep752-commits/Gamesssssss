using UnityEngine;

public class FP_Input : MonoBehaviour
{
	public bool UseMobileInput;

	public Inputs mobileInputs;

	public Vector3 MoveInput()
	{
		return default(Vector3);
	}

	public Vector2 LookInput()
	{
		return default(Vector2);
	}

	public Vector2 ShotInput()
	{
		return default(Vector2);
	}

	public bool Shoot()
	{
		return false;
	}

	public bool Reload()
	{
		return false;
	}

	public bool Run()
	{
		return false;
	}

	public bool Jump()
	{
		return false;
	}

	public bool Crouch()
	{
		return false;
	}
}
