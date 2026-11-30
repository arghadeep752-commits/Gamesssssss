using System.Collections;
using UnityEngine;

public class Soplete : Objeto
{
	private Vector3 posicion_inicial;

	private Rigidbody rig;

	private Bambu bambu;

	private bool movido;

	private Coroutine comprobar;

	protected override void Awake()
	{
	}

	protected override void Start()
	{
	}

	private IEnumerator Comprobar()
	{
		return null;
	}

	private void Update()
	{
	}

	public override void accion_general()
	{
	}

	public override void accion_secundaria(bool expulsarHaciaAdelante)
	{
	}
}
