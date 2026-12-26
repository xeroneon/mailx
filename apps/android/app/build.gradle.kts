import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

// Release lane injects -PversionCode / -PversionName without editing this file.
val injectedVersionCode = (project.findProperty("versionCode") as String?)?.toIntOrNull()
val injectedVersionName = project.findProperty("versionName") as String?

// Release signing comes from Gradle -P properties or MAILX_* environment
// variables supplied at build time (never committed, never logged).
fun signingValue(property: String, env: String): String? =
    (project.findProperty(property) as String?)?.takeIf { it.isNotBlank() }
        ?: System.getenv(env)?.takeIf { it.isNotBlank() }

val releaseStoreFile = signingValue("signingStoreFile", "MAILX_KEYSTORE_PATH")
val releaseStorePassword = signingValue("signingStorePassword", "MAILX_KEYSTORE_PASSWORD")
val releaseKeyAlias = signingValue("signingKeyAlias", "MAILX_KEY_ALIAS")
val releaseKeyPassword = signingValue("signingKeyPassword", "MAILX_KEY_PASSWORD")
val hasReleaseSigning = listOf(releaseStoreFile, releaseStorePassword, releaseKeyAlias, releaseKeyPassword)
    .all { !it.isNullOrBlank() }

android {
    namespace = "dev.xeroneon.mailx"
    compileSdk = 36

    defaultConfig {
        applicationId = "dev.xeroneon.mailx"
        minSdk = 26
        targetSdk = 36
        versionCode = injectedVersionCode ?: 1
        versionName = injectedVersionName ?: "1.0.0-dev"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = file(releaseStoreFile!!)
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = false
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("release")
            }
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

    packaging {
        resources.excludes += setOf("META-INF/AL2.0", "META-INF/LGPL2.1")
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

dependencies {
    implementation(libs.compose.ui)
    implementation(libs.compose.foundation)
    implementation(libs.compose.material3)
    implementation(libs.compose.material.icons.core)
    implementation(libs.compose.ui.util)
    implementation(libs.activity.compose)
    implementation(libs.lifecycle.runtime.compose)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.okhttp)
    implementation(libs.security.crypto)
    // UnifiedPush connector pulls JVM `tink`; Security-Crypto uses `tink-android`.
    // Excluding the JVM jar and pinning tink-android 1.17.0 keeps one class set.
    implementation(libs.unifiedpush.connector) {
        exclude(group = "com.google.crypto.tink", module = "tink")
    }
    implementation(libs.tink.android)

    testImplementation(libs.junit)
}
