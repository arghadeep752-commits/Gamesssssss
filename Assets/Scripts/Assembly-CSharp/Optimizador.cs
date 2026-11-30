using System.Collections.Generic;
using UnityEngine;

public class Optimizador : MonoBehaviour
{
	public GameObject[] objetosPiso1;

	public GameObject[] objetosPiso2;

	public GameObject[] objetosPiso3;

	private List<GameObject> objetosTotalesPiso1;

	private List<GameObject> objetosTotalesPiso2;

	private List<GameObject> objetosTotalesPiso3;

	private List<MeshRenderer> mallasPiso1;

	private List<MeshRenderer> mallasPiso2;

	private List<MeshRenderer> mallasPiso3;

	private int pisoActivado;

	private void Start()
	{
	}

	public void ActivarPiso(int piso)
	{
	}

	private void ActivarMeshRenderer(List<MeshRenderer> lista)
	{
	}

	private void DesactivarMeshRenderer(List<MeshRenderer>[] listas)
	{
	}

	private void ExtraerMeshRendererEnUnaLista(List<GameObject> objetos, List<MeshRenderer> lista)
	{
	}

	private void ExtraerHijosEnUnaLista(GameObject[] objetos, List<GameObject> lista)
	{
	}

	private void ExtraerHijosEnUnaLista(GameObject objeto, List<GameObject> lista)
	{
	}
}
