using System;
using System.Runtime.InteropServices;
using UnityEngine;

namespace UnityStandardAssets.CinematicEffects
{
	[ExecuteInEditMode]
	public class DepthOfField : MonoBehaviour
	{
		private enum Passes
		{
			BlurAlphaWeighted = 0,
			BoxBlur = 1,
			DilateFgCocFromColor = 2,
			DilateFgCoc = 3,
			CaptureCocExplicit = 4,
			VisualizeCocExplicit = 5,
			CocPrefilter = 6,
			CircleBlur = 7,
			CircleBlurWithDilatedFg = 8,
			CircleBlurLowQuality = 9,
			CircleBlowLowQualityWithDilatedFg = 10,
			MergeExplicit = 11,
			ShapeLowQuality = 12,
			ShapeLowQualityDilateFg = 13,
			ShapeLowQualityMerge = 14,
			ShapeLowQualityMergeDilateFg = 15,
			ShapeMediumQuality = 16,
			ShapeMediumQualityDilateFg = 17,
			ShapeMediumQualityMerge = 18,
			ShapeMediumQualityMergeDilateFg = 19,
			ShapeHighQuality = 20,
			ShapeHighQualityDilateFg = 21,
			ShapeHighQualityMerge = 22,
			ShapeHighQualityMergeDilateFg = 23
		}

		private enum MedianPasses
		{
			Median3 = 0,
			Median3X3 = 1
		}

		private enum BokehTexturesPasses
		{
			Apply = 0,
			Collect = 1
		}

		public enum TweakMode
		{
			Range = 0,
			Explicit = 1
		}

		public enum ApertureShape
		{
			Circular = 0,
			Hexagonal = 1,
			Octogonal = 2
		}

		public enum QualityPreset
		{
			Low = 0,
			Medium = 1,
			High = 2
		}

		public enum FilterQuality
		{
			None = 0,
			Normal = 1,
			High = 2
		}

		[Serializable]
		[StructLayout((LayoutKind)0, Size = 20)]
		public struct GlobalSettings
		{
			public bool visualizeFocus;

			public TweakMode tweakMode;

			public QualityPreset filteringQuality;

			public ApertureShape apertureShape;

			public float apertureOrientation;

			public static GlobalSettings defaultSettings
			{
				get
				{
					return default(GlobalSettings);
				}
			}
		}

		[Serializable]
		[StructLayout((LayoutKind)0, Size = 12)]
		public struct QualitySettings
		{
			public bool prefilterBlur;

			public FilterQuality medianFilter;

			public bool dilateNearBlur;

			public static QualitySettings[] presetQualitySettings;
		}

		[Serializable]
		public struct FocusSettings
		{
			public Transform transform;

			public float focusPlane;

			public float range;

			public float nearPlane;

			public float nearFalloff;

			public float farPlane;

			public float farFalloff;

			public float nearBlurRadius;

			public float farBlurRadius;

			public static FocusSettings defaultSettings
			{
				get
				{
					return default(FocusSettings);
				}
			}
		}

		[Serializable]
		public struct BokehTextureSettings
		{
			public Texture2D texture;

			public float scale;

			public float intensity;

			public float threshold;

			public float spawnHeuristic;

			public static BokehTextureSettings defaultSettings
			{
				get
				{
					return default(BokehTextureSettings);
				}
			}
		}

		private const float kMaxBlur = 40f;

		public GlobalSettings settings;

		public FocusSettings focus;

		public BokehTextureSettings bokehTexture;

		[SerializeField]
		private Shader m_FilmicDepthOfFieldShader;

		[SerializeField]
		private Shader m_MedianFilterShader;

		[SerializeField]
		private Shader m_TextureBokehShader;

		private RenderTextureUtility m_RTU;

		private Material m_FilmicDepthOfFieldMaterial;

		private Material m_MedianFilterMaterial;

		private Material m_TextureBokehMaterial;

		private ComputeBuffer m_ComputeBufferDrawArgs;

		private ComputeBuffer m_ComputeBufferPoints;

		private QualitySettings m_CurrentQualitySettings;

		private float m_LastApertureOrientation;

		private Vector4 m_OctogonalBokehDirection1;

		private Vector4 m_OctogonalBokehDirection2;

		private Vector4 m_OctogonalBokehDirection3;

		private Vector4 m_OctogonalBokehDirection4;

		private Vector4 m_HexagonalBokehDirection1;

		private Vector4 m_HexagonalBokehDirection2;

		private Vector4 m_HexagonalBokehDirection3;

		private int m_BlurParams;

		private int m_BlurCoe;

		private int m_Offsets;

		private int m_BlurredColor;

		private int m_SpawnHeuristic;

		private int m_BokehParams;

		private int m_Convolved_TexelSize;

		private int m_SecondTex;

		private int m_ThirdTex;

		private int m_MainTex;

		private int m_Screen;

		public Shader filmicDepthOfFieldShader
		{
			get
			{
				return null;
			}
		}

		public Shader medianFilterShader
		{
			get
			{
				return null;
			}
		}

		public Shader textureBokehShader
		{
			get
			{
				return null;
			}
		}

		public Material filmicDepthOfFieldMaterial
		{
			get
			{
				return null;
			}
		}

		public Material medianFilterMaterial
		{
			get
			{
				return null;
			}
		}

		public Material textureBokehMaterial
		{
			get
			{
				return null;
			}
		}

		public ComputeBuffer computeBufferDrawArgs
		{
			get
			{
				return null;
			}
		}

		public ComputeBuffer computeBufferPoints
		{
			get
			{
				return null;
			}
		}

		private bool shouldPerformBokeh
		{
			get
			{
				return false;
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

		[ImageEffectOpaque]
		private void OnRenderImage(RenderTexture source, RenderTexture destination)
		{
		}

		private void DoDepthOfField(RenderTexture source, RenderTexture destination)
		{
		}

		private void DoHexagonalBlur(RenderTexture blurredFgCoc, ref RenderTexture src, ref RenderTexture dst, float maxRadius)
		{
		}

		private void DoOctogonalBlur(RenderTexture blurredFgCoc, ref RenderTexture src, ref RenderTexture dst, float maxRadius)
		{
		}

		private void DoCircularBlur(RenderTexture blurredFgCoc, ref RenderTexture src, ref RenderTexture dst, float maxRadius)
		{
		}

		private void ComputeCocParameters(out Vector4 blurParams, out Vector4 blurCoe)
		{
			blurParams = default(Vector4);
			blurCoe = default(Vector4);
		}

		private void ReleaseComputeResources()
		{
		}

		private void ComputeBlurDirections(bool force)
		{
		}

		private static void Rotate2D(ref Vector4 direction, float cosinus, float sinus)
		{
		}

		private static void SwapRenderTexture(ref RenderTexture src, ref RenderTexture dst)
		{
		}

		private static void GetDirectionalBlurPassesFromRadius(RenderTexture blurredFgCoc, float maxRadius, out int blurPass, out int blurAndMergePass)
		{
			blurPass = default(int);
			blurAndMergePass = default(int);
		}
	}
}
