using System.Collections;
using UnityEngine;

public class Mirar_A : MonoBehaviour
{
	public enum Tipo
	{
		Estatico = 0,
		Suave = 1
	}

	public enum Eje
	{
		X = 0,
		Y = 1,
		Z = 2,
		Todos = 3
	}

	private FP_CameraLook look;

	public Tipo tipo;

	public Eje eje;

	public Transform objetivo;

	public float suavidad;

	public Vector3 offset;

	private Camera camara;

	[HideInInspector]
	public bool activado;

	private void Awake()
	{
	}

	private void Update()
	{
	}

	private IEnumerator FloatLerp(float rotacionFinal, float tiempoLerp)
	{
		return null;
	}

	private IEnumerator Lerp(Quaternion rotacionFinal, float tiempoLerp)
	{
		return null;
	}

	private IEnumerator CambiarField(float valor, float tiempoLerp, bool activarSecundaria)
	{
		return null;
	}
}
