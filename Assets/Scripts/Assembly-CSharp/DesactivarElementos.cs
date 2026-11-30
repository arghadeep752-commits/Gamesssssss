using System.Collections.Generic;
using UnityEngine;
using UnityEngine.EventSystems;

public class DesactivarElementos : MonoBehaviour, IPointerDownHandler, IEventSystemHandler
{
	public enum Tipo
	{
		Tipo1 = 0,
		Tipo2 = 1
	}

	public Tipo tipo;

	private List<MeshRenderer> render;

	private void Start()
	{
	}

	public void OnPointerDown(PointerEventData eventData)
	{
	}
}
