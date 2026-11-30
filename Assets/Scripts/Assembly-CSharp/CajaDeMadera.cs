using UnityEngine;

public class CajaDeMadera : Objeto
{
	public Rigidbody[] trozos;

	public BoxCollider[] box_colliders;

	private BoxCollider colider;

	private Rigidbody body;

	public Baul baul;

	private bool colocada;

	protected override void Awake()
	{
	}

	public void colocar()
	{
	}

	public void explotar()
	{
	}

	private void Update()
	{
	}

	public void trigger(bool estado)
	{
	}

	public void inmovilizar()
	{
	}

	public override void accion_general()
	{
	}

	public override void accion_secundaria(bool expulsarHaciaAdelante)
	{
	}
}
