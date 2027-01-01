plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// The relay that connects this app to Claude. The tests use their own.
val relay = providers.environmentVariable("PALAX_RELAY").orNull ?: "https://sfiwtrkmyzewdthdztbv.supabase.co/functions/v1/palax"

android {
    namespace = "com.arghadeep.autopalax"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.arghadeep.autopalax"
        // Wireless debugging, which starts the hidden screen, came with Android 11.
        minSdk = 30
        targetSdk = 35
        versionCode = (providers.environmentVariable("PALAX_VERSION_CODE").orNull ?: "1").toInt()
        versionName = providers.environmentVariable("PALAX_VERSION_NAME").orNull ?: "1.0.0"
        buildConfigField("String", "RELAY", "\"$relay\"")
    }
    signingConfigs {
        create("release") {
            storeFile = rootProject.file("../ci/auto-palax.keystore")
            storePassword = "autopalax"
            keyAlias = "autopalax"
            keyPassword = "autopalax"
        }
    }
    buildTypes {
        // The emulator tests use the shrunken code as well, because that is what people install.
        debug {
            isMinifyEnabled = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "rules.pro")
            signingConfig = signingConfigs.getByName("release")
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "rules.pro")
            signingConfig = signingConfigs.getByName("release")
        }
    }
    buildFeatures {
        compose = true
        buildConfig = true
        aidl = true
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    androidResources { localeFilters += "en" }
    lint { checkReleaseBuilds = false }
    testOptions.unitTests.isReturnDefaultValues = true
    testOptions.unitTests.all {
        it.testLogging { events("passed", "failed"); showStandardStreams = true; exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL }
    }
}

// The library for Android has no code for the computer that runs the unit tests.
configurations.matching { it.name.endsWith("UnitTestRuntimeClasspath") }.all { exclude(group = "org.conscrypt", module = "conscrypt-android") }

dependencies {
    implementation(platform("androidx.compose:compose-bom:2025.10.01"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.activity:activity-compose:1.11.0")
    implementation("androidx.core:core-ktx:1.17.0")
    implementation("org.conscrypt:conscrypt-android:2.5.2")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.conscrypt:conscrypt-openjdk-uber:2.5.2")
}
