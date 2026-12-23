using System;
using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;

namespace EvilVlogger.EditorTools
{
    /// <summary>Project settings and the Android build, run by the cloud workflow.</summary>
    public static class EVBuild
    {
        public static void BuildAndroid()
        {
            int code = 1;
            try
            {
                string[] a = Environment.GetCommandLineArgs();
                Func<string, string, string> arg = (n, d) => { int i = Array.IndexOf(a, n); return i >= 0 && i + 1 < a.Length ? a[i + 1] : d; };
                int number = int.Parse(arg("-buildNumber", "1"));
                AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
                Settings(number);
                Import();
                string scene = Scene();
                bool ok = Build(scene, arg("-outputApk", "Build/EvilVlogger.apk"), false);
                string test = arg("-testApk", "");
                if (ok && test != "")
                {
                    PlayerSettings.Android.targetArchitectures = AndroidArchitecture.X86_64;
                    if (!Build(scene, test, true)) Debug.LogWarning("[EV] the emulator build failed, the phone build is fine");
                }
                code = ok ? 0 : 1;
            }
            catch (Exception e) { Debug.LogError("[EV-ERR] " + e); }
            EditorApplication.Exit(code);
        }

        static void Settings(int number)
        {
            PlayerSettings.companyName = "MXYAN GAMES";
            PlayerSettings.productName = "Evil Vlogger";
            PlayerSettings.bundleVersion = "1.0." + number;
            PlayerSettings.Android.bundleVersionCode = number;
            PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.Android, "com.mxyangames.evilvlogger");
            PlayerSettings.SetScriptingBackend(NamedBuildTarget.Android, ScriptingImplementation.IL2CPP);
            PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64;
            PlayerSettings.colorSpace = ColorSpace.Linear;
            PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.Android, false);
            PlayerSettings.SetGraphicsAPIs(BuildTarget.Android, new[] { GraphicsDeviceType.OpenGLES3 });
            PlayerSettings.gpuSkinning = true;
            PlayerSettings.defaultInterfaceOrientation = UIOrientation.AutoRotation;
            PlayerSettings.allowedAutorotateToLandscapeLeft = PlayerSettings.allowedAutorotateToLandscapeRight = true;
            PlayerSettings.allowedAutorotateToPortrait = PlayerSettings.allowedAutorotateToPortraitUpsideDown = false;
            PlayerSettings.Android.renderOutsideSafeArea = true;
            PlayerSettings.Android.startInFullscreen = true;
            PlayerSettings.SplashScreen.show = true;
            PlayerSettings.SplashScreen.backgroundColor = Color.black;
            EditorUserBuildSettings.buildAppBundle = false;
            var ps = new SerializedObject(AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/ProjectSettings.asset")[0]);
            SerializedProperty input = ps.FindProperty("activeInputHandler");
            if (input != null && input.intValue != 0) { input.intValue = 0; ps.ApplyModifiedPropertiesWithoutUndo(); }
            string key = Environment.GetEnvironmentVariable("EV_KEYSTORE");
            bool own = !string.IsNullOrEmpty(key) && File.Exists(key);
            PlayerSettings.Android.useCustomKeystore = own;
            if (own)
            {
                PlayerSettings.Android.keystoreName = key;
                PlayerSettings.Android.keystorePass = PlayerSettings.Android.keyaliasPass = Environment.GetEnvironmentVariable("EV_KEYSTORE_PASS");
                PlayerSettings.Android.keyaliasName = "evilvlogger";
            }
            for (int i = 0; i < QualitySettings.names.Length; i++)
            {
                QualitySettings.SetQualityLevel(i, false);
                QualitySettings.shadows = UnityEngine.ShadowQuality.Disable;
                QualitySettings.pixelLightCount = 0;
                QualitySettings.vSyncCount = 0;
                QualitySettings.globalTextureMipmapLimit = 0;
                QualitySettings.anisotropicFiltering = AnisotropicFiltering.ForceEnable;
                QualitySettings.skinWeights = SkinWeights.FourBones;
            }
        }

        static void Import()
        {
            if (Directory.Exists("Assets/Resources/Photos"))
                foreach (string f in Directory.GetFiles("Assets/Resources/Photos", "*.jpg"))
                {
                    var t = (TextureImporter)AssetImporter.GetAtPath(f.Replace('\\', '/'));
                    t.wrapMode = TextureWrapMode.Repeat; t.mipmapEnabled = true; t.anisoLevel = 4; t.maxTextureSize = 1024; t.sRGBTexture = true;
                    t.SaveAndReimport();
                }
            foreach (string f in Directory.GetFiles("Assets/Resources/Sounds", "*.ogg"))
            {
                var s = (AudioImporter)AssetImporter.GetAtPath(f.Replace('\\', '/'));
                AudioImporterSampleSettings d = s.defaultSampleSettings;
                d.loadType = f.Contains("music") || f.Contains("night") ? AudioClipLoadType.Streaming : AudioClipLoadType.DecompressOnLoad;
                d.compressionFormat = AudioCompressionFormat.Vorbis; d.quality = 0.75f;
                s.defaultSampleSettings = d;
                s.SaveAndReimport();
            }
            const string icon = "Assets/Branding/icon.png";
            if (File.Exists(icon))
            {
                var t = (TextureImporter)AssetImporter.GetAtPath(icon);
                t.mipmapEnabled = false; t.npotScale = TextureImporterNPOTScale.None; t.textureCompression = TextureImporterCompression.Uncompressed;
                t.SaveAndReimport();
                var tex = AssetDatabase.LoadAssetAtPath<Texture2D>(icon);
                PlayerSettings.SetIcons(NamedBuildTarget.Unknown, new[] { tex }, IconKind.Any);
                foreach (PlatformIconKind k in PlayerSettings.GetSupportedIconKinds(NamedBuildTarget.Android))
                {
                    PlatformIcon[] all = PlayerSettings.GetPlatformIcons(NamedBuildTarget.Android, k);
                    foreach (PlatformIcon i in all) { if (i.maxLayerCount > 1) i.SetTextures(tex, tex); else i.SetTexture(tex); }
                    PlayerSettings.SetPlatformIcons(NamedBuildTarget.Android, k, all);
                }
            }
            // this shader is only used from code, so the build has to be told to keep it
            var gs = new SerializedObject(AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/GraphicsSettings.asset")[0]);
            SerializedProperty list = gs.FindProperty("m_AlwaysIncludedShaders");
            Shader unlit = Shader.Find("Unlit/Color");
            bool there = false;
            for (int i = 0; i < list.arraySize; i++) there |= list.GetArrayElementAtIndex(i).objectReferenceValue == unlit;
            if (!there) { list.InsertArrayElementAtIndex(list.arraySize); list.GetArrayElementAtIndex(list.arraySize - 1).objectReferenceValue = unlit; gs.ApplyModifiedPropertiesWithoutUndo(); }
        }

        static string Scene()
        {
            Directory.CreateDirectory("Assets/Scenes");
            var s = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            RenderSettings.fog = false;
            RenderSettings.skybox = null;
            RenderSettings.ambientMode = AmbientMode.Flat;
            RenderSettings.ambientLight = Color.black;
            new GameObject("Game").AddComponent<Game>();
            EditorSceneManager.SaveScene(s, "Assets/Scenes/Main.unity");
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene("Assets/Scenes/Main.unity", true) };
            AssetDatabase.SaveAssets();
            return "Assets/Scenes/Main.unity";
        }

        static bool Build(string scene, string output, bool test)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(output)));
            var o = new BuildPlayerOptions { scenes = new[] { scene }, locationPathName = output, target = BuildTarget.Android, targetGroup = BuildTargetGroup.Android };
            if (test) o.extraScriptingDefines = new[] { "EV_AUTOTEST" };
            BuildSummary r = BuildPipeline.BuildPlayer(o).summary;
            Debug.Log("[EV] " + output + ": " + r.result + ", " + r.totalSize / 1048576UL + " MB, " + r.totalErrors + " errors");
            return r.result == BuildResult.Succeeded;
        }
    }
}
