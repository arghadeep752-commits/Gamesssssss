using System.Collections;
using UnityEngine;

public class AudioHD : MonoBehaviour
{
	private Transform audioListener;

	public AudioSource[] fuentes;

	private float[] volumenesIniciales;

	private static float APAGADOR;

	private void Awake()
	{
	}

	private void Start()
	{
	}

	private bool Linecast()
	{
		return false;
	}

	private IEnumerator ReguladorDeSonido()
	{
		return null;
	}
}
