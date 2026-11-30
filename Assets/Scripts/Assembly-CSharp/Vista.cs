using UnityEngine;

public class Vista : MonoBehaviour
{
	public static Vista vista;

	public Elemento elemento_en_vista;

	public float distancia_minima;

	private void Awake()
	{
	}

	private void Update()
	{
	}

	public int obtener_elemento()
	{
		return 0;
	}

	public bool algun_objeto_en_vista()
	{
		return false;
	}
}
