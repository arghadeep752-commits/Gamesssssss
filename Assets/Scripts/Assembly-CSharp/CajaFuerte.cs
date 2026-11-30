using UnityEngine;

public class CajaFuerte : Elemento
{
	public Espejo espejo;

	private Animator animator;

	private Collider coll;

	[HideInInspector]
	public bool abierta;

	protected override void Awake()
	{
	}

	private void Update()
	{
	}

	public override void accion_general()
	{
	}
}
