using UnityEngine;

public class Cuadro : Elemento
{
	private GameObject cuadro_sano;

	private GameObject cuadro_roto;

	[HideInInspector]
	public bool ya_esta_roto;

	protected override void Awake()
	{
	}

	protected override void Start()
	{
	}

	public override void accion_general()
	{
	}

	private void romper()
	{
	}
}
