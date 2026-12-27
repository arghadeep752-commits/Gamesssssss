plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// The relay that connects this app to Claude. CI uses its own one for tests.
val relay = providers.environmentVariable("TAAR_RELAY").orNull ?: "https://sfiwtrkmyzewdthdztbv.supabase.co/functions/v1/taar"
val signing = providers.environmentVariable("TAAR_KEYSTORE").orNull

android {
    namespace = "com.arghadeep.taar"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.arghadeep.taar"
        minSdk = 26
        targetSdk = 36
        versionCode = (providers.environmentVariable("TAAR_VERSION_CODE").orNull ?: "1").toInt()
        versionName = "1.0.0"
        buildConfigField("String", "RELAY", "\"$relay\"")
    }
    signingConfigs {
        if (signing != null) create("release") {
            storeFile = file(signing)
            storePassword = System.getenv("TAAR_KEYSTORE_PASSWORD")
            keyAlias = "taar"
            keyPassword = System.getenv("TAAR_KEYSTORE_PASSWORD")
        }
    }
    buildTypes {
        debug {
            // CI tests the shrunken code, because that is what people install.
            isMinifyEnabled = providers.environmentVariable("TAAR_SHRINK_TEST").orNull == "1"
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
            signingConfig = signingConfigs.findByName("release")
        }
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    androidResources { localeFilters += "en" }
    testOptions.unitTests.all { it.testLogging { events("passed", "failed"); showStandardStreams = true; exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL } }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2025.10.01"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.activity:activity-compose:1.11.0")
    implementation("androidx.core:core-ktx:1.17.0")
    implementation("org.tukaani:xz:1.10")
    testImplementation("junit:junit:4.13.2")
}
