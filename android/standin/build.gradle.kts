// A small app that takes the place of Alight Motion in the emulator tests. It is never released.
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "standin"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.alightcreative.motion"
        minSdk = 30
        targetSdk = 34
        versionCode = 1
        versionName = "stand-in"
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}
