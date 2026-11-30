using System;
using UnityEngine;
using UnityEngine.Rendering;

namespace UnityStandardAssets.CinematicEffects
{
	[ExecuteInEditMode]
	[ImageEffectAllowedInSceneView]
	public class AmbientOcclusion : MonoBehaviour
	{
		private class PropertyObserver
		{
			private bool _downsampling;

			private OcclusionSource _occlusionSource;

			private bool _ambientOnly;

			private bool _debug;

			private int _pixelWidth;

			private int _pixelHeight;

			public bool CheckNeedsReset(Settings setting, Camera camera)
			{
				return false;
			}

			public void Update(Settings setting, Camera camera)
			{
			}
		}

		public enum SampleCount
		{
			Lowest = 0,
			Low = 1,
			Medium = 2,
			High = 3,
			Custom = 4
		}

		public enum OcclusionSource
		{
			DepthTexture = 0,
			DepthNormalsTexture = 1,
			GBuffer = 2
		}

		[Serializable]
		public class Settings
		{
			[SerializeField]
			public float intensity;

			[SerializeField]
			public float radius;

			[SerializeField]
			public SampleCount sampleCount;

			[SerializeField]
			public int sampleCountValue;

			[SerializeField]
			public bool downsampling;

			[SerializeField]
			public bool ambientOnly;

			[SerializeField]
			public OcclusionSource occlusionSource;

			[SerializeField]
			public bool debug;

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

		[SerializeField]
		private Shader _aoShader;

		private Material _aoMaterial;

		private CommandBuffer _aoCommands;

		private PropertyObserver _propertyObserver;

		[SerializeField]
		private Mesh _quadMesh;

		private int _OcclusionTexture;

		private int _Intensity;

		private int _Radius;

		private int _Downsample;

		private int _SampleCount;

		public bool isAmbientOnlySupported
		{
			get
			{
				return false;
			}
		}

		public bool isGBufferAvailable
		{
			get
			{
				return false;
			}
		}

		private float intensity
		{
			get
			{
				return 0f;
			}
		}

		private float radius
		{
			get
			{
				return 0f;
			}
		}

		private SampleCount sampleCount
		{
			get
			{
				return SampleCount.Lowest;
			}
		}

		private int sampleCountValue
		{
			get
			{
				return 0;
			}
		}

		private OcclusionSource occlusionSource
		{
			get
			{
				return OcclusionSource.DepthTexture;
			}
		}

		private bool downsampling
		{
			get
			{
				return false;
			}
		}

		private bool ambientOnly
		{
			get
			{
				return false;
			}
		}

		private Shader aoShader
		{
			get
			{
				return null;
			}
		}

		private Material aoMaterial
		{
			get
			{
				return null;
			}
		}

		private CommandBuffer aoCommands
		{
			get
			{
				return null;
			}
		}

		private Camera targetCamera
		{
			get
			{
				return null;
			}
		}

		private PropertyObserver propertyObserver
		{
			get
			{
				return null;
			}
		}

		private Mesh quadMesh
		{
			get
			{
				return null;
			}
		}

		private void BuildAOCommands()
		{
		}

		private void ExecuteAOPass(RenderTexture source, RenderTexture destination)
		{
		}

		private void UpdateMaterialProperties()
		{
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

		private void OnDestroy()
		{
		}

		private void OnPreRender()
		{
		}

		[ImageEffectOpaque]
		private void OnRenderImage(RenderTexture source, RenderTexture destination)
		{
		}
	}
}
