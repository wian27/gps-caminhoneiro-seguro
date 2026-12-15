plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.gpscaminhoneiroseguro"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.gpscaminhoneiroseguro.nativepreview"
        minSdk = 26
        targetSdk = 36
        versionCode = 7
        versionName = "1.4.2-native-preview"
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
    implementation("org.maplibre.gl:android-sdk:11.11.0")
    testImplementation("junit:junit:4.13.2")
}

val nativeCatalogAssets = layout.buildDirectory.dir("generated/nativeCatalogAssets")
val copyNativeCatalog by tasks.registering(Sync::class) {
    from(rootProject.file("../dados/radares-prf.json"))
    from(rootProject.file("../dados/pedagios-antt.json"))
    from(rootProject.file("../dados/areas-de-escape-antt.json"))
    from(rootProject.file("../dados/municipios.json"))
    into(nativeCatalogAssets)
}
android.sourceSets.getByName("main").assets.srcDir(nativeCatalogAssets)
tasks.named("preBuild").configure { dependsOn(copyNativeCatalog) }
