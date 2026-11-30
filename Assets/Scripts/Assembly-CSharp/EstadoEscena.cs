using UnityEngine;

public class EstadoEscena : MonoBehaviour
{
	public static EstadoEscena estadoEscena;

	public GameObject[] pinzas;

	public GameObject[] martillos;

	public GameObject[] tenazas;

	public GameObject[] codigos;

	public GameObject[] llavesOxidadas;

	public GameObject soplete;

	public GameObject llaveRoja;

	public GameObject llaveAzul;

	public GameObject cajaDeMadera;

	public GameObject electricidad;

	public GameObject madera;

	public GameObject candadoRojo;

	public GameObject candadoAzul;

	public GameObject soga;

	public GameObject tubo;

	private int hora;

	private void Awake()
	{
	}

	public int ObtenerHora()
	{
		return 0;
	}

	public bool SinVidas()
	{
		return false;
	}

	public string ObtenerHoraEnTexto()
	{
		return null;
	}

	public void SumarHora()
	{
	}

	private void Start()
	{
	}

	private void activar_objetos_aleatoriamente(GameObject[] objetos)
	{
	}

	private void desactivar_objetos(GameObject[] objetos)
	{
	}
}
