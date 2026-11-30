using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

public class Controlador : MonoBehaviour, IPointerDownHandler, IEventSystemHandler
{
	public static Controlador controlador;

	public Image imagenPrincipal;

	public Image imagenInferior;

	public Image imagenSuperiorIzquierda;

	public Sprite[] iconos;

	private FP_Controller fp_controller;

	private Transform camara;

	private void Awake()
	{
	}

	private void Update()
	{
	}

	private void ActualizarIcono()
	{
	}

	public void AlPresionar()
	{
	}

	public void agarrar_objeto()
	{
	}

	public void soltar_objeto()
	{
	}

	public void disparar()
	{
	}

	public bool agacharse(bool pararse = false)
	{
		return false;
	}

	public void OnPointerDown(PointerEventData eventData)
	{
	}
}
