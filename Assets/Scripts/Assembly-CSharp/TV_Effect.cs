using UnityEngine;

[ExecuteInEditMode]
public class TV_Effect : MonoBehaviour
{
	public Material _TV_Material;

	public float _hardScan;

	public float _resolution;

	private void Start()
	{
	}

	private void Update()
	{
	}

	public void OnRenderImage(RenderTexture source, RenderTexture destination)
	{
	}
}
