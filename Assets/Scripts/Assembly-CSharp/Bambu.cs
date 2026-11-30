using UnityEngine;

public class Bambu : Arma
{
	private Dardo dardo;

	public float fuerza;

	public Espejo espejo;

	[HideInInspector]
	public float tiempoActualEnElUltimoDisparo;

	public override void accion_general()
	{
	}

	public override void accion_secundaria(bool expulsarHaciaAdelante)
	{
	}

	private void Update()
	{
	}

	public override void disparar()
	{
	}

	public void asignar_dardo(Dardo dardo)
	{
	}
}
