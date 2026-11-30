using UnityEngine;

public class CamaraDeVigilancia : Elemento
{
	private GameObject zona_peligrosa;

	private GameObject camara_sana;

	private GameObject camara_rota;

	[HideInInspector]
	public bool rota;

	public ParticleSystem particulas;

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

	public void romper()
	{
	}

	private void desactivar_particulas()
	{
	}
}
