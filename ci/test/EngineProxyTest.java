package com.mxyan.assetripper;
import java.io.*;
import java.net.*;
import java.nio.channels.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;

public class EngineProxyTest {
    static int failures = 0;
    static void check(String name, boolean ok) {
        System.out.println((ok ? "PASS " : "FAIL ") + name);
        if (!ok) failures++;
    }

    // Fake engine on an AF_UNIX socket: reads the request, records it, replies 200 then closes.
    static volatile byte[] lastRequest;
    static ServerSocketChannel startUpstream(Path sock) throws IOException {
        ServerSocketChannel ssc = ServerSocketChannel.open(StandardProtocolFamily.UNIX);
        ssc.bind(UnixDomainSocketAddress.of(sock));
        Thread t = new Thread(() -> {
            while (ssc.isOpen()) {
                try (SocketChannel ch = ssc.accept()) {
                    InputStream in = Channels.newInputStream(ch);
                    OutputStream out = Channels.newOutputStream(ch);
                    // read until \r\n\r\n then drain any announced body (Content-Length)
                    ByteArrayOutputStream head = new ByteArrayOutputStream();
                    int st=0,b; while((b=in.read())!=-1){head.write(b);
                        st = (st==0&&b=='\r')?1:(st==1&&b=='\n')?2:(st==2&&b=='\r')?3:(st==3&&b=='\n')?4:(b=='\r')?1:0;
                        if(st==4) break;}
                    String h = head.toString("ISO-8859-1");
                    int cl = 0;
                    for (String line : h.split("\r\n")) {
                        if (line.toLowerCase().startsWith("content-length:"))
                            cl = Integer.parseInt(line.substring(15).trim());
                    }
                    ByteArrayOutputStream full = new ByteArrayOutputStream();
                    full.write(head.toByteArray());
                    for (int i=0;i<cl;i++){int c=in.read(); if(c==-1)break; full.write(c);}
                    lastRequest = full.toByteArray();
                    String body = "HELLO";
                    out.write(("HTTP/1.1 200 OK\r\nContent-Length: "+body.length()+"\r\nConnection: close\r\n\r\n"+body)
                        .getBytes(StandardCharsets.US_ASCII));
                    out.flush();
                } catch (IOException e) { if (ssc.isOpen()) e.printStackTrace(); }
            }
        }, "fake-engine");
        t.setDaemon(true); t.start();
        return ssc;
    }

    static EngineProxy.UpstreamFactory unixFactory(Path sock) {
        return () -> {
            SocketChannel ch = SocketChannel.open(StandardProtocolFamily.UNIX);
            ch.connect(UnixDomainSocketAddress.of(sock));
            InputStream in = Channels.newInputStream(ch);
            OutputStream out = Channels.newOutputStream(ch);
            return new EngineProxy.Upstream() {
                public InputStream input() { return in; }
                public OutputStream output() { return out; }
                public void close() throws IOException { ch.close(); }
            };
        };
    }

    static String roundtrip(int port, String req) throws IOException {
        try (Socket s = new Socket(InetAddress.getByName("127.0.0.1"), port)) {
            s.getOutputStream().write(req.getBytes(StandardCharsets.ISO_8859_1));
            s.getOutputStream().flush();
            ByteArrayOutputStream r = new ByteArrayOutputStream();
            byte[] buf = new byte[4096]; int n;
            s.setSoTimeout(4000);
            try { while ((n = s.getInputStream().read(buf)) > 0) r.write(buf,0,n); } catch (SocketTimeoutException ignore) {}
            return r.toString("ISO-8859-1");
        }
    }

    public static void main(String[] args) throws Exception {
        // readHead / authorized unit checks
        byte[] h = EngineProxy.readHead(new ByteArrayInputStream("GET / HTTP/1.1\r\nCookie: ad_token=ABC\r\n\r\nBODY".getBytes()));
        check("readHead stops at blank line", h != null && new String(h).endsWith("\r\n\r\n") && !new String(h).contains("BODY"));
        check("authorized cookie ok", EngineProxy.authorized(h, "ABC"));
        check("authorized wrong token", !EngineProxy.authorized(h, "XYZ"));
        byte[] h2 = EngineProxy.readHead(new ByteArrayInputStream("GET / HTTP/1.1\r\nX-AD-Token: TKN\r\n\r\n".getBytes()));
        check("authorized header ok", EngineProxy.authorized(h2, "TKN"));
        byte[] h3 = EngineProxy.readHead(new ByteArrayInputStream("GET / HTTP/1.1\r\nHost: x\r\n\r\n".getBytes()));
        check("no token -> unauthorized", !EngineProxy.authorized(h3, "TKN"));

        Path dir = Files.createTempDirectory("engineproxy");
        Path sock = dir.resolve("engine.sock");
        ServerSocketChannel up = startUpstream(sock);
        String token = "S3CR3T-abc123";
        EngineProxy proxy = new EngineProxy(token, unixFactory(sock));
        int port = proxy.start();

        String ok = roundtrip(port, "GET /Commands HTTP/1.1\r\nHost: 127.0.0.1\r\nCookie: ad_token="+token+"\r\nConnection: close\r\n\r\n");
        check("GET with cookie -> 200 + body", ok.contains("200 OK") && ok.contains("HELLO"));

        String denied = roundtrip(port, "GET /Commands HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n");
        check("GET without token -> 403", denied.contains("403 Forbidden"));

        String wrong = roundtrip(port, "GET / HTTP/1.1\r\nCookie: ad_token=nope\r\nConnection: close\r\n\r\n");
        check("GET wrong token -> 403", wrong.contains("403 Forbidden"));

        String body = "Path=%2Fsdcard%2Fgame&CreateSubfolder=false";
        String post = "POST /Export/UnityProject HTTP/1.1\r\nHost: 127.0.0.1\r\nX-AD-Token: "+token
            +"\r\nContent-Type: application/x-www-form-urlencoded\r\nContent-Length: "+body.length()
            +"\r\nConnection: close\r\n\r\n"+body;
        String presp = roundtrip(port, post);
        String got = lastRequest == null ? "" : new String(lastRequest, StandardCharsets.ISO_8859_1);
        check("POST header-token -> 200", presp.contains("200 OK"));
        check("POST body forwarded intact", got.contains(body) && got.contains("Export/UnityProject"));

        proxy.stop(); up.close();
        System.out.println(failures == 0 ? "\nALL PASS" : "\n"+failures+" FAILED");
        System.exit(failures == 0 ? 0 : 1);
    }
}