using System;
using UnityEngine;

namespace UnityStandardAssets.CinematicEffects
{
	public class MotionBlur : MonoBehaviour
	{
		private class FrameBlendingFilter
		{
			private struct Frame
			{
				public RenderTexture lumaTexture;

				public RenderTexture chromaTexture;

				public float time;

				private RenderBuffer[] _mrt;

				public float CalculateWeight(float strength, float currentTime)
				{
					return 0f;
				}

				public void Release()
				{
				}

				public void MakeRecord(RenderTexture source, Material material)
				{
				}

				public void MakeRecordRaw(RenderTexture source, RenderTextureFormat format)
				{
				}
			}

			private bool _useCompression;

			private RenderTextureFormat _rawTextureFormat;

			private Material _material;

			private Frame[] _frameList;

			private int _lastFrameCount;

			private int _History1LumaTex;

			private int _History2LumaTex;

			private int _History3LumaTex;

			private int _History4LumaTex;

			private int _History1ChromaTex;

			private int _History2ChromaTex;

			private int _History3ChromaTex;

			private int _History4ChromaTex;

			private int _History1Weight;

			private int _History2Weight;

			private int _History3Weight;

			private int _History4Weight;

			public void Release()
			{
			}

			public void PushFrame(RenderTexture source)
			{
			}

			public void BlendFrames(float strength, RenderTexture source, RenderTexture destination)
			{
			}

			private static bool CheckSupportCompression()
			{
				return false;
			}

			private static RenderTextureFormat GetPreferredRenderTextureFormat()
			{
				return RenderTextureFormat.ARGB32;
			}

			private Frame GetFrameRelative(int offset)
			{
				return default(Frame);
			}

			private void FetchUniformLocations()
			{
			}
		}

		private class ReconstructionFilter
		{
			private const float kMaxBlurRadius = 5f;

			private Material _material;

			private bool _unroll;

			private RenderTextureFormat _vectorRTFormat;

			private RenderTextureFormat _packedRTFormat;

			private int _VelocityScale;

			private int _MaxBlurRadius;

			private int _TileMaxOffs;

			private int _TileMaxLoop;

			private int _LoopCount;

			private int _NeighborMaxTex;

			private int _VelocityTex;

			public void Release()
			{
			}

			public void ProcessImage(float shutterAngle, int sampleCount, RenderTexture source, RenderTexture destination)
			{
			}

			private bool CheckTextureFormatSupport()
			{
				return false;
			}

			private RenderTexture GetTemporaryRT(Texture source, int divider, RenderTextureFormat format)
			{
				return null;
			}

			private void ReleaseTemporaryRT(RenderTexture rt)
			{
			}

			private void FetchUniformLocations()
			{
			}
		}

		[Serializable]
		public class Settings
		{
			[SerializeField]
			public float shutterAngle;

			[SerializeField]
			public int sampleCount;

			[SerializeField]
			public float frameBlending;

			public static Settings defaultSettings
			{
				get
				{
					return null;
				}
			}
		}

		[SerializeField]
		private Settings _settings;

		[SerializeField]
		private Shader _reconstructionShader;

		[SerializeField]
		private Shader _frameBlendingShader;

		private ReconstructionFilter _reconstructionFilter;

		private FrameBlendingFilter _frameBlendingFilter;

		public Settings settings
		{
			get
			{
				return null;
			}
			set
			{
			}
		}

		private void OnEnable()
		{
		}

		private void OnDisable()
		{
		}

		private void Update()
		{
		}

		private void OnRenderImage(RenderTexture source, RenderTexture destination)
		{
		}
	}
}
