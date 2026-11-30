using System.Collections;
using UnityEngine;

public class EstadoPatrulla : MonoBehaviour
{
	private Psicopata psicopata;

	private Animator animator;

	private Coroutine patrullar;

	private Transform destino_actual;

	private int index_destino_actual;

	public Transform[] puntos_de_camino;

	private void Awake()
	{
	}

	private void OnEnable()
	{
	}

	private void OnDisable()
	{
	}

	private IEnumerator Patrullar()
	{
		return null;
	}

	private void actualizar_destino()
	{
	}
}
