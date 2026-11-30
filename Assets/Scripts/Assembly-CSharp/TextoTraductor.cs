using UnityEngine;
using UnityEngine.UI;

public class TextoTraductor : MonoBehaviour
{
	private Text texto;

	[TextArea]
	public string TextoEspañol;

	public int tamaño_Esp;

	[TextArea]
	public string TextoIngles;

	public int tamaño_Ing;

	private void Awake()
	{
	}

	private void OnEnable()
	{
	}

	public void InicializarTexto()
	{
	}
}
