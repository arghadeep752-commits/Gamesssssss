using UnityEngine;

public class ShootRigidbody : MonoBehaviour
{
	private const float k_Spring = 50f;

	private const float k_Damper = 5f;

	private const float k_Drag = 10f;

	private const float k_AngularDrag = 5f;

	private const float k_Distance = 0f;

	private const bool k_AttachToCenterOfMass = false;

	private SpringJoint m_SpringJoint;

	private Rigidbody rb;

	private void Awake()
	{
	}

	public void disparar(Vector3 origen, Vector3 direccion, float fuerza)
	{
	}

	private Vector3 obtener_punto(Vector3 origen, Vector3 direccion, float fuerza)
	{
		return default(Vector3);
	}
}
