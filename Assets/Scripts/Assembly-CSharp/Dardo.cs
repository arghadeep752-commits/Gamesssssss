using UnityEngine;

public class Dardo : Objeto
{
	public Bambu bambu;

	private Rigidbody rigidbody;

	private BoxCollider box_collider;

	[HideInInspector]
	public bool dardo_disparado;

	protected override void Awake()
	{
	}

	protected override void Start()
	{
	}

	public override void accion_general()
	{
	}

	private void Update()
	{
	}

	private void agarrar_dardo()
	{
	}

	private void OnCollisionEnter(Collision coll)
	{
	}

	private void dardo_colisiono(Collision coll)
	{
	}
}
