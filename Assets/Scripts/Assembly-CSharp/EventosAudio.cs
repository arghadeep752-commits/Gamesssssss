using System.Collections.Generic;
using UnityEngine;

public class EventosAudio : MonoBehaviour
{
	public enum Tipo
	{
		DesdeElComponente = 0,
		Instantaneo = 1
	}

	public Tipo tipo;

	public AudioSource fuente;

	public AudioClip[] audios;

	public Transform[] posiciones;

	public float[] volumenes;

	private List<AudioSource> fuentesLista;

	public void reproducir_audio(int index)
	{
	}

	private void limpiar_fuentes()
	{
	}
}
