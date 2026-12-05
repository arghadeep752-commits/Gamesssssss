#!/usr/bin/env python3
"""Turns the project made by `flutter create --org app --project-name cloudpc`
into the Cloud PC Android app: manifest, Kotlin service/installer, icons,
proot jniLibs, signing and build settings. Run from app/ after flutter create.

targetSdk stays at 28 on purpose: the PC runs Linux programs from the app's
own storage through proot, which newer target levels forbid. The app is
installed from GitHub, not Google Play.
"""
import os
import re
import shutil
import sys

ROOT = os.getcwd()
ANDROID = os.path.join(ROOT, "android")
APP = os.path.join(ANDROID, "app")
OVERLAY = os.path.join(ROOT, "android_overlay")
MAIN = os.path.join(APP, "src", "main")
PACKAGE_DIR = os.path.join(MAIN, "kotlin", "app", "cloudpc")


def die(msg):
    print(f"patch_android: {msg}", file=sys.stderr)
    sys.exit(1)


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


def sub_once(pattern, repl, text, what):
    new, n = re.subn(pattern, repl, text, count=1)
    if n != 1:
        die(f"could not patch {what} (pattern {pattern!r})")
    return new


def patch_gradle():
    path = os.path.join(APP, "build.gradle.kts")
    if not os.path.exists(path):
        die("android/app/build.gradle.kts not found - run flutter create first")
    g = read(path)
    if 'namespace = "app.cloudpc"' not in g:
        die("unexpected namespace; use flutter create --org app --project-name cloudpc")

    g = sub_once(r"minSdk\s*=\s*[^\n]+", "minSdk = 26", g, "minSdk")
    g = sub_once(r"targetSdk\s*=\s*[^\n]+", "targetSdk = 28", g, "targetSdk")
    g = sub_once(r"compileSdk\s*=\s*flutter\.compileSdkVersion",
                 "compileSdk = maxOf(flutter.compileSdkVersion, 36)", g, "compileSdk")

    keystore = '''
val keystoreProperties = Properties()
val keystoreFile = rootProject.file("key.properties")
if (keystoreFile.exists()) {
    keystoreFile.inputStream().use { stream -> keystoreProperties.load(stream) }
}

'''
    g = "import java.util.Properties\n\n" + g
    g = g.replace("android {", keystore + "android {", 1)

    extra = '''
    signingConfigs {
        create("release") {
            if (keystoreFile.exists()) {
                storeFile = file(keystoreProperties.getProperty("storeFile"))
                storePassword = keystoreProperties.getProperty("storePassword")
                keyAlias = keystoreProperties.getProperty("keyAlias")
                keyPassword = keystoreProperties.getProperty("keyPassword")
            }
        }
    }

    // proot and its loader must be real files in nativeLibraryDir to be executed.
    packaging {
        jniLibs {
            useLegacyPackaging = true
            keepDebugSymbols += setOf("**/libproot.so", "**/libproot-loader.so", "**/libproot-loader32.so", "**/libtalloc.so", "**/libandroid-shmem.so")
        }
    }

    // targetSdk 28 is intentional (see tool/ci/patch_android.py).
    lint {
        checkReleaseBuilds = false
        abortOnError = false
        disable += setOf("ExpiredTargetSdkVersion", "OldTargetApi")
    }
'''
    if "    buildTypes {" not in g:
        die("buildTypes block not found")
    g = g.replace("    buildTypes {", extra + "\n    buildTypes {", 1)

    release_old = re.search(r"release \{.*?\n        \}", g, flags=re.S)
    if not release_old:
        die("release build type not found")
    release_new = '''release {
            signingConfig = if (keystoreFile.exists()) signingConfigs.getByName("release") else signingConfigs.getByName("debug")
            isMinifyEnabled = false
            isShrinkResources = false
        }'''
    g = g[: release_old.start()] + release_new + g[release_old.end():]

    g += '''
dependencies {
    implementation("com.github.luben:zstd-jni:1.5.6-3@aar")
}
'''
    write(path, g)
    print("patched app/build.gradle.kts")


def copy_tree(src, dst):
    for base, _dirs, files in os.walk(src):
        rel = os.path.relpath(base, src)
        for name in files:
            target_dir = os.path.join(dst, rel)
            os.makedirs(target_dir, exist_ok=True)
            shutil.copy2(os.path.join(base, name), os.path.join(target_dir, name))


def patch_sources():
    shutil.copy2(os.path.join(OVERLAY, "AndroidManifest.xml"), os.path.join(MAIN, "AndroidManifest.xml"))
    os.makedirs(PACKAGE_DIR, exist_ok=True)
    for name in os.listdir(PACKAGE_DIR):
        os.remove(os.path.join(PACKAGE_DIR, name))
    for name in sorted(os.listdir(os.path.join(OVERLAY, "kotlin"))):
        shutil.copy2(os.path.join(OVERLAY, "kotlin", name), os.path.join(PACKAGE_DIR, name))
    res = os.path.join(MAIN, "res")
    copy_tree(os.path.join(OVERLAY, "res"), res)
    # The adaptive icon replaces the template's launcher icon on Android 8+.
    jni_src = os.path.join(OVERLAY, "jniLibs")
    if not os.path.isdir(jni_src):
        die("android_overlay/jniLibs is missing - run tool/ci/fetch_proot.sh first")
    copy_tree(jni_src, os.path.join(MAIN, "jniLibs"))
    for abi in ("arm64-v8a", "x86_64"):
        for lib in ("libproot.so", "libproot-loader.so", "libtalloc.so", "libandroid-shmem.so"):
            if not os.path.exists(os.path.join(MAIN, "jniLibs", abi, lib)):
                die(f"missing jniLibs/{abi}/{lib}")
    print("copied manifest, Kotlin sources, resources and jniLibs")


def patch_properties():
    path = os.path.join(ANDROID, "gradle.properties")
    p = read(path)
    p = re.sub(r"org\.gradle\.jvmargs=.*", "org.gradle.jvmargs=-Xmx4G -XX:MaxMetaspaceSize=1G -XX:+HeapDumpOnOutOfMemoryError", p)
    if "org.gradle.caching" not in p:
        p += "\norg.gradle.caching=true\n"
    write(path, p)
    print("patched gradle.properties")


if __name__ == "__main__":
    patch_gradle()
    patch_sources()
    patch_properties()
    print("Android project ready")
