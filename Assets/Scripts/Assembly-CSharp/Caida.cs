using UnityEngine;

public class Caida : MonoBehaviour
{
	private Psicopata psicopata;

	public MeshCollider suelo;

	private Jugador jugador;

	private bool ya_roto;

	private VistaPsicopata vista_psicopata;

	public GameObject trozo_techo;

	public Transform caida_lugar;

	public Animator trozos_suelo;

	private void Awake()
	{
	}

	private void OnTriggerEnter(Collider other)
	{
	}

	private void romper_suelo()
	{
	}

	private void reactivar_suelo()
	{
	}
}
