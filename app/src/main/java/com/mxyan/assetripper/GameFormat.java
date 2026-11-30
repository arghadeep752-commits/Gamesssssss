package com.mxyan.assetripper;

import java.io.File;
import java.util.ArrayDeque;

/**
 * Works out whether a loaded Unity game is a Mono build or an IL2CPP build, by looking
 * for the tell-tale files inside the game folder (the APK's unpacked assets/ and lib/).
 *
 * <p>This matters because of what can actually be recovered:
 * <ul>
 *   <li><b>Mono</b> ships the real managed code as {@code Assembly-CSharp.dll}; AssetRipper
 *       can decompile that back into readable C#.</li>
 *   <li><b>IL2CPP</b> compiled the C# to native machine code at build time
 *       ({@code libil2cpp.so} + {@code global-metadata.dat}); the original C# bodies are
 *       gone, so the exported scripts are empty outlines. No tool recovers them.</li>
 * </ul>
 * Knowing this up front lets the app tell the user the truth before they export, instead
 * of handing them a project full of empty script files and no explanation.
 */
final class GameFormat {

    enum Kind { MONO, IL2CPP, UNKNOWN }

    static final class Result {
        final Kind kind;
        /** libil2cpp.so, if this is an IL2CPP build and it was found (else null). */
        final File il2cppLib;
        /** global-metadata.dat, if found (else null). */
        final File globalMetadata;

        Result(Kind kind, File il2cppLib, File globalMetadata) {
            this.kind = kind;
            this.il2cppLib = il2cppLib;
            this.globalMetadata = globalMetadata;
        }

        boolean hasOriginalBinaries() {
            return il2cppLib != null || globalMetadata != null;
        }
    }

    private static final Result UNKNOWN = new Result(Kind.UNKNOWN, null, null);

    private GameFormat() {
    }

    /**
     * Scans {@code root} (a game folder; typically the unpacked APK) for format signatures.
     * Bounded so it stays quick even on a large folder. Never throws.
     */
    static Result detect(File root) {
        if (root == null || !root.isDirectory()) {
            return UNKNOWN;
        }
        File il2cppLib = null;      // IL2CPP: native code
        File globalMetadata = null; // IL2CPP: type/method metadata

        ArrayDeque<File> stack = new ArrayDeque<>();
        stack.push(root);
        int visited = 0;
        final int maxFiles = 40000;

        while (!stack.isEmpty() && visited < maxFiles) {
            File[] kids = stack.pop().listFiles();
            if (kids == null) {
                continue;
            }
            for (File k : kids) {
                if (++visited >= maxFiles) {
                    break;
                }
                if (k.isDirectory()) {
                    if (!Util.isSymlink(k)) {
                        stack.push(k);
                    }
                    continue;
                }
                String name = k.getName();
                if (name.equalsIgnoreCase("Assembly-CSharp.dll")) {
                    // Definitive Mono (and the readable-source case) — stop here.
                    return new Result(Kind.MONO, null, null);
                } else if (name.equalsIgnoreCase("global-metadata.dat") && globalMetadata == null) {
                    globalMetadata = k;
                } else if (name.equalsIgnoreCase("libil2cpp.so") && il2cppLib == null) {
                    il2cppLib = k;
                }
                if (il2cppLib != null && globalMetadata != null) {
                    // Both IL2CPP markers found; an IL2CPP build won't also ship managed Assembly-CSharp.dll.
                    return new Result(Kind.IL2CPP, il2cppLib, globalMetadata);
                }
            }
        }

        // No managed Assembly-CSharp.dll was found. If either IL2CPP marker turned up, it's IL2CPP.
        if (il2cppLib != null || globalMetadata != null) {
            return new Result(Kind.IL2CPP, il2cppLib, globalMetadata);
        }
        return UNKNOWN;
    }

    /** Short human label for the README and UI. */
    static String label(Kind kind) {
        switch (kind) {
            case MONO:
                return "Mono";
            case IL2CPP:
                return "IL2CPP";
            default:
                return "unknown";
        }
    }
}
