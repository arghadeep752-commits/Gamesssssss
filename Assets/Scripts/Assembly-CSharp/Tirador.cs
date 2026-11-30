using UnityEngine;

public class Tirador : Elemento
{
	public enum Tipo
	{
		Cajon = 0,
		Puerta = 1,
		Pasadiso = 2,
		Otro = 3
	}

	public Tipo tipo;

	private Animator animator;

	private bool esta_abierto;

	private Elemento objeto_guardado;

	protected override void Awake()
	{
	}

	protected override void Start()
	{
	}

	public override void accion_general()
	{
	}

	private void abrir()
	{
	}
}
