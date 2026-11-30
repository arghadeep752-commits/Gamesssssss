using System.Collections;
using UnityEngine;
using UnityEngine.AI;

public class Psicopata : MonoBehaviour
{
	public enum Modo
	{
		Patrulla = 0,
		Persecucion = 1,
		Alerta = 2
	}

	public enum PersiguiendoA
	{
		Jugador = 0,
		Objeto = 1,
		PuntoDeDestino = 2
	}

	[HideInInspector]
	public Modo modo;

	public PersiguiendoA persiguiendoA;

	private float velocidadPatrulla;

	private float velocidadPersecucion;

	[HideInInspector]
	public float velocidadAlerta;

	[HideInInspector]
	public float tiempoDormir;

	public float velocidadPatrullaF;

	public float velocidadPersecucionF;

	public float velocidadAlertaF;

	public float tiempoDormirF;

	public float velocidadPatrullaN;

	public float velocidadPersecucionN;

	public float velocidadAlertaN;

	public float tiempoDormirN;

	public float velocidadPatrullaD;

	public float velocidadPersecucionD;

	public float velocidadAlertaD;

	public float tiempoDormirD;

	public float velocidadPatrullaE;

	public float velocidadPersecucionE;

	public float velocidadAlertaE;

	public float tiempoDormirE;

	public float velocidadPatrullaG;

	public float velocidadPersecucionG;

	public float velocidadAlertaG;

	public float tiempoDormirG;

	public Transform ojos;

	public Material psicopata_difuso;

	public Material psicopata_transparente;

	public AudioClip[] voces;

	public AudioSource fuenteVoz;

	public AudioSource fuenteExtra;

	public AudioSource fuentePasos;

	public SkinnedMeshRenderer mesh_psicopata;

	public MeshRenderer mesh_cuchillo;

	public MeshRenderer mesh_gancho;

	public Transform punto_sotano;

	private float tiempo_en_abrir_puertas;

	[HideInInspector]
	public NavMeshAgent nav_mesh_agent;

	[HideInInspector]
	public Vector3 destino_actual;

	private MonoBehaviour estado_actual;

	[HideInInspector]
	public Animator animator;

	private float velocidad_anterior;

	[HideInInspector]
	public MonoBehaviour EstadoPatrulla;

	[HideInInspector]
	public MonoBehaviour EstadoAlerta;

	[HideInInspector]
	public MonoBehaviour EstadoPersecucion;

	private Hueso[] huesos;

	[HideInInspector]
	public DragRigidbody drag_rigidbody;

	private bool en_reposo;

	[HideInInspector]
	public bool atacando;

	private Jugador jugador;

	[HideInInspector]
	public bool desmayado;

	[HideInInspector]
	public VistaPsicopata vista_psicopata;

	[HideInInspector]
	public bool persiguiendo;

	[HideInInspector]
	public bool inmovil;

	private Mirar_A mirar_a;

	private FP_Joystick joystick;

	private FP_Controller controlador;

	private Pasos pasos;

	private float tiempoEntrePasos;

	private float ultimoPaso;

	private Agitacion agitacion;

	private PuertaFinal puertaFinal;

	private void Awake()
	{
	}

	private void Start()
	{
	}

	private void OnDisable()
	{
	}

	private void reproducir_voz()
	{
	}

	private void inicializar_variables_dependiendo_de_la_dificultad()
	{
	}

	public void despertar()
	{
	}

	public void atacar()
	{
	}

	public void actualizar_destino(Vector3 destino, PersiguiendoA pa)
	{
	}

	public void detener()
	{
	}

	public void reaunudar()
	{
	}

	public bool en_destino()
	{
		return false;
	}

	public void activar_estado(MonoBehaviour estado)
	{
	}

	private void OnTriggerEnter(Collider other)
	{
	}

	private void suspender_destino()
	{
	}

	private void continuar_hacia_destino()
	{
	}

	private void abrir_puerta(Collider other)
	{
	}

	public void inicializar_estado(Modo estado)
	{
	}

	public void nuevo_ruido(Transform tf, bool forzar = false)
	{
	}

	public void ragdoll(bool estado)
	{
	}

	public IEnumerator resetear_desmayo()
	{
		return null;
	}

	public void resetear_posicion(Vector3 posicion)
	{
	}

	public void resetear_despues_del_ataque()
	{
	}

	private float tiempo_entre_pasos()
	{
		return 0f;
	}

	private void Update()
	{
	}

	private Vector3 obtener_punto_mas_lejano()
	{
		return default(Vector3);
	}

	public RaycastHit raycast_hit(Vector3 punto, LayerMask layer)
	{
		return default(RaycastHit);
	}

	public string SuperficieTag()
	{
		return null;
	}

	private IEnumerator Desaparecer()
	{
		return null;
	}
}
