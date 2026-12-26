package cn.invite;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.concurrent.*;
import java.util.regex.Pattern;

/** Own a single verified Quick Tunnel process. Never relay its credentials or request logs to the UI. */
final class QuickTunnel implements InviteTunnel {
    private static final String SHA256="6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264";
    private static final Pattern URL=Pattern.compile("https://[a-z0-9-]+\\.trycloudflare\\.com\\b");
    private final Process child;
    private final CompletableFuture<String> connected=new CompletableFuture<>();
    private final Thread shutdown=new Thread(this::close,"stop-cloudflared");
    QuickTunnel(Path executable,int port) throws Exception {
        var digest=MessageDigest.getInstance("SHA-256");
        try (var input=Files.newInputStream(executable)) {
            byte[] buffer=new byte[65536];
            for (int got;(got=input.read(buffer))!=-1;) digest.update(buffer,0,got);
        }
        if (!SHA256.equals(HexFormat.of().formatHex(digest.digest())))
            throw new IOException("Please download the verified cloudflared 2026.12.2 Windows x64 release.");
        child=new ProcessBuilder(executable.toAbsolutePath().toString(),"tunnel","--no-autoupdate",
                "--protocol","http2","--metrics","127.0.0.1:0","--url","http://127.0.0.1:"+port)
                .redirectErrorStream(true).start();
        Runtime.getRuntime().addShutdownHook(shutdown);
        var reader=new Thread(this::read,"quick-tunnel-status");
        reader.setDaemon(true);reader.start();
    }
    private void read() {
        try (var log=child.inputReader(StandardCharsets.UTF_8)) {
            String publicUrl=null;
            boolean active=false;
            for (String line;(line=log.readLine())!=null;) {
                var matcher=URL.matcher(line);
                if (matcher.find()) publicUrl=matcher.group();
                if (line.contains("Registered tunnel connection")) active=true;
                if (active && publicUrl!=null) connected.complete(publicUrl);
                if (line.contains("status 429")) {
                    connected.completeExceptionally(new IOException(
                            "Cloudflare is rate limiting this network (HTTP 429). Please wait before requesting another link."));
                }
                if (line.contains("ERR ") && !connected.isDone()) {
                    String reason=line.contains("timeout")?"timeout":line.contains("refused")?"refused":
                            line.contains("certificate")?"certificate":line.contains("resolve")?"DNS":"network";
                    System.err.println("Cloudflare connection problem ("+reason+").");
                }
            }
        } catch (IOException ignored) {}
        connected.completeExceptionally(new IOException("Cloudflare Quick Tunnel disconnected during startup."));
    }
    @Override public String address() throws Exception {return connected.get(100,TimeUnit.SECONDS);}
    @Override public boolean alive() {return child.isAlive();}
    @Override public void close() {
        if (child.isAlive()) child.destroy();
    }
}
