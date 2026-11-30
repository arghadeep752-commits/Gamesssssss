using System;
using UnityEngine;

namespace UnityStandardAssets.CinematicEffects
{
	[ExecuteInEditMode]
	[ImageEffectAllowedInSceneView]
	public class Bloom : MonoBehaviour
	{
		[Serializable]
		public struct Settings
		{
			[SerializeField]
			public float threshold;

			[SerializeField]
			public float softKnee;

			[SerializeField]
			public float radius;

			[SerializeField]
			public float intensity;

			[SerializeField]
			public bool highQuality;

			[SerializeField]
			public bool antiFlicker;

			public Texture dirtTexture;

			public float dirtIntensity;

			public float thresholdGamma
			{
				get
				{
					return 0f;
				}
				set
				{
				}
			}

			public float thresholdLinear
			{
				get
				{
					return 0f;
				}
				set
				{
				}
			}

			public static Settings defaultSettings
			{
				get
				{
					return default(Settings);
				}
			}
		}

		[SerializeField]
		public Settings settings;

		[SerializeField]
		[HideInInspector]
		private Shader m_Shader;

		private Material m_Material;

		private const int kMaxIterations = 16;

		private RenderTexture[] m_blurBuffer1;

		private RenderTexture[] m_blurBuffer2;

		private int m_Threshold;

		private int m_Curve;

		private int m_PrefilterOffs;

		private int m_SampleScale;

		private int m_Intensity;

		private int m_DirtTex;

		private int m_DirtIntensity;

		private int m_BaseTex;

		public Shader shader
		{
			get
			{
				return null;
			}
		}

		public Material material
		{
			get
			{
				return null;
			}
		}

		private void Awake()
		{
		}

		private void OnEnable()
		{
		}

		private void OnDisable()
		{
		}

		private void OnRenderImage(RenderTexture source, RenderTexture destination)
		{
		}
	}
}
