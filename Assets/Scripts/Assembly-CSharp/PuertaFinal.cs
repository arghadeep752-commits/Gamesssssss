using UnityEngine;

public class PuertaFinal : Elemento
{
	public static PuertaFinal puertaFinal;

	[HideInInspector]
	public int trabas_desbloqueadas;

	[HideInInspector]
	public bool abierta;

	private CamaraFinal camara_final;

	public GameObject mujer_en_la_cama;

	private Animator animator;

	private BoxCollider box_collider;

	public GameObject traba_con_electricidad;

	public GameObject candado_rojo;

	public GameObject psicopataFinal;

	public GameObject puertaDeSalaAbierta;

	public GameObject puertaDeSalaCerrada;

	protected override void Awake()
	{
	}

	public override void accion_general()
	{
	}

	private void Update()
	{
	}

	private void abrir()
	{
	}

	private void preparar_puerta()
	{
	}

	public int trabas_a_desbloquear()
	{
		return 0;
	}
}
