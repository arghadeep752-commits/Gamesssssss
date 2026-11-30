using UnityEngine;

public class Espejo : Elemento
{
	public Rigidbody[] vidrios;

	private AudioSource fuente_de_sonido;

	private BoxCollider box_collider;

	private bool es_rompible;

	[HideInInspector]
	public bool ya_esta_roto;

	protected override void Awake()
	{
	}

	protected override void Start()
	{
	}

	private void Update()
	{
	}

	public override void accion_general()
	{
	}
}
