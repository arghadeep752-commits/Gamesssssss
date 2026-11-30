using System;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.Rendering;

namespace UnityStandardAssets.CinematicEffects
{
	[ExecuteInEditMode]
	[ImageEffectAllowedInSceneView]
	public class ScreenSpaceReflection : MonoBehaviour
	{
		public enum SSRResolution
		{
			High = 0,
			Low = 2
		}

		public enum SSRReflectionBlendType
		{
			PhysicallyBased = 0,
			Additive = 1
		}

		[Serializable]
		[StructLayout((LayoutKind)0, Size = 52)]
		public struct SSRSettings
		{
			public class LayoutAttribute : PropertyAttribute
			{
			}

			[Layout]
			public ReflectionSettings reflectionSettings;

			[Layout]
			public IntensitySettings intensitySettings;

			[Layout]
			public ScreenEdgeMask screenEdgeMask;

			private static readonly SSRSettings s_Default;

			public static SSRSettings defaultSettings
			{
				get
				{
					return default(SSRSettings);
				}
			}
		}

		[Serializable]
		[StructLayout((LayoutKind)0, Size = 16)]
		public struct IntensitySettings
		{
			public float reflectionMultiplier;

			public float fadeDistance;

			public float fresnelFade;

			public float fresnelFadePower;
		}

		[Serializable]
		[StructLayout((LayoutKind)0, Size = 32)]
		public struct ReflectionSettings
		{
			public SSRReflectionBlendType blendType;

			public SSRResolution reflectionQuality;

			public float maxDistance;

			public int iterationCount;

			public int stepSize;

			public float widthModifier;

			public float reflectionBlur;

			public bool reflectBackfaces;
		}

		[Serializable]
		[StructLayout((LayoutKind)0, Size = 4)]
		public struct ScreenEdgeMask
		{
			public float intensity;
		}

		private enum PassIndex
		{
			RayTraceStep = 0,
			CompositeFinal = 1,
			Blur = 2,
			CompositeSSR = 3,
			MinMipGeneration = 4,
			HitPointToReflections = 5,
			BilateralKeyPack = 6,
			BlitDepthAsCSZ = 7,
			PoissonBlur = 8
		}

		[SerializeField]
		public SSRSettings settings;

		private bool highlightSuppression;

		private bool traceBehindObjects;

		private bool treatBackfaceHitAsMiss;

		private bool bilateralUpsample;

		[SerializeField]
		private Shader m_Shader;

		private Material m_Material;

		private Camera m_Camera;

		private CommandBuffer m_CommandBuffer;

		private static int kNormalAndRoughnessTexture;

		private static int kHitPointTexture;

		private static int[] kReflectionTextures;

		private static int kFilteredReflections;

		private static int kBlurTexture;

		private static int kFinalReflectionTexture;

		private static int kTempTexture;

		private static int kRayStepSize;

		private static int kAdditiveReflection;

		private static int kBilateralUpsampling;

		private static int kTreatBackfaceHitAsMiss;

		private static int kAllowBackwardsRays;

		private static int kTraceBehindObjects;

		private static int kMaxSteps;

		private static int kFullResolutionFiltering;

		private static int kHalfResolution;

		private static int kHighlightSuppression;

		private static int kPixelsPerMeterAtOneMeter;

		private static int kScreenEdgeFading;

		private static int kReflectionBlur;

		private static int kMaxRayTraceDistance;

		private static int kFadeDistance;

		private static int kLayerThickness;

		private static int kSSRMultiplier;

		private static int kFresnelFade;

		private static int kFresnelFadePower;

		private static int kReflectionBufferSize;

		private static int kScreenSize;

		private static int kInvScreenSize;

		private static int kProjInfo;

		private static int kCameraClipInfo;

		private static int kProjectToPixelMatrix;

		private static int kWorldToCameraMatrix;

		private static int kCameraToWorldMatrix;

		private static int kAxis;

		private static int kCurrentMipLevel;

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

		private void Awake()
		{
		}

		private void OnEnable()
		{
		}

		private void OnDisable()
		{
		}

		public void OnPreRender()
		{
		}
	}
}
