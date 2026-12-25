// Tests the plain-Kotlin core of the engine without needing the Android SDK.
plugins {
  kotlin("jvm") version "2.2.21"
}

repositories { mavenCentral() }

dependencies {
  // The version that React Native brings.
  implementation("com.squareup.okhttp3:okhttp:4.9.2")
  // Part of Android itself.
  implementation("org.json:json:20240303")
  testImplementation(kotlin("test"))
  testImplementation("com.squareup.okhttp3:mockwebserver:4.9.2")
  testImplementation("com.squareup.okhttp3:okhttp-tls:4.9.2")
}

sourceSets.main {
  kotlin.srcDir("../android/src/main/java/io/github/tiank003/datarecycle/burnengine/core")
}

tasks.test {
  useJUnitPlatform()
  testLogging { events("passed", "failed", "skipped") }
}
