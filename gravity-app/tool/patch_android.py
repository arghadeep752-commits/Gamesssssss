#!/usr/bin/env python3
"""Turns the Android project made by `flutter create --org com.gravity --project-name gamemaker`
into Gravity Game Maker: Java sources (MainActivity, APK exporter), manifest, icons, theme,
native assets (game player template + export key), signing and build settings.
Run from gravity-app/ after `flutter create`."""
import os, re, shutil, sys

ROOT = os.getcwd()
ANDROID = os.path.join(ROOT, 'android')
APP = os.path.join(ANDROID, 'app')
OVERLAY = os.path.join(ROOT, 'android_overlay')
MAIN = os.path.join(APP, 'src', 'main')

def die(m): print('patch_android: ' + m, file=sys.stderr); sys.exit(1)
def read(p): return open(p, encoding='utf-8').read()
def write(p, t):
    os.makedirs(os.path.dirname(p), exist_ok=True)
    open(p, 'w', encoding='utf-8').write(t)
def copy_tree(src, dst):
    for base, _d, files in os.walk(src):
        rel = os.path.relpath(base, src)
        for f in files:
            os.makedirs(os.path.join(dst, rel), exist_ok=True)
            shutil.copy2(os.path.join(base, f), os.path.join(dst, rel, f))

def patch_gradle():
    path = os.path.join(APP, 'build.gradle.kts')
    if not os.path.exists(path): die('android/app/build.gradle.kts not found')
    g = read(path)
    if 'namespace = "com.gravity.gamemaker"' not in g: die('unexpected namespace')
    g = g.replace('minSdk = flutter.minSdkVersion', 'minSdk = maxOf(flutter.minSdkVersion, 26)')
    g = 'import java.util.Properties\n\n' + g
    g = g.replace('android {', '''val keystoreProperties = Properties()
val keystoreFile = rootProject.file("key.properties")
if (keystoreFile.exists()) {
    keystoreFile.inputStream().use { stream -> keystoreProperties.load(stream) }
}

android {''', 1)
    g = g.replace('    buildTypes {', '''    signingConfigs {
        create("release") {
            if (keystoreFile.exists()) {
                storeFile = file(keystoreProperties.getProperty("storeFile"))
                storePassword = keystoreProperties.getProperty("storePassword")
                keyAlias = keystoreProperties.getProperty("keyAlias")
                keyPassword = keystoreProperties.getProperty("keyPassword")
            }
        }
    }

    buildTypes {''', 1)
    m = re.search(r'release \{.*?\n        \}', g, flags=re.S)
    if not m: die('release build type not found')
    g = g[:m.start()] + '''release {
            signingConfig = if (keystoreFile.exists()) signingConfigs.getByName("release") else signingConfigs.getByName("debug")
            isMinifyEnabled = false
            isShrinkResources = false
        }''' + g[m.end():]
    g += '''
dependencies {
    implementation("com.android.tools.build:apksig:8.7.3")
}
'''
    write(path, g)
    print('patched app/build.gradle.kts')

def patch_sources():
    shutil.copy2(os.path.join(OVERLAY, 'AndroidManifest.xml'), os.path.join(MAIN, 'AndroidManifest.xml'))
    kt = os.path.join(MAIN, 'kotlin')
    if os.path.isdir(kt): shutil.rmtree(kt)
    copy_tree(os.path.join(OVERLAY, 'java'), os.path.join(MAIN, 'java'))
    res = os.path.join(MAIN, 'res')
    for d in os.listdir(res):
        if d.startswith('mipmap') or d.startswith('values-night'): shutil.rmtree(os.path.join(res, d))
    # Flutter's drawable-v21 launch screen would win over ours on every supported Android version
    v21 = os.path.join(res, 'drawable-v21', 'launch_background.xml')
    if os.path.isfile(v21): os.remove(v21)
    copy_tree(os.path.join(OVERLAY, 'res'), res)
    assets = os.path.join(OVERLAY, 'assets')
    if not os.path.isfile(os.path.join(assets, 'player_template.apk')): die('android_overlay/assets/player_template.apk missing (run ci/stage_assets.sh first)')
    copy_tree(assets, os.path.join(MAIN, 'assets'))
    print('copied manifest, Java sources, resources and native assets')

def patch_properties():
    path = os.path.join(ANDROID, 'gradle.properties')
    p = read(path)
    p = re.sub(r'org\.gradle\.jvmargs=.*', 'org.gradle.jvmargs=-Xmx4G -XX:MaxMetaspaceSize=1G', p)
    if 'org.gradle.caching' not in p: p += '\norg.gradle.caching=true\n'
    write(path, p)

if __name__ == '__main__':
    patch_gradle(); patch_sources(); patch_properties()
    print('Android project ready')
