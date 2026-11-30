package com.mxyan.assetripper;

import android.net.LocalSocket;
import android.net.LocalSocketAddress;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.Closeable;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/**
 * A tiny loopback gateway that sits in front of the engine so that <b>only this app</b> can talk
 * to it. The engine (AssetRipper) listens on a Unix socket inside the app's private storage, which
 * other apps on the phone cannot open. The WebView and the app, though, speak ordinary HTTP, so
 * this proxy accepts HTTP on 127.0.0.1 and forwards it to that Unix socket — but only if the
 * request carries this session's secret token (a cookie the WebView is seeded with, or a header
 * the app sets). A request without the token gets 403, so another app that finds the port cannot
 * drive the engine (load or export arbitrary files).
 *
 * <p>The HTTP-sniffing and token check are plain {@link InputStream}/{@link OutputStream} code with
 * no Android types, so they are unit-tested off-device; only {@link #openUpstream()} is Android.
 */
final class EngineProxy {

    /** A connection to the engine; the upstream side of one proxied client. */
    interface Upstream extends Closeable {
        InputStream input() throws IOException;

        OutputStream output() throws IOException;
    }

    interface UpstreamFactory {
        Upstream open() throws IOException;
    }

    private static final int MAX_HEAD = 32 * 1024;
    private static final String COOKIE_NAME = "ad_token";
    private static final String HEADER_NAME = "x-ad-token";

    private final String token;
    private final UpstreamFactory factory;
    private volatile ServerSocket server;
    private volatile boolean running;
    private Thread acceptThread;

    EngineProxy(String token, UpstreamFactory factory) {
        this.token = token;
        this.factory = factory;
    }

    /** Android factory: each client is forwarded to the engine's Unix-domain socket (filesystem). */
    static EngineProxy forUnixSocket(String token, final String socketPath) {
        return new EngineProxy(token, () -> {
            final LocalSocket ls = new LocalSocket();
            try {
                ls.connect(new LocalSocketAddress(socketPath, LocalSocketAddress.Namespace.FILESYSTEM));
            } catch (IOException e) {
                try {
                    ls.close();
                } catch (IOException ignored) {
                }
                throw e;
            }
            return new Upstream() {
                @Override
                public InputStream input() throws IOException {
                    return ls.getInputStream();
                }

                @Override
                public OutputStream output() throws IOException {
                    return ls.getOutputStream();
                }

                @Override
                public void close() throws IOException {
                    ls.close();
                }
            };
        });
    }

    /** Binds 127.0.0.1 on a free port and starts accepting. Returns the port. */
    int start() throws IOException {
        ServerSocket s = new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"));
        s.setReuseAddress(true);
        server = s;
        running = true;
        acceptThread = new Thread(this::acceptLoop, "engine-proxy");
        acceptThread.setDaemon(true);
        acceptThread.start();
        return s.getLocalPort();
    }

    void stop() {
        running = false;
        ServerSocket s = server;
        if (s != null) {
            try {
                s.close();
            } catch (IOException ignored) {
            }
        }
    }

    private void acceptLoop() {
        ServerSocket s = server;
        while (running && s != null && !s.isClosed()) {
            final Socket client;
            try {
                client = s.accept();
            } catch (IOException e) {
                if (running) {
                    continue;
                }
                return;
            }
            Thread t = new Thread(() -> handle(client), "engine-proxy-conn");
            t.setDaemon(true);
            t.start();
        }
    }

    private void handle(Socket client) {
        try {
            client.setTcpNoDelay(true);
            BufferedInputStream in = new BufferedInputStream(client.getInputStream(), 1 << 15);
            OutputStream out = client.getOutputStream();
            byte[] head = readHead(in);
            if (head == null || !authorized(head, token)) {
                out.write(FORBIDDEN);
                out.flush();
                close(client);
                return;
            }
            Upstream up;
            try {
                up = factory.open();
            } catch (IOException e) {
                out.write(BAD_GATEWAY);
                out.flush();
                close(client);
                return;
            }
            OutputStream upOut = up.output();
            InputStream upIn = up.input();
            upOut.write(head);
            upOut.flush();
            // Client -> engine on this thread; engine -> client on another. Either EOF ends both.
            Thread down = new Thread(() -> {
                pipe(upIn, out);
                close(client);
            }, "engine-proxy-down");
            down.setDaemon(true);
            down.start();
            pipe(in, upOut);
            try {
                up.close();
            } catch (IOException ignored) {
            }
            close(client);
        } catch (IOException e) {
            close(client);
        }
    }

    // ---- pure logic (unit-tested off device) ---------------------------------------------

    /** Reads an HTTP request's header block (through the blank line). Null if too large or EOF. */
    static byte[] readHead(InputStream in) throws IOException {
        ByteArrayOutputStream buf = new ByteArrayOutputStream(1024);
        int state = 0; // matches \r \n \r \n
        int b;
        while ((b = in.read()) != -1) {
            buf.write(b);
            switch (state) {
                case 0:
                    state = b == '\r' ? 1 : 0;
                    break;
                case 1:
                    state = b == '\n' ? 2 : (b == '\r' ? 1 : 0);
                    break;
                case 2:
                    state = b == '\r' ? 3 : 0;
                    break;
                case 3:
                    if (b == '\n') {
                        return buf.toByteArray();
                    }
                    state = b == '\r' ? 1 : 0;
                    break;
                default:
                    state = 0;
            }
            if (buf.size() > MAX_HEAD) {
                return null;
            }
        }
        return null;
    }

    /** True when the request head carries this session's token (cookie or header). */
    static boolean authorized(byte[] head, String token) {
        if (token == null || token.isEmpty()) {
            return false;
        }
        String text = new String(head, StandardCharsets.ISO_8859_1);
        String[] lines = text.split("\r\n");
        for (String line : lines) {
            int colon = line.indexOf(':');
            if (colon <= 0) {
                continue;
            }
            String name = line.substring(0, colon).trim().toLowerCase(Locale.US);
            String value = line.substring(colon + 1).trim();
            if (name.equals(HEADER_NAME)) {
                if (constantEquals(value, token)) {
                    return true;
                }
            } else if (name.equals("cookie")) {
                for (String part : value.split(";")) {
                    part = part.trim();
                    int eq = part.indexOf('=');
                    if (eq > 0 && part.substring(0, eq).trim().equals(COOKIE_NAME)
                            && constantEquals(part.substring(eq + 1).trim(), token)) {
                        return true;
                    }
                }
            }
        }
        return false;
    }

    static String cookieName() {
        return COOKIE_NAME;
    }

    static String headerName() {
        return "X-AD-Token";
    }

    private static boolean constantEquals(String a, String b) {
        if (a == null || b == null || a.length() != b.length()) {
            return false;
        }
        int r = 0;
        for (int i = 0; i < a.length(); i++) {
            r |= a.charAt(i) ^ b.charAt(i);
        }
        return r == 0;
    }

    private static void pipe(InputStream in, OutputStream out) {
        byte[] buf = new byte[1 << 15];
        try {
            int n;
            while ((n = in.read(buf)) > 0) {
                out.write(buf, 0, n);
                out.flush();
            }
        } catch (IOException ignored) {
        }
    }

    private static void close(Socket s) {
        try {
            s.close();
        } catch (IOException ignored) {
        }
    }

    private static final byte[] FORBIDDEN =
            ("HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII);
    private static final byte[] BAD_GATEWAY =
            ("HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.US_ASCII);
}
