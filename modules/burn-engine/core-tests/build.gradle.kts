// Tests the plain-Kotlin core of the engine without needing the Android SDK.
plugins {
  kotlin("jvm") version "2.2.21"
}

repositories { mavenCentral() }

dependencies { testImplementation(kotlin("test")) }

sourceSets.main {
  kotlin.srcDir("../android/src/main/java/io/github/tiank003/datarecycle/burnengine/core")
}

tasks.test {
  useJUnitPlatform()
  testLogging { events("passed", "failed", "skipped") }
}
