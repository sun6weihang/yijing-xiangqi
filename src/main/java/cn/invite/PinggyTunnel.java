package cn.invite;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.concurrent.*;
import java.util.regex.Pattern;

/** Free Pinggy HTTP tunnel. Use the Windows SSH client with a fresh, game-only identity. */
final class PinggyTunnel implements InviteTunnel {
    private static final Pattern URL=Pattern.compile("https://[a-z0-9-]+\\.run\\.pinggy-free\\.link\\b");
    private final Path keys;
    private final Process child;
    private final CompletableFuture<String> connected=new CompletableFuture<>();
    private final Thread shutdown=new Thread(this::close,"stop-pinggy");

    static PinggyTunnel connect(Path folder,int port,Path cancel) throws Exception {
        // Use only the documented free endpoints. Retry transport failures, never a service denial.
        for (var host:new String[]{"free.pinggy.io","us.free.pinggy.io","eu.free.pinggy.io"}) {
            if (Files.exists(cancel)) throw new IOException("Sharing cancelled");
            var attempt=new PinggyTunnel(folder,port,host);
            try {
                attempt.address();
                return attempt;
            } catch (ExecutionException e) {
                attempt.close();
                String message=e.getCause().getMessage();
                if (host.equals("eu.free.pinggy.io") ||
                        !(message.contains("timed out") || message.contains("could not resolve") ||
                        message.contains("network is unreachable") || message.contains("connection refused")))
                    throw e;
                System.out.println("The selected Pinggy region is unreachable. Trying another Pinggy region.");
            } catch (Exception e) {attempt.close();throw e;}
        }
        throw new IOException("Pinggy is unavailable.");
    }
    private PinggyTunnel(Path folder,int port,String host) throws Exception {
        var bin=Path.of(System.getenv("SystemRoot"),"System32","OpenSSH");
        var ssh=bin.resolve("ssh.exe");
        var keygen=bin.resolve("ssh-keygen.exe");
        if (!Files.isRegularFile(ssh) || !Files.isRegularFile(keygen))
            throw new IOException("This sharing option requires the Windows OpenSSH client.");
        Files.createDirectories(folder);
        keys=Files.createTempDirectory(folder,"pinggy-");
        String identity=keys.getFileName()+"/invite";
        try {
            var key=new ProcessBuilder(keygen.toString(),"-q","-t","ed25519","-N","","-C","yijing-temporary","-f",identity)
                    .directory(folder.toFile()).redirectErrorStream(true).start();
            key.getOutputStream().close();
            if (!key.waitFor(12,TimeUnit.SECONDS) || key.exitValue()!=0) {
                key.destroyForcibly();
                throw new IOException("Unable to create a temporary identity for the game.");
            }
            child=new ProcessBuilder(ssh.toString(),"-F","NUL","-T","-p","443",
                    "-o","StrictHostKeyChecking=accept-new","-o","UserKnownHostsFile=pinggy.hosts",
                    "-o","IdentityFile="+identity,"-o","IdentitiesOnly=yes","-o","IdentityAgent=none",
                    "-o","BatchMode=yes","-o","ExitOnForwardFailure=yes","-o","ConnectTimeout=18",
                    "-o","ServerAliveInterval=15","-o","ServerAliveCountMax=6",
                    "-R","0:127.0.0.1:"+port,"chess@"+host)
                    .directory(folder.toFile()).redirectErrorStream(true).start();
        } catch (Exception e) {clearIdentity();throw e;}
        Runtime.getRuntime().addShutdownHook(shutdown);
        var reader=new Thread(this::read,"pinggy-status");
        reader.setDaemon(true);reader.start();
    }
    private void read() {
        String issue="relay disconnected";
        try (var log=child.inputReader(StandardCharsets.UTF_8)) {
            for(String line;(line=log.readLine())!=null;) {
                var found=URL.matcher(line);
                if (found.find()) {
                    clearIdentity();
                    connected.complete(found.group());
                }
                if (line.contains("REMOTE HOST IDENTIFICATION HAS CHANGED"))
                    connected.completeExceptionally(new IOException("Pinggy host identity has changed. Sharing stopped."));
                String message=line.toLowerCase(java.util.Locale.ROOT);
                for(String reason:new String[]{"timed out","connection reset","closed by remote host","connection refused",
                        "host key verification failed","permission denied","could not resolve","too many","broken pipe",
                        "connection closed","forwarding failed","connection aborted","connection timed out","rate limit",
                        "network is unreachable","expired"})
                    if (message.contains(reason)) issue=reason;
            }
        } catch (IOException ignored) {}
        if (!connected.completeExceptionally(new IOException("Unable to connect to Pinggy ("+issue+").")))
            System.out.println("Pinggy sharing ended ("+issue+").");
    }
    private void clearIdentity() {
        try {
            Files.deleteIfExists(keys.resolve("invite"));
            Files.deleteIfExists(keys.resolve("invite.pub"));
            Files.deleteIfExists(keys);
        } catch (IOException ignored) {}
    }
    @Override public String address() throws Exception {return connected.get(50,TimeUnit.SECONDS);}
    @Override public boolean alive() {return child.isAlive();}
    @Override public void close() {
        if (child.isAlive()) child.destroy();
        clearIdentity();
    }
}
