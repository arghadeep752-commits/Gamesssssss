using UnityEngine;

[ExecuteInEditMode]
public class GlitchEffect : MonoBehaviour
{
	public Texture2D displacementMap;

	public Shader Shader;

	public float intensity;

	public float flipIntensity;

	public float colorIntensity;

	private float _glitchup;

	private float _glitchdown;

	private float flicker;

	private float _glitchupTime;

	private float _glitchdownTime;

	private float _flickerTime;

	private Material _material;

	private void Start()
	{
	}

	private void OnRenderImage(RenderTexture source, RenderTexture destination)
	{
	}
}
