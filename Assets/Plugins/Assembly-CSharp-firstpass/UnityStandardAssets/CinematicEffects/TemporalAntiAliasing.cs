using System;
using System.Runtime.InteropServices;
using UnityEngine;

namespace UnityStandardAssets.CinematicEffects
{
	[ExecuteInEditMode]
	[ImageEffectAllowedInSceneView]
	public class TemporalAntiAliasing : MonoBehaviour
	{
		public enum Sequence
		{
			Halton = 0
		}

		[Serializable]
		[StructLayout((LayoutKind)0, Size = 12)]
		public struct JitterSettings
		{
			public Sequence sequence;

			public float spread;

			public int sampleCount;
		}

		[Serializable]
		[StructLayout((LayoutKind)0, Size = 4)]
		public struct SharpenFilterSettings
		{
			public float amount;
		}

		[Serializable]
		[StructLayout((LayoutKind)0, Size = 12)]
		public struct BlendSettings
		{
			public float stationary;

			public float moving;

			public float motionAmplification;
		}

		[Serializable]
		[StructLayout((LayoutKind)0, Size = 4)]
		public struct DebugSettings
		{
			public bool forceRepaint;
		}

		[Serializable]
		public class Settings
		{
			public class LayoutAttribute : PropertyAttribute
			{
			}

			[Layout]
			public JitterSettings jitterSettings;

			[Layout]
			public SharpenFilterSettings sharpenFilterSettings;

			[Layout]
			public BlendSettings blendSettings;

			[Layout]
			public DebugSettings debugSettings;

			public static Settings defaultSettings
			{
				get
				{
					return null;
				}
			}
		}

		[SerializeField]
		public Settings settings;

		private Shader m_Shader;

		private Material m_Material;

		private Camera m_Camera;

		private RenderTexture m_History;

		private int m_SampleIndex;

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

		public Camera camera_
		{
			get
			{
				return null;
			}
		}

		private void RenderFullScreenQuad(int pass)
		{
		}

		private float GetHaltonValue(int index, int radix)
		{
			return 0f;
		}

		private Vector2 GenerateRandomOffset()
		{
			return default(Vector2);
		}

		private Matrix4x4 GetPerspectiveProjectionMatrix(Vector2 offset)
		{
			return default(Matrix4x4);
		}

		private Matrix4x4 GetOrthographicProjectionMatrix(Vector2 offset)
		{
			return default(Matrix4x4);
		}

		private void OnEnable()
		{
		}

		private void OnDisable()
		{
		}

		private void OnPreCull()
		{
		}

		[ImageEffectOpaque]
		private void OnRenderImage(RenderTexture source, RenderTexture destination)
		{
		}

		public void OnPostRender()
		{
		}
	}
}
