using UnityEngine;

public class VistaPsicopata : MonoBehaviour
{
	private Psicopata psicopata;

	private Jugador jugador;

	[HideInInspector]
	public MeshCollider mesh_collider;

	[HideInInspector]
	public CapsuleCollider capsule_collider;

	private float escala_x_inicial;

	private float escala_x_final;

	[HideInInspector]
	public bool en_zona;

	[HideInInspector]
	public bool hacer_ojos_ciegos;

	private Agitacion agitacion;

	private void Awake()
	{
	}

	private void OnTriggerStay(Collider other)
	{
	}

	private void OnTriggerExit(Collider other)
	{
	}

	private void perseguir()
	{
	}

	private void atacar_si_esta_cerca()
	{
	}

	private void perseguir_al_jugador()
	{
	}

	public bool lo_ve()
	{
		return false;
	}

	public void ajustar_escala_de_vision(bool agrandar)
	{
	}
}
