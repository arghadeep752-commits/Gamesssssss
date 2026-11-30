using UnityEngine;

public class Hueso : Elemento
{
	public enum Tipo
	{
		Agarrable = 0,
		No_Agarrable = 1
	}

	public Tipo tipo;

	private Psicopata psicopata;

	private Rigidbody rb;

	private Collider cl;

	private Vector3 rotacion;

	protected override void Awake()
	{
	}

	protected override void Start()
	{
	}

	private void Update()
	{
	}

	public void ragdoll(bool estado)
	{
	}

	public override void accion_general()
	{
	}

	public override void accion_secundaria(bool expulsarHaciaAdelante)
	{
	}

	private void agarrarse()
	{
	}

	private void soltarse()
	{
	}

	public void aplicar_fuerza(Vector3 direccion)
	{
	}
}
