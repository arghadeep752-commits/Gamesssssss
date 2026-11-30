using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEngine;
using UnityEngine.Rendering;

namespace PH2.EditorTools
{
    /// <summary>
    /// Player settings and the Android build for PSYCHOPATH HUNT 2.
    ///   Unity -batchmode -buildTarget Android -executeMethod PH2.EditorTools.PH2Build.BuildAndroid -buildNumber N -outputApk path [-testApk path]
    /// Also available from the "Psychopath Hunt 2" menu in the editor.
    /// </summary>
    public static class PH2Build
    {
        public const string ApplicationId = "com.psychopathhunt2.game";
        const string DefaultApk = "Build/PsychopathHunt2.apk";
        static readonly string[] Scenes =
        {
            "Assets/Escenas/EscenaMenu/EscenaMenu.unity",
            "Assets/Escenas/EscenaPatio/EscenaPatio.unity",
            "Assets/Escenas/EscenaJuego/EscenaJuego.unity",
            "Assets/Escenas/EscenaSalida/EscenaSalida.unity",
        };

        [MenuItem("Psychopath Hunt 2/Apply Player Settings")]
        public static void ApplyMenu() { Configure(1); }

        [MenuItem("Psychopath Hunt 2/Build Android APK")]
        public static void BuildMenu() { Build(1, DefaultApk, null); }

        public static void BuildAndroid()
        {
            int exitCode = 1;
            try
            {
                string[] args = System.Environment.GetCommandLineArgs();
                int buildNumber = 1;
                string output = DefaultApk, testApk = null;
                for (int i = 0; i < args.Length - 1; i++)
                {
                    if (args[i] == "-buildNumber") int.TryParse(args[i + 1], out buildNumber);
                    else if (args[i] == "-outputApk") output = args[i + 1];
                    else if (args[i] == "-testApk") testApk = args[i + 1];
                }
                exitCode = Build(buildNumber, output, testApk) ? 0 : 1;
            }
            catch (System.Exception e)
            {
                Debug.LogError("[PH2-ERR] build script crashed: " + e);
            }
            EditorApplication.Exit(exitCode);
        }

        static bool Build(int buildNumber, string output, string testApk)
        {
            Debug.Log("[PH2] Unity " + Application.unityVersion + ", build " + buildNumber);
            AssetDatabase.Refresh(ImportAssetOptions.ForceSynchronousImport);
            Configure(buildNumber);
            PrepareAssets();
            BakeColliders();
            AssetDatabase.SaveAssets();
            bool ok = BuildApk(output, false);
            if (ok && !string.IsNullOrEmpty(testApk))
            {
                PlayerSettings.Android.targetArchitectures = AndroidArchitecture.X86_64;
                bool t = BuildApk(testApk, true);
                if (!t) Debug.LogWarning("[PH2] emulator test APK failed (the phone APK is fine)");
                PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64;
            }
            return ok;
        }

        static bool BuildApk(string output, bool test)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(output)));
            PlayerSettings.SetScriptingDefineSymbols(NamedBuildTarget.Android, test ? "PH2_TEST" : "");
            BuildPlayerOptions o = new BuildPlayerOptions
            {
                scenes = Scenes,
                locationPathName = output,
                target = BuildTarget.Android,
                targetGroup = BuildTargetGroup.Android,
                options = BuildOptions.None,
            };
            BuildReport report = BuildPipeline.BuildPlayer(o);
            BuildSummary s = report.summary;
            Debug.Log("[PH2] " + (test ? "test " : "") + "build " + s.result + ": " + s.totalSize / (1024 * 1024) + " MB, " +
                      s.totalErrors + " errors, " + s.totalTime);
            PlayerSettings.SetScriptingDefineSymbols(NamedBuildTarget.Android, "");
            if (s.result != BuildResult.Succeeded)
            {
                foreach (BuildStep step in report.steps)
                    foreach (BuildStepMessage m in step.messages)
                        if (m.type == LogType.Error || m.type == LogType.Exception) Debug.LogError("[PH2-ERR] " + m.content);
                return false;
            }
            return true;
        }

        static void Configure(int buildNumber)
        {
            PlayerSettings.companyName = "PH2";
            PlayerSettings.productName = "Psychopath Hunt 2";
            PlayerSettings.bundleVersion = "2.0." + buildNumber;
            PlayerSettings.Android.bundleVersionCode = 2000 + Mathf.Max(1, buildNumber);
            PlayerSettings.SetApplicationIdentifier(NamedBuildTarget.Android, ApplicationId);
            PlayerSettings.SetScriptingBackend(NamedBuildTarget.Android, ScriptingImplementation.IL2CPP);
            PlayerSettings.SetManagedStrippingLevel(NamedBuildTarget.Android, ManagedStrippingLevel.Minimal);
            PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64;
            PlayerSettings.Android.minSdkVersion = AndroidSdkVersions.AndroidApiLevel23;
            PlayerSettings.Android.targetSdkVersion = AndroidSdkVersions.AndroidApiLevelAuto;
            PlayerSettings.colorSpace = ColorSpace.Gamma;
            PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.Android, false);
            PlayerSettings.SetGraphicsAPIs(BuildTarget.Android, new[] { GraphicsDeviceType.OpenGLES3 });
            PlayerSettings.gpuSkinning = true;
            PlayerSettings.defaultInterfaceOrientation = UIOrientation.AutoRotation;
            PlayerSettings.allowedAutorotateToLandscapeLeft = true;
            PlayerSettings.allowedAutorotateToLandscapeRight = true;
            PlayerSettings.allowedAutorotateToPortrait = false;
            PlayerSettings.allowedAutorotateToPortraitUpsideDown = false;
            PlayerSettings.Android.renderOutsideSafeArea = true;
            PlayerSettings.Android.startInFullscreen = true;
            EditorUserBuildSettings.buildAppBundle = false;
            PlayerSettings.SplashScreen.show = false;
            PlayerSettings.SplashScreen.showUnityLogo = false;
            PlayerSettings.SplashScreen.backgroundColor = Color.black;
            UseLegacyInputManager();
            SetIcons();
            EditorBuildSettingsScene[] list = new EditorBuildSettingsScene[Scenes.Length];
            for (int i = 0; i < Scenes.Length; i++) list[i] = new EditorBuildSettingsScene(Scenes[i], true);
            EditorBuildSettings.scenes = list;

            string keystore = System.Environment.GetEnvironmentVariable("PH2_KEYSTORE");
            if (!string.IsNullOrEmpty(keystore) && File.Exists(keystore))
            {
                string pass = System.Environment.GetEnvironmentVariable("PH2_KEYSTORE_PASS");
                PlayerSettings.Android.useCustomKeystore = true;
                PlayerSettings.Android.keystoreName = keystore;
                PlayerSettings.Android.keystorePass = pass;
                PlayerSettings.Android.keyaliasName = System.Environment.GetEnvironmentVariable("PH2_KEY_ALIAS");
                PlayerSettings.Android.keyaliasPass = pass;
                Debug.Log("[PH2] signing with the project keystore");
            }
            else
            {
                PlayerSettings.Android.useCustomKeystore = false;
                Debug.Log("[PH2] signing with a debug key");
            }

            // no real-time shadows: the house is lit by ambient light and fog, like the original
            int current = QualitySettings.GetQualityLevel();
            for (int i = 0; i < QualitySettings.names.Length; i++)
            {
                QualitySettings.SetQualityLevel(i, false);
                QualitySettings.shadows = UnityEngine.ShadowQuality.Disable;
                QualitySettings.vSyncCount = 0;
                QualitySettings.antiAliasing = 2;
                QualitySettings.skinWeights = SkinWeights.FourBones;
            }
            QualitySettings.SetQualityLevel(current, false);
        }

        static void SetIcons()
        {
            const string path = "Assets/PH2/Branding/ph2_icon_1024.png";
            AssetDatabase.ImportAsset(path, ImportAssetOptions.ForceSynchronousImport);
            Texture2D icon = AssetDatabase.LoadAssetAtPath<Texture2D>(path);
            if (icon == null)
            {
                Debug.LogWarning("[PH2] icon missing: " + path);
                return;
            }
            PlayerSettings.SetIcons(NamedBuildTarget.Unknown, new[] { icon }, IconKind.Any);
            foreach (PlatformIconKind kind in PlayerSettings.GetSupportedIconKinds(NamedBuildTarget.Android))
            {
                PlatformIcon[] icons = PlayerSettings.GetPlatformIcons(NamedBuildTarget.Android, kind);
                foreach (PlatformIcon pi in icons)
                {
                    if (kind.ToString().Contains("Adaptive")) pi.SetTextures(icon, icon);
                    else pi.SetTexture(icon);
                }
                PlayerSettings.SetPlatformIcons(NamedBuildTarget.Android, kind, icons);
            }
        }

        static void UseLegacyInputManager()
        {
            Object[] assets = AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/ProjectSettings.asset");
            if (assets == null || assets.Length == 0) return;
            SerializedObject so = new SerializedObject(assets[0]);
            SerializedProperty handler = so.FindProperty("activeInputHandler");
            if (handler != null && handler.intValue != 0)
            {
                handler.intValue = 0;
                so.ApplyModifiedPropertiesWithoutUndo();
            }
        }

        /// <summary>Adds the furniture colliders in the editor, where meshes are not yet static-batched.</summary>
        static void BakeColliders()
        {
            const string path = "Assets/Escenas/EscenaJuego/EscenaJuego.unity";
            var scene = UnityEditor.SceneManagement.EditorSceneManager.OpenScene(path, UnityEditor.SceneManagement.OpenSceneMode.Single);
            GameObject root = null;
            foreach (GameObject g in scene.GetRootGameObjects()) if (g.name == "Elementos_De_Escena") root = g;
            if (root == null) { Debug.LogWarning("[PH2] collider bake: house root not found"); return; }
            PH2Layout lay = PH2Layout.Load();
            int n = PH2Game.AddFurnitureColliders(root.transform, lay != null ? lay.floorY : -0.46f);
            UnityEditor.SceneManagement.EditorSceneManager.MarkSceneDirty(scene);
            UnityEditor.SceneManagement.EditorSceneManager.SaveScene(scene);
            Debug.Log("[PH2] baked " + n + " furniture colliders into the game scene");
        }

        static void PrepareAssets()
        {
            // fonts used by the new UI must be dynamic with their data included
            foreach (string dir in new[] { "Assets/Resources/PH2/Fonts" })
            {
                if (!Directory.Exists(dir)) continue;
                foreach (string f in Directory.GetFiles(dir, "*.ttf"))
                {
                    TrueTypeFontImporter imp = AssetImporter.GetAtPath(f.Replace('\\', '/')) as TrueTypeFontImporter;
                    if (imp == null) continue;
                    if (imp.fontTextureCase == FontTextureCase.Dynamic && imp.includeFontData) continue;
                    imp.fontTextureCase = FontTextureCase.Dynamic;
                    imp.includeFontData = true;
                    imp.SaveAndReimport();
                }
            }
            // UI pictures: uncompressed, no mipmaps, clamped
            foreach (string dir in new[] { "Assets/Resources/PH2/UI", "Assets/Resources/PH2" })
            {
                if (!Directory.Exists(dir)) continue;
                foreach (string f in Directory.GetFiles(dir, "*.png"))
                {
                    TextureImporter ti = AssetImporter.GetAtPath(f.Replace('\\', '/')) as TextureImporter;
                    if (ti == null) continue;
                    bool dirty = ti.mipmapEnabled || ti.textureCompression != TextureImporterCompression.Uncompressed ||
                                 ti.wrapMode != TextureWrapMode.Clamp || ti.npotScale != TextureImporterNPOTScale.None || !ti.alphaIsTransparency;
                    if (!dirty) continue;
                    ti.textureType = TextureImporterType.Default;
                    ti.mipmapEnabled = false;
                    ti.textureCompression = TextureImporterCompression.Uncompressed;
                    ti.wrapMode = TextureWrapMode.Clamp;
                    ti.npotScale = TextureImporterNPOTScale.None;
                    ti.alphaIsTransparency = true;
                    ti.SaveAndReimport();
                }
            }
        }
    }
}
