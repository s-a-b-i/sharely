# Release builds are shrunk. Google's code scanner finds its parts by name at run time: without these rules the app
# crashes as soon as the scanner opens (the same as in the Kotlin app, 2.3.1).
-keep class com.google.mlkit.** { *; }
-keep class com.google.android.gms.internal.mlkit_code_scanner.** { *; }
-keep class com.google.android.gms.internal.mlkit_vision_** { *; }
-keep class * implements com.google.firebase.components.ComponentRegistrar { *; }

# WebRTC is called from native code.
-keep class org.webrtc.** { *; }
-keep class org.jni_zero.** { *; }
-dontwarn org.webrtc.**
-dontwarn org.jni_zero.**
