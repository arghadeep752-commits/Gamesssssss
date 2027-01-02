plugins {
	id("com.android.application")
	id("org.jetbrains.kotlin.android")
}

android {
	namespace = "com.arghadeep.jodi"
	compileSdk = 35
	defaultConfig {
		applicationId = "com.arghadeep.jodi"
		minSdk = 29
		targetSdk = 34
		versionCode = (System.getenv("JODI_VERSION_CODE") ?: "1").toInt()
		versionName = System.getenv("JODI_VERSION_NAME") ?: "dev"
	}
	buildFeatures { buildConfig = true }
	signingConfigs {
		create("jodi") {
			storeFile = rootProject.file("ci/jodi.keystore")
			storePassword = "jodi-app"
			keyAlias = "jodi"
			keyPassword = "jodi-app"
		}
	}
	buildTypes {
		debug {
			signingConfig = signingConfigs["jodi"]
			buildConfigField("String", "CHATGPT", "\"http://10.0.2.2:8099/\"")
			buildConfigField("String", "OPENAI", "\"http://10.0.2.2:8099\"")
		}
		release {
			signingConfig = signingConfigs["jodi"]
			isMinifyEnabled = true
			isShrinkResources = true
			proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
			buildConfigField("String", "CHATGPT", "\"https://chatgpt.com/\"")
			buildConfigField("String", "OPENAI", "\"https://api.openai.com\"")
		}
	}
	compileOptions {
		sourceCompatibility = JavaVersion.VERSION_17
		targetCompatibility = JavaVersion.VERSION_17
	}
	kotlinOptions { jvmTarget = "17" }
	lint { checkReleaseBuilds = false }
}

dependencies {
	implementation("androidx.core:core-ktx:1.15.0")
	implementation("androidx.webkit:webkit:1.12.1")
}
