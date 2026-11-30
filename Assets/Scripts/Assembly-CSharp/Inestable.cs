using UnityEngine;

public class Inestable : MonoBehaviour
{
	private Psicopata psicopata;

	private Rigidbody rb;

	private bool en_el_aire;

	[HideInInspector]
	public bool caido;

	private void Awake()
	{
	}

	private void OnTriggerEnter(Collider other)
	{
	}

	private void OnCollisionEnter(Collision coll)
	{
	}

	private void caer()
	{
	}
}
