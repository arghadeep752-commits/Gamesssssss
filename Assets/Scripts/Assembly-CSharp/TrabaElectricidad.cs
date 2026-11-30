using UnityEngine;

public class TrabaElectricidad : Elemento
{
	public GameObject cable_1;

	public GameObject cable_2;

	public GameObject cable_cortado_1;

	public GameObject cable_cortado_2;

	public GameObject caja;

	private MeshRenderer rd;

	public Material caja_de_fusibles;

	public Material rojo;

	public Material verde;

	private bool cortado_1;

	private bool cortado_2;

	private bool cortado;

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

	public void Cortar1()
	{
	}

	public void Cortar2()
	{
	}
}
