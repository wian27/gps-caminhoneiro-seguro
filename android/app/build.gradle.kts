plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// No production connection until the matching Android Firebase config is supplied.
if (file("google-services.json").exists()) apply(plugin = "com.google.gms.google-services")

android {
    namespace = "com.gpscaminhoneiroseguro"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.gpscaminhoneiroseguro.nativepreview"
        minSdk = 26
        targetSdk = 36
        versionCode = 13
        versionName = "1.4.8-native-preview"
    }

    // For repeatable test APK updates, supply a dedicated test keystore through CI secrets.
    val pilotStore = System.getenv("NATIVE_PREVIEW_KEYSTORE_PATH")
    val pilotPassword = System.getenv("NATIVE_PREVIEW_KEYSTORE_PASSWORD")
    val pilotAlias = System.getenv("NATIVE_PREVIEW_KEY_ALIAS")
    val pilotKeyPassword = System.getenv("NATIVE_PREVIEW_KEY_PASSWORD")
    val pilotSigning = listOf(pilotStore,pilotPassword,pilotAlias,pilotKeyPassword)
    require(pilotSigning.all { it.isNullOrBlank() } || pilotSigning.none { it.isNullOrBlank() }) {
        "Incomplete native preview signing configuration"
    }
    if (!pilotStore.isNullOrBlank()) {
        signingConfigs.create("pilot") {
            storeFile = file(pilotStore)
            storePassword = pilotPassword
            keyAlias = pilotAlias
            keyPassword = pilotKeyPassword
        }
        buildTypes.getByName("debug").signingConfig = signingConfigs.getByName("pilot")
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlin {
        compilerOptions {
            jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.16.0")
    implementation(platform("com.google.firebase:firebase-bom:34.12.0"))
    implementation("com.google.firebase:firebase-auth")
    implementation("androidx.credentials:credentials:1.3.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.3.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.1.1")
    implementation("com.google.firebase:firebase-firestore")
    implementation("org.maplibre.gl:android-sdk:11.11.0")
    testImplementation("junit:junit:4.13.2")
}

val nativeCatalogAssets = layout.buildDirectory.dir("generated/nativeCatalogAssets")
val copyNativeCatalog by tasks.registering(Sync::class) {
    from(rootProject.file("../dados/radares-prf.json"))
    from(rootProject.file("../dados/pedagios-antt.json"))
    from(rootProject.file("../dados/areas-de-escape-antt.json"))
    from(rootProject.file("../dados/municipios.json"))
    from(rootProject.file("../dados/estradas-terra-mt-intermat.json"))
    from(rootProject.file("../dados/estradas-terra-pr-iat.json"))
    from(rootProject.file("../dados/estradas-terra-rs-daer.json"))
    from(rootProject.file("../dados/estradas-terra-sc-sie.json"))
    from(rootProject.file("../dados/bases-policiais-sul.json"))
    from(rootProject.file("../dados/postos-pesagem-sul-antt.json"))
    from(rootProject.file("../dados/locais-descanso-sul.json"))
    into(nativeCatalogAssets)
}
android.sourceSets.getByName("main").assets.srcDir(nativeCatalogAssets)
tasks.named("preBuild").configure { dependsOn(copyNativeCatalog) }
