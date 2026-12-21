import com.gravity.gamemaker.ApkBuilder;
import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.stream.*;

/** Runs the same export code the phone runs: java ExportCheck <template.apk> <gameDir> <key.pk8> <cert.der> <out.apk> [label] [orientation] */
public class ExportCheck {
    public static void main(String[] a) throws Exception {
        File game = new File(a[1]);
        ApkBuilder.Options o = new ApkBuilder.Options();
        o.packageName = "com.gravity.testgame"; o.label = a.length > 5 ? a[5] : "Test Game"; o.versionName = "1.2.3"; o.versionCode = 7; o.orientation = a.length > 6 ? a[6] : "Portrait";
        o.projectDir = game; o.projectJson = Files.readAllBytes(new File(game, "project.json").toPath());
        try (Stream<Path> s = Files.walk(new File(game, "Assets").toPath())) { o.files = s.filter(Files::isRegularFile).map(p -> game.toPath().relativize(p).toString().replace('\\', '/')).collect(Collectors.toList()); }
        o.icon = (w, h) -> null;
        Object[] kc;
        try (InputStream k = new FileInputStream(a[2]); InputStream c = new FileInputStream(a[3])) { kc = ApkBuilder.loadKey(k, c); }
        File out = new File(a[4]), tmp = new File(a[4] + ".unsigned");
        try (InputStream t = new FileInputStream(a[0])) {
            ApkBuilder.build(t, o, (java.security.PrivateKey) kc[0], (java.security.cert.X509Certificate) kc[1], tmp, out, (m, p) -> System.out.println(p + "% " + m));
        }
        System.out.println("exported " + out + " " + out.length() + " bytes, " + o.files.size() + " game files");
    }
}
