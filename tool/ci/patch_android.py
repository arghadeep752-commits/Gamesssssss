#!/usr/bin/env python3
"""Turns the Android project made by `flutter create --org app --project-name naro`
into NARO: manifest, icons, splash, signing and build settings.
Run from the repository root after `flutter create`.
"""
import os
import re
import shutil
import sys

ROOT = os.getcwd()
ANDROID = os.path.join(ROOT, "android")
APP = os.path.join(ANDROID, "app")
OVERLAY = os.path.join(ROOT, "android_overlay")


def die(message):
    print(f"patch_android: {message}", file=sys.stderr)
    sys.exit(1)


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


def patch_gradle():
    path = os.path.join(APP, "build.gradle.kts")
    if not os.path.exists(path):
        die("android/app/build.gradle.kts not found; run flutter create first")
    g = read(path)
    if 'namespace = "app.naro"' not in g:
        die("unexpected namespace; flutter create must use --org app --project-name naro")

    g = g.replace("minSdk = flutter.minSdkVersion", "minSdk = maxOf(flutter.minSdkVersion, 24)")

    keystore = '''
val keystoreProperties = Properties()
val keystoreFile = rootProject.file("key.properties")
if (keystoreFile.exists()) {
    keystoreFile.inputStream().use { stream -> keystoreProperties.load(stream) }
}

'''
    g = "import java.util.Properties\n\n" + g
    g = g.replace("android {", keystore + "android {", 1)

    signing = '''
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
'''
    g = g.replace("    buildTypes {", signing + "\n    buildTypes {", 1)

    release = re.search(r"release \{.*?\n        \}", g, flags=re.S)
    if not release:
        die("release build type not found")
    g = g[: release.start()] + '''release {
            signingConfig = if (keystoreFile.exists()) signingConfigs.getByName("release") else signingConfigs.getByName("debug")
            isMinifyEnabled = false
            isShrinkResources = false
        }''' + g[release.end():]
    write(path, g)
    print("patched app/build.gradle.kts")


def copy_tree(src, dst):
    for base, _dirs, files in os.walk(src):
        rel = os.path.relpath(base, src)
        for name in files:
            target = os.path.join(dst, rel)
            os.makedirs(target, exist_ok=True)
            shutil.copy2(os.path.join(base, name), os.path.join(target, name))


def patch_sources():
    shutil.copy2(os.path.join(OVERLAY, "AndroidManifest.xml"), os.path.join(APP, "src", "main", "AndroidManifest.xml"))
    copy_tree(os.path.join(OVERLAY, "app", "src", "main", "res"), os.path.join(APP, "src", "main", "res"))
    print("copied manifest, icons, splash and themes")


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
