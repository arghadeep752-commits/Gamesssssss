using UnityEngine;

public class Elemento : MonoBehaviour
{
	public enum Accion
	{
		Agarrar = 0,
		Romper = 1,
		Cortar = 2,
		Disparar = 3,
		SinAccion = 4
	}

	[HideInInspector]
	public Accion accion;

	private Informacion informacion;

	private int layer_anterior;

	private bool layer_cambiada;

	protected virtual void Awake()
	{
	}

	protected virtual void Start()
	{
	}

	public virtual void accion_general()
	{
	}

	public virtual void accion_secundaria(bool expulsarHaciaAdelante)
	{
	}

	public void asignar_accion(Accion accion, bool cambiar_layer = true)
	{
	}
}
