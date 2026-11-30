using System.Collections;
using UnityEngine;

public class Jugador : MonoBehaviour
{
	public enum IniciarEn
	{
		Sotano = 0,
		EncerradoEnLaSala = 1
	}

	public IniciarEn iniciar_en;

	public Vector3 posicion_encerrado;

	public Vector3 rotacion_encerrado;

	private Psicopata psicopata;

	[HideInInspector]
	public bool en_el_aire;

	private Coroutine mover;

	private FP_Controller controlador_movimiento;

	private FP_CameraLook controlador_camara;

	private Animator camara_animator;

	[HideInInspector]
	public bool muerto;

	[HideInInspector]
	public Mirar_A mirar_a;

	private bool gravedad;

	private float gravedad_fuerza;

	private Parpadeo parpadeo;

	private AudioSource audioSource;

	public GameObject paquete_animacion_final;

	private int muertesSeguidas;

	[HideInInspector]
	public Agitacion agitacion;

	private void Awake()
	{
	}

	private void Update()
	{
	}

	private void sonido_hora()
	{
	}

	private void desactivar_hora()
	{
	}

	private IEnumerator ResucitarEncerrado()
	{
		return null;
	}

	private IEnumerator perder_el_juego()
	{
		return null;
	}

	public void morir(bool atacado = false)
	{
	}

	public void asignar_en_el_aire(bool estado)
	{
	}

	private void reproducir_animacion_morir_camara()
	{
	}

	public void electrocutar()
	{
	}

	public void lerp(Transform posicion_final, float suavidad)
	{
	}

	private IEnumerator mover_con_suavidad(Transform posicion_final, float suavidad)
	{
		return null;
	}

	public void movimiento_estado(bool estado)
	{
	}

	public Vector3 posicion_para_la_persecucion()
	{
		return default(Vector3);
	}

	private void OnTriggerEnter(Collider other)
	{
	}
}
