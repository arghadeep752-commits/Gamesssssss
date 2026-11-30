using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;

public class AdministradorCodigo : MonoBehaviour
{
	public static AdministradorCodigo administradorCodigo;

	public InputField campoDeEntrada;

	public Image imagenDelBoton;

	public Text codigoDelBoton;

	public List<string> codigos;

	public Image imagenDelCampo;

	private Color colorNormal;

	private Color colorDeError;

	[HideInInspector]
	public string codigo;

	private void Awake()
	{
	}

	private void OnEnable()
	{
	}

	private void Start()
	{
	}

	private void AclararCampoDeEntrada()
	{
	}

	private void VaciarCampoDeEntrada()
	{
	}

	private int Analizar(InputField input)
	{
		return 0;
	}

	public void Aceptar()
	{
	}

	public void Rechazar()
	{
	}
}
