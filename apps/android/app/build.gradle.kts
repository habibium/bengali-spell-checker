import org.gradle.process.ExecOperations
import javax.inject.Inject

plugins {
    alias(libs.plugins.android.application)
}

val repo: Directory = rootProject.layout.projectDirectory.dir("../..")

// The app has no version of its own, so a release cannot forget to bump it.
val appVersion: String = providers.fileContents(repo.file("Cargo.toml")).asText.get().let { toml ->
    Regex("""\[workspace\.package]\s+version = "([^"]+)"""").find(toml)?.groupValues?.get(1)
        ?: error("no [workspace.package] version in Cargo.toml")
}
val appVersionCode: Int = appVersion.substringBefore('-').substringBefore('+').split('.').map(String::toInt)
    .let { (major, minor, patch) -> major * 1_000_000 + minor * 1_000 + patch }

android {
    namespace = "com.habibium.bnspell"
    compileSdk {
        version = release(37)
    }
    ndkVersion = "30.0.16248370"

    defaultConfig {
        applicationId = "com.habibium.bnspell"
        minSdk = 24
        targetSdk = 37
        versionCode = appVersionCode
        versionName = appVersion
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
        }
    }

    // The app switches language itself, so a store must deliver both.
    bundle {
        language {
            enableSplit = false
        }
    }

    androidResources {
        localeFilters += listOf("bn", "en")
    }

    buildFeatures {
        viewBinding = true
    }

    lint {
        warningsAsErrors = true
        // New releases, of dependencies or of lint itself, must not break an unrelated build.
        disable += listOf(
            "GradleDependency",
            "AndroidGradlePluginVersion",
            "NewerVersionAvailable",
            "ObsoleteLintCustomCheck",
        )
    }

    packaging {
        // Compressed, because people download the APK itself: a third of the size.
        jniLibs.useLegacyPackaging = true
        resources.excludes += "/META-INF/*.version"
    }
}

dependencies {
    implementation(libs.activity)
    implementation(libs.appcompat)
    implementation(libs.material)
    testImplementation(libs.junit)
    androidTestImplementation(libs.androidx.test.ext)
    androidTestImplementation(libs.androidx.test.runner)
}

val crateSources: FileCollection = files(
    repo.file("Cargo.toml"),
    repo.file("Cargo.lock"),
    fileTree(repo.dir("crates/bengali-spell-checker")) { include("Cargo.toml", "src/**", "dictionary/**") },
    fileTree(repo.dir("crates/bengali-spell-checker-android")) { include("Cargo.toml", "src/**") },
)

abstract class BuildAndroidLibs @Inject constructor(private val exec: ExecOperations) : DefaultTask() {
    @get:InputFiles
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val sources: ConfigurableFileCollection

    @get:InputFile
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val script: RegularFileProperty

    @get:Internal
    abstract val ndk: DirectoryProperty

    @get:Input
    abstract val ndkVersion: Property<String>

    @get:OutputDirectory
    abstract val libs: DirectoryProperty

    @TaskAction
    fun build() {
        exec.exec { commandLine(script.get(), ndk.get(), libs.get()) }
    }
}

abstract class BuildHostLib @Inject constructor(private val exec: ExecOperations) : DefaultTask() {
    @get:InputFiles
    @get:PathSensitive(PathSensitivity.RELATIVE)
    abstract val sources: ConfigurableFileCollection

    @get:Internal
    abstract val repo: DirectoryProperty

    @get:Internal
    abstract val cargoTarget: DirectoryProperty

    @get:OutputDirectory
    abstract val libs: DirectoryProperty

    @TaskAction
    fun build() {
        exec.exec {
            workingDir(repo)
            commandLine("cargo", "build", "--locked", "--release", "-p", "bengali-spell-checker-android")
        }
        val name = System.mapLibraryName("bengali_spell_checker_android")
        cargoTarget.file("release/$name").get().asFile.copyTo(libs.file(name).get().asFile, overwrite = true)
    }
}

abstract class CopyLicenses @Inject constructor(private val fs: FileSystemOperations) : DefaultTask() {
    @get:InputFiles
    @get:PathSensitive(PathSensitivity.NAME_ONLY)
    abstract val licenses: ConfigurableFileCollection

    @get:OutputDirectory
    abstract val assets: DirectoryProperty

    @TaskAction
    fun copy() {
        fs.sync {
            from(licenses) { into("licenses") }
            into(assets)
        }
    }
}

val buildAndroidLibs = tasks.register<BuildAndroidLibs>("buildAndroidLibs") {
    sources.from(crateSources)
    script = repo.file("scripts/build-android-libs.sh")
    ndk = androidComponents.sdkComponents.ndkDirectory
    ndkVersion = android.ndkVersion
}

val buildHostLib = tasks.register<BuildHostLib>("buildHostLib") {
    sources.from(crateSources)
    repo = rootProject.layout.projectDirectory.dir("../..")
    cargoTarget = repo.dir(providers.environmentVariable("CARGO_TARGET_DIR").orElse("target"))
    libs = layout.buildDirectory.dir("host-lib")
}

val copyLicenses = tasks.register<CopyLicenses>("copyLicenses") {
    licenses.from(
        repo.file("LICENSE"),
        repo.file("crates/bengali-spell-checker/dictionary/Copyright"),
        repo.file("crates/bengali-spell-checker/dictionary/COPYING"),
    )
}

androidComponents {
    onVariants { variant ->
        variant.sources.jniLibs?.addGeneratedSourceDirectory(buildAndroidLibs, BuildAndroidLibs::libs)
        variant.sources.assets?.addGeneratedSourceDirectory(copyLicenses, CopyLicenses::assets)
    }
}

// The exported names depend only on the Kotlin class, so the desktop build runs the same JNI code.
tasks.withType<Test>().configureEach {
    val libDir = buildHostLib.flatMap { it.libs }
    inputs.dir(libDir).withPropertyName("hostLib").withPathSensitivity(PathSensitivity.RELATIVE)
    doFirst { systemProperty("java.library.path", libDir.get().asFile.path) }
}
