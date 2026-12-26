package cn.yijing;

import tools.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.*;
import java.nio.channels.FileChannel;
import java.nio.channels.FileLock;
import java.nio.file.*;
import java.util.Arrays;

/** Coordinate double-clicks for one data folder and never navigate to an unrelated local service. */
final class DesktopPort implements AutoCloseable {
    private static final int DEFAULT_PORT=18768;
    private final FileChannel channel;
    private final FileLock lock;
    private final Path marker;

    static boolean automatic(String[] args) {
        String host=System.getenv("YIJING_HOST");
        return (host==null || host.equals("127.0.0.1")) && System.getenv("YIJING_PORT")==null
                && System.getenv("SERVER_PORT")==null && System.getenv("SERVER_ADDRESS")==null
                && System.getProperty("server.port")==null && System.getProperty("server.address")==null
                && Arrays.stream(args).noneMatch(a->a.startsWith("--server.") || a.startsWith("--YIJING_"));
    }

    DesktopPort() throws IOException {
        String data=System.getenv("YIJING_DATA");
        Path folder=Files.createDirectories(Path.of(data==null ? "./data" : data));
        marker=folder.resolve(".desktop-port");
        channel=FileChannel.open(folder.resolve(".desktop-start.lock"),StandardOpenOption.CREATE,StandardOpenOption.WRITE);
        try { lock=channel.lock(); }
        catch (IOException | RuntimeException e) { channel.close(); throw e; }
    }

    private record Health(String name,String status,int protocol) {}
    int running() {
        if (!Files.isRegularFile(marker)) return 0;
        HttpURLConnection probe=null;
        try {
            int port=Integer.parseInt(Files.readString(marker).trim());
            if (port<1 || port>65535) return 0;
            probe=(HttpURLConnection)URI.create("http://127.0.0.1:"+port+"/health").toURL().openConnection(Proxy.NO_PROXY);
            probe.setConnectTimeout(500);
            probe.setReadTimeout(1200);
            probe.setInstanceFollowRedirects(false);
            probe.setUseCaches(false);
            if (probe.getResponseCode()!=200 || probe.getContentType()==null
                    || !probe.getContentType().startsWith("application/json")) return 0;
            try (var input=probe.getInputStream()) {
                var health=new ObjectMapper().readValue(input.readNBytes(2048),Health.class);
                return new Health("弈境","UP",1).equals(health) ? port : 0;
            }
        } catch (IOException | RuntimeException ignored) { return 0; }
        finally { if (probe!=null) probe.disconnect(); }
    }
    int availablePort() throws IOException {
        try (var socket=new ServerSocket()) {
            socket.setReuseAddress(false);
            socket.bind(new InetSocketAddress("127.0.0.1",DEFAULT_PORT));
            return DEFAULT_PORT;
        } catch (BindException busy) {
            // Binding port 0 lets the OS reserve the actual fallback for the HTTP server.
            return 0;
        }
    }
    void record(int actual) throws IOException {
        Files.writeString(marker,Integer.toString(actual));
    }
    @Override public void close() throws IOException {
        try { lock.release(); } finally { channel.close(); }
    }
}
