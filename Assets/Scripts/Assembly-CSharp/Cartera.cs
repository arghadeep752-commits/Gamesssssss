using UnityEngine;

public class Cartera : MonoBehaviour
{
	public static Cartera cartera;

	[HideInInspector]
	public Objeto objeto_en_mano;

	[HideInInspector]
	public Arma arma_en_mano;

	[HideInInspector]
	public Hueso hueso_en_mano;

	private void Awake()
	{
	}

	public bool contiene_algo()
	{
		return false;
	}

	public bool contiene_objeto()
	{
		return false;
	}

	public bool contiene_arma()
	{
		return false;
	}

	public bool contiene_hueso()
	{
		return false;
	}

	public bool contiene<T>()
	{
		return false;
	}

	public Elemento obtener_contenido()
	{
		return null;
	}
}
