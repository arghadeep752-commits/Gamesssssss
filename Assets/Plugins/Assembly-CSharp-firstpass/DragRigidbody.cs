using System.Collections;
using UnityEngine;

public class DragRigidbody : MonoBehaviour
{
	private const float k_Spring = 50f;

	private const float k_Damper = 5f;

	private const float k_Drag = 10f;

	private const float k_AngularDrag = 5f;

	private const float k_Distance = 0f;

	private const bool k_AttachToCenterOfMass = false;

	private FP_Controller controlador;

	private SpringJoint m_SpringJoint;

	[HideInInspector]
	public bool arrastrar;

	[HideInInspector]
	public bool esta_arrastrando;

	private float distancia;

	private void Awake()
	{
	}

	private void Update()
	{
	}

	private IEnumerator DragObject(float distance)
	{
		return null;
	}

	private Camera FindCamera()
	{
		return null;
	}
}
