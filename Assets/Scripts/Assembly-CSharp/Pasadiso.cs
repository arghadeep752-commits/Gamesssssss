using UnityEngine;

public class Pasadiso : Elemento
{
	private Jugador jugador;

	private Psicopata psicopata;

	public GameObject camara;

	public Transform punto_1;

	public Transform punto_2;

	private Animator animator_camara;

	[HideInInspector]
	public bool con_electricidad;

	private AudioSource audioSource;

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

	private void desactivar()
	{
	}

	private void electrocutar()
	{
	}
}
