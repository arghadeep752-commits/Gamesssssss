using System.Collections;
using UnityEngine;

public class TrabaSoplete : Elemento
{
	private Jugador jugador;

	public GameObject caño_sano;

	public GameObject caño_cortado_1;

	public GameObject caño_cortado_2;

	private bool en_proceso;

	private bool cortado;

	private AudioSource audioSource;

	private Coroutine bajarGradualmente;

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

	private IEnumerator cortar_caño()
	{
		return null;
	}

	private IEnumerator BajarGradualmente()
	{
		return null;
	}
}
