using UnityEngine;
using UnityEngine.SceneManagement;

public class ManagerIdioma : MonoBehaviour
{
	public static ManagerIdioma managerIdioma;

	[HideInInspector]
	public string idioma;

	private TextoTraductor[] textoTraductor;

	private void Awake()
	{
	}

	private void Start()
	{
	}

	private void OnEnable()
	{
	}

	private void OnSceneLoaded(Scene scene, LoadSceneMode mode)
	{
	}

	public void EstablecerIdioma(int idioma)
	{
	}

	public int ObtenerIdioma()
	{
		return 0;
	}

	public void Español()
	{
	}

	public void Ingles()
	{
	}

	private void InicializarTextos()
	{
	}
}
