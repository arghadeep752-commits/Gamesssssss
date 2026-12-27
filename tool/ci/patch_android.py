"""Turns the project made by `flutter create` into the Ujaas Android app."""
import glob, os, re, shutil
A = 'android/app'
for f in glob.glob(f'{A}/src/main/kotlin/**/*.kt', recursive=True): os.remove(f)
shutil.copytree('android_overlay/kotlin', f'{A}/src/main/kotlin', dirs_exist_ok=True)
for d in glob.glob(f'{A}/src/main/res/mipmap-*'): shutil.rmtree(d)
shutil.copytree('android_overlay/res', f'{A}/src/main/res', dirs_exist_ok=True)
shutil.copy('android_overlay/AndroidManifest.xml', f'{A}/src/main/AndroidManifest.xml')
p = f'{A}/build.gradle.kts'; s = open(p).read()
s = re.sub(r'minSdk\s*=\s*[^\n]+', 'minSdk = 26', s)
s = s.replace('defaultConfig {', 'defaultConfig {\n        externalNativeBuild { cmake { arguments += listOf("-DANDROID_STL=c++_shared") } }', 1)
s = s.replace('buildTypes {', '''buildFeatures { buildConfig = true }
    androidResources { noCompress += "onnx" }
    externalNativeBuild { cmake { path = file("../../native/CMakeLists.txt") } }
    val keys = Properties().apply { val f = rootProject.file("key.properties"); if (f.exists()) f.inputStream().use { load(it) } }
    signingConfigs { if (keys.containsKey("storeFile")) create("release") { storeFile = file(keys.getProperty("storeFile")); storePassword = keys.getProperty("storePassword"); keyAlias = keys.getProperty("keyAlias"); keyPassword = keys.getProperty("keyPassword") } }
    buildTypes {''', 1)
s = re.sub(r'signingConfig\s*=\s*signingConfigs\.getByName\("debug"\)', 'signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")\n            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")', s)
s += '''
dependencies {
    implementation("com.microsoft.onnxruntime:onnxruntime-android:1.20.0")
    implementation("com.google.mlkit:face-mesh-detection:16.0.0-beta3")
    implementation("androidx.exifinterface:exifinterface:1.3.7")
    implementation("androidx.core:core-ktx:1.13.1")
}
'''
open(p, 'w').write('import java.util.Properties\n\n' + s); open(f'{A}/proguard-rules.pro', 'w').write('-keep class ai.onnxruntime.** { *; }\n-keep class app.ujaas.Engine { *; }\n-keep class com.google.mlkit.** { *; }\n-keep class com.google.android.gms.internal.mlkit_** { *; }\n-keep class * implements com.google.firebase.components.ComponentRegistrar { *; }\n-dontwarn com.google.**\n')
os.makedirs(f'{A}/src/main/assets/models', exist_ok=True)
for f in glob.glob('kit/*.onnx'): shutil.copy(f, f'{A}/src/main/assets/models/')
print(open(p).read())
