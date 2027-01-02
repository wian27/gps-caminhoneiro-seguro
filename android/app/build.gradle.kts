import java.net.URI

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// No production connection until the matching Android Firebase config is supplied.
if (file("google-services.json").exists()) apply(plugin = "com.google.gms.google-services")

// Only developer debug builds can use a locally registered App Check debug provider.
// The signed pilot APK uses Play Integrity even though the CI assembles the debug variant.
val localAiCheck = providers.gradleProperty("localAiDebug").orNull == "true" &&
    System.getenv("NATIVE_PREVIEW_KEYSTORE_PATH").isNullOrBlank()

android {
    namespace = "com.gpscaminhoneiroseguro"
    compileSdk = 36

    // An operator endpoint is required outside the development build.
    val truckEndpoint = providers.gradleProperty("truckRouteUrl")
        .orElse(providers.environmentVariable("TRUCK_ROUTE_URL")).orNull
    if (truckEndpoint != null) {
        val uri = URI(truckEndpoint)
        require(uri.scheme == "https" && uri.host != null && uri.userInfo == null &&
            uri.query == null && uri.fragment == null && uri.path.endsWith("/route"))
    }
    buildTypes {
        getByName("debug").resValue("string", "truck_route_url",
            truckEndpoint ?: "https://valhalla1.openstreetmap.de/route")
        getByName("release").resValue("string", "truck_route_url", truckEndpoint?.takeUnless { URI(it).host.lowercase().trimEnd('.').endsWith("openstreetmap.de") } ?: "")
    }

    defaultConfig {
        // Use a separate Android key restricted to this package, certificate and Places UI Kit.
        val placesKey=providers.environmentVariable("NATIVE_PLACES_UI_KEY").orNull.orEmpty().trim()
        require(placesKey.isEmpty() || placesKey.matches(Regex("[A-Za-z0-9_-]{30,90}"))) {
            "Invalid Android Places UI Kit key format"
        }
        resValue("string","places_ui_key",placesKey)
        applicationId = "com.gpscaminhoneiroseguro.nativepreview"
        minSdk = 26
        targetSdk = 36
        versionCode = 48
        versionName = "1.13.7-native-preview"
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

    sourceSets.getByName("debug").java.srcDir(if(localAiCheck)"src/aiLocal/java" else "src/aiIntegrity/java")
    sourceSets.getByName("release").java.srcDir("src/aiIntegrity/java")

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
    implementation("androidx.car.app:app:1.7.0")
    implementation("androidx.car.app:app-projected:1.7.0")
    implementation("com.google.android.libraries.places:places:5.3.0")
    implementation("androidx.fragment:fragment:1.8.9")
    implementation("androidx.core:core-ktx:1.16.0")
    implementation(platform("com.google.firebase:firebase-bom:35.3.0"))
    implementation("com.google.firebase:firebase-auth")
    implementation("com.google.firebase:firebase-ai")
    implementation("com.google.firebase:firebase-appcheck-playintegrity")
    if(localAiCheck)debugImplementation("com.google.firebase:firebase-appcheck-debug")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    implementation("androidx.credentials:credentials:1.3.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.3.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.1.1")
    implementation("com.google.firebase:firebase-firestore")
    implementation("org.maplibre.gl:android-sdk:11.11.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20250517")
}

val nativeCatalogAssets = layout.buildDirectory.dir("generated/nativeCatalogAssets")
val copyNativeCatalog by tasks.registering(Sync::class) {
    from(rootProject.file("../dados")) {
        include("municipios.json", "radares-prf.json", "radares-der-sp.json", "pedagios-antt.json", "pedagios-sp.json",
            "areas-de-escape-antt.json", "estradas-terra-*.json", "bases-policiais-*.json", "bases-pmrv-*.json",
            "bases-apoio-sul-antt.json", "oficinas-caminhoes-sul.json", "postos-pesagem-sul-antt.json",
            "locais-descanso-*.json", "locais-apoio-ms.json", "postos-anp-*.json", "restricoes-caminhoes-sp.json")
    }
    into(nativeCatalogAssets)
}
android.sourceSets.getByName("main").assets.srcDir(nativeCatalogAssets)
tasks.named("preBuild").configure { dependsOn(copyNativeCatalog) }


