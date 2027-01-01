# Started by name from the shell.
-keep class com.arghadeep.autopalax.server.Main { public static void main(java.lang.String[]); }
# So that a problem in the helper can be read.
-keepattributes SourceFile,LineNumberTable
-dontwarn org.conscrypt.**
-dontwarn com.android.org.conscrypt.**
-dontwarn org.apache.harmony.xnet.provider.jsse.**
