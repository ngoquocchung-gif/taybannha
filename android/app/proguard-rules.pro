
# Giữ thông tin cần thiết cho reflection và để Play Console giải mã stack trace.
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# Cầu nối JavaScript <-> Java của WebView.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Mã native của app (MainActivity, DeviceIdentityPlugin) được Capacitor nạp theo tên lớp.
-keep class vn.vozneli.spanish.** { *; }

# Lõi Capacitor: nạp plugin bằng Class.forName từ capacitor.plugins.json.
-keep class com.getcapacitor.** { *; }

# Plugin kiểu Cordova (nếu có) được tạo bằng reflection.
-keep public class * extends org.apache.cordova.* {
    public <methods>;
    public <fields>;
}
