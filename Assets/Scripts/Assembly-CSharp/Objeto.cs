using UnityEngine;

public class Objeto : Elemento
{
	public enum SonidoAlCaer
	{
		Solido = 0,
		Vidrio = 1
	}

	protected Psicopata psicopata;

	private Rigidbody rb;

	private Camara camara;

	private bool arrojado;

	protected bool liviano;

	public SonidoAlCaer sonidoAlCaer;

	protected override void Awake()
	{
	}

	public override void accion_general()
	{
	}

	public override void accion_secundaria(bool expulsarHaciaAdelante)
	{
	}

	public void agarrar_objeto()
	{
	}

	public void soltar_objeto(Vector3 desfaseDeLaCamara, Vector3 direccion, float fuerza)
	{
	}

	private void OnCollisionEnter(Collision coll)
	{
	}

	private void colision(Collision coll)
	{
	}

	private void dormir_rigidbody()
	{
	}

	private void OnTriggerStay(Collider other)
	{
	}
}
