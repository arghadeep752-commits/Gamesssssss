using System.Collections;
using UnityEngine;
using UnityEngine.EventSystems;

public class BotonJugar : MonoBehaviour, IPointerDownHandler, IEventSystemHandler
{
	public enum Tipo
	{
		Inicial = 0,
		Carpeta = 1
	}

	public Tipo tipo;

	private EstadoMenu estadoMenu;

	private Coroutine animacion;

	private RectTransform rectTransform;

	private void Awake()
	{
	}

	public void OnPointerDown(PointerEventData eventData)
	{
	}

	private void EjecutarAnimacion()
	{
	}

	private IEnumerator Animacion()
	{
		return null;
	}
}
