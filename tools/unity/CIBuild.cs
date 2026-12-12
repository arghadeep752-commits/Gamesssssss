// Added by the CI workflow: builds the decompiled project into an Android APK (scenes in the game's original order).
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEngine;

public static class CIBuild
{
    static readonly string[] Order = { "Assets/Scenes/MainMenu.unity", "Assets/Scenes/GameScene.unity" };

    public static void BuildAndroid()
    {
        var scenes = Order.Where(File.Exists).ToList();
        foreach (var s in EditorBuildSettings.scenes.Where(s => s.enabled).Select(s => s.path))
            if (!scenes.Contains(s)) scenes.Add(s);
        Debug.Log("[ITA] scenes: " + string.Join(", ", scenes));
        // Mono + no code stripping: the decompiled stand-in DLLs crash Unity's IL2CPP linker (UnityLinker).
        // Mono on Android is 32-bit ARM, which 64-bit phones also run.
        PlayerSettings.SetScriptingBackend(NamedBuildTarget.Android, ScriptingImplementation.Mono2x);
        PlayerSettings.SetManagedStrippingLevel(NamedBuildTarget.Android, ManagedStrippingLevel.Disabled);
        PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARMv7;
        EditorUserBuildSettings.buildAppBundle = false;
        Directory.CreateDirectory("Build");
        var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
        {
            scenes = scenes.ToArray(),
            locationPathName = "Build/IndianTheftAura-Unity6.apk",
            target = BuildTarget.Android,
            options = BuildOptions.None
        });
        Debug.Log($"[ITA] build result: {report.summary.result}, size {report.summary.totalSize}, errors {report.summary.totalErrors}");
        EditorApplication.Exit(report.summary.result == BuildResult.Succeeded ? 0 : 1);
    }
}
