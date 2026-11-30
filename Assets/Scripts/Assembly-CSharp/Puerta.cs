using UnityEngine;

public class Puerta : Elemento
{
	public enum Estado
	{
		Abierta = 0,
		Cerrada = 1
	}

	public Estado estado;

	private Animator animator;

	private BoxCollider box_collider;

	[HideInInspector]
	public bool esta_abierta;

	public bool dentro;

	private bool colisionando_con_jugador;

	public bool iniciarPsicopata;

	private Psicopata psicopata;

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

	private void cerrar()
	{
	}

	private void OnTriggerStay(Collider other)
	{
	}

	private void OnTriggerExit(Collider other)
	{
	}

	public void desactivar_trigger()
	{
	}
}
