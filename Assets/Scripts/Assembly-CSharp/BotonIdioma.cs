using UnityEngine;
using UnityEngine.EventSystems;

public class BotonIdioma : MonoBehaviour, IPointerDownHandler, IEventSystemHandler
{
	public enum Idioma
	{
		Ingles = 0,
		Español = 1
	}

	private EstadoMenu estadoMenu;

	public Idioma idioma;

	public GameObject checkOn;

	public GameObject checkOff;

	public BotonIdioma botonContrario;

	private void Awake()
	{
	}

	private void OnEnable()
	{
	}

	public void OnPointerDown(PointerEventData eventData)
	{
	}

	private void ActivarBoton()
	{
	}

	public void DesactivarBoton()
	{
	}
}
