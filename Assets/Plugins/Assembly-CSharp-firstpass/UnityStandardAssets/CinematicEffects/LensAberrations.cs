using System;
using System.Runtime.InteropServices;
using UnityEngine;

namespace UnityStandardAssets.CinematicEffects
{
	[ExecuteInEditMode]
	public class LensAberrations : MonoBehaviour
	{
		public class SettingsGroup : Attribute
		{
		}

		public class AdvancedSetting : Attribute
		{
		}

		[Serializable]
		[StructLayout((LayoutKind)0, Size = 28)]
		public struct DistortionSettings
		{
			public bool enabled;

			public float amount;

			public float centerX;

			public float centerY;

			public float amountX;

			public float amountY;

			public float scale;

			public static DistortionSettings defaultSettings
			{
				get
				{
					return default(DistortionSettings);
				}
			}
		}

		[Serializable]
		[StructLayout((LayoutKind)0, Size = 48)]
		public struct VignetteSettings
		{
			public bool enabled;

			public Color color;

			public Vector2 center;

			public float intensity;

			public float smoothness;

			[AdvancedSetting]
			public float roundness;

			public float blur;

			public float desaturate;

			public static VignetteSettings defaultSettings
			{
				get
				{
					return default(VignetteSettings);
				}
			}
		}

		[Serializable]
		[StructLayout((LayoutKind)0, Size = 24)]
		public struct ChromaticAberrationSettings
		{
			public bool enabled;

			public Color color;

			public float amount;

			public static ChromaticAberrationSettings defaultSettings
			{
				get
				{
					return default(ChromaticAberrationSettings);
				}
			}
		}

		private enum Pass
		{
			BlurPrePass = 0,
			Chroma = 1,
			Distort = 2,
			Vignette = 3,
			ChromaDistort = 4,
			ChromaVignette = 5,
			DistortVignette = 6,
			ChromaDistortVignette = 7
		}

		[SettingsGroup]
		public DistortionSettings distortion;

		[SettingsGroup]
		public VignetteSettings vignette;

		[SettingsGroup]
		public ChromaticAberrationSettings chromaticAberration;

		[SerializeField]
		private Shader m_Shader;

		private Material m_Material;

		private RenderTextureUtility m_RTU;

		private int m_DistCenterScale;

		private int m_DistAmount;

		private int m_ChromaticAberration;

		private int m_VignetteColor;

		private int m_BlurPass;

		private int m_BlurTex;

		private int m_VignetteBlur;

		private int m_VignetteDesat;

		private int m_VignetteCenter;

		private int m_VignetteSettings;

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
