using UnityEngine;

public class EstadoJuego : MonoBehaviour
{
	public enum Dificultad
	{
		Extrema = 0,
		Dificil = 1,
		Normal = 2,
		Facil = 3
	}

	[HideInInspector]
	public Dificultad dificultad;

	[HideInInspector]
	public bool bloqueosAdicionales;

	[HideInInspector]
	public bool pisosCrujen;

	[HideInInspector]
	public string codigoEnEscena;

	public static EstadoJuego estadoJuego;

	private void Awake()
	{
	}

	public void EstablecerOpciones(int dif, bool bloqueos, bool crujen, string codigo)
	{
	}
}
