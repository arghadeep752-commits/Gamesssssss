package com.gravity.gamemaker;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/** Rewrites strings (package name, app label, version name) and versionCode inside a compiled (binary) AndroidManifest.xml. Pure Java. */
public final class AxmlPatcher {
    private AxmlPatcher() {}

    public static byte[] patch(byte[] axml, Map<String, String> replacements, int versionCode) { return patch(axml, replacements, versionCode, null); }

    /** screenOrientation: android:screenOrientation value for every activity (null = keep). */
    public static byte[] patch(byte[] axml, Map<String, String> replacements, int versionCode, Integer screenOrientation) {
        ByteBuffer in = ByteBuffer.wrap(axml).order(ByteOrder.LITTLE_ENDIAN);
        if ((in.getShort(0) & 0xffff) != 0x0003) throw new IllegalArgumentException("Not a binary XML file");
        int poolStart = in.getShort(2) & 0xffff;
        if ((in.getShort(poolStart) & 0xffff) != 0x0001) throw new IllegalArgumentException("String pool not found");
        int poolHeader = in.getShort(poolStart + 2) & 0xffff;
        int poolSize = in.getInt(poolStart + 4);
        int count = in.getInt(poolStart + 8);
        int styleCount = in.getInt(poolStart + 12);
        int flags = in.getInt(poolStart + 16);
        int stringsStart = in.getInt(poolStart + 20);
        if (styleCount != 0) throw new IllegalArgumentException("Styled strings are not supported");
        boolean utf8 = (flags & 0x100) != 0;
        List<String> strings = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            int off = poolStart + stringsStart + in.getInt(poolStart + poolHeader + i * 4);
            strings.add(utf8 ? readUtf8(axml, off) : readUtf16(in, off));
        }
        List<String> out = new ArrayList<>();
        for (String s : strings) { String r = s; for (Map.Entry<String, String> e : replacements.entrySet()) r = r.replace(e.getKey(), e.getValue()); out.add(r); }
        // re-encode the pool
        ByteArrayOutputStream data = new ByteArrayOutputStream();
        int[] offsets = new int[count];
        for (int i = 0; i < count; i++) { offsets[i] = data.size(); byte[] enc = utf8 ? encUtf8(out.get(i)) : encUtf16(out.get(i)); data.write(enc, 0, enc.length); }
        while (data.size() % 4 != 0) data.write(0);
        int newStringsStart = poolHeader + count * 4;
        int newPoolSize = newStringsStart + data.size();
        ByteBuffer pool = ByteBuffer.allocate(newPoolSize).order(ByteOrder.LITTLE_ENDIAN);
        pool.put(axml, poolStart, poolHeader);
        pool.putInt(4, newPoolSize);
        pool.putInt(16, flags & ~0x1); // not sorted any more
        pool.putInt(20, newStringsStart);
        pool.putInt(24, 0);
        pool.position(poolHeader);
        for (int o : offsets) pool.putInt(o);
        pool.put(data.toByteArray());
        int restStart = poolStart + poolSize;
        int total = poolStart + newPoolSize + (axml.length - restStart);
        ByteBuffer res = ByteBuffer.allocate(total).order(ByteOrder.LITTLE_ENDIAN);
        res.put(axml, 0, poolStart);
        res.put(pool.array());
        res.put(axml, restStart, axml.length - restStart);
        res.putInt(4, total);
        byte[] result = res.array();
        if (versionCode > 0) setIntAttr(result, poolStart + newPoolSize, out, "manifest", "versionCode", versionCode);
        if (screenOrientation != null) setIntAttr(result, poolStart + newPoolSize, out, "activity", "screenOrientation", screenOrientation);
        return result;
    }

    /** Sets an integer attribute on every element named [element] (the attribute must already exist). */
    private static void setIntAttr(byte[] b, int start, List<String> strings, String element, String attr, int value) {
        ByteBuffer buf = ByteBuffer.wrap(b).order(ByteOrder.LITTLE_ENDIAN);
        int p = start;
        while (p + 8 <= b.length) {
            int type = buf.getShort(p) & 0xffff, header = buf.getShort(p + 2) & 0xffff, size = buf.getInt(p + 4);
            if (size <= 0) break;
            if (type == 0x0102) { // start element
                int name = buf.getInt(p + 20);
                if (name >= 0 && name < strings.size() && strings.get(name).equals(element)) {
                    int attrStart = buf.getShort(p + 24) & 0xffff, attrSize = buf.getShort(p + 26) & 0xffff, attrCount = buf.getShort(p + 28) & 0xffff;
                    for (int i = 0; i < attrCount; i++) {
                        int a = p + header + attrStart + i * attrSize;
                        int an = buf.getInt(a + 4);
                        if (an >= 0 && an < strings.size() && strings.get(an).equals(attr)) { buf.putInt(a + 8, -1); buf.put(a + 15, (byte) 0x10); buf.putInt(a + 16, value); }
                    }
                }
            }
            p += size;
        }
    }

    private static String readUtf8(byte[] b, int off) {
        int[] o = {off};
        readLen8(b, o); // utf-16 length
        int n = readLen8(b, o);
        return new String(b, o[0], n, StandardCharsets.UTF_8);
    }
    private static int readLen8(byte[] b, int[] o) { int v = b[o[0]++] & 0xff; if ((v & 0x80) != 0) v = ((v & 0x7f) << 8) | (b[o[0]++] & 0xff); return v; }
    private static String readUtf16(ByteBuffer in, int off) {
        int n = in.getShort(off) & 0xffff; int p = off + 2;
        if ((n & 0x8000) != 0) { n = ((n & 0x7fff) << 16) | (in.getShort(off + 2) & 0xffff); p += 2; }
        char[] c = new char[n]; for (int i = 0; i < n; i++) c[i] = (char) in.getShort(p + i * 2);
        return new String(c);
    }
    private static byte[] encUtf8(String s) {
        byte[] u = s.getBytes(StandardCharsets.UTF_8); ByteArrayOutputStream o = new ByteArrayOutputStream();
        writeLen8(o, s.length()); writeLen8(o, u.length); o.write(u, 0, u.length); o.write(0); return o.toByteArray();
    }
    private static void writeLen8(ByteArrayOutputStream o, int n) { if (n > 0x7f) { o.write(((n >> 8) & 0x7f) | 0x80); o.write(n & 0xff); } else o.write(n); }
    private static byte[] encUtf16(String s) {
        int n = s.length(); ByteBuffer b = ByteBuffer.allocate((n > 0x7fff ? 4 : 2) + n * 2 + 2).order(ByteOrder.LITTLE_ENDIAN);
        if (n > 0x7fff) { b.putShort((short) (((n >> 16) & 0x7fff) | 0x8000)); b.putShort((short) (n & 0xffff)); } else b.putShort((short) n);
        for (int i = 0; i < n; i++) b.putChar(s.charAt(i)); b.putShort((short) 0); return b.array();
    }
}
