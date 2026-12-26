package cn.yijing;

import cn.invite.InviteServer;
import java.awt.Desktop;
import java.io.IOException;
import java.net.*;
import java.nio.channels.FileChannel;
import java.nio.file.*;
import java.util.*;

/** Companion to start.cmd. The recorded port, even a fallback port, belongs to this data folder. */
final class DesktopInvite {
    private DesktopInvite() {}
    static int run(String[] args) throws Exception {
        if (args.length==0 || !"lan".equals(args[0]))
            throw new IllegalArgumentException("Only local Wi-Fi sharing is supported. Use invite lan.");
        boolean show=!Arrays.asList(args).contains("--no-browser");
        boolean wait=Arrays.asList(args).contains("--wait");
        var folder=Files.createDirectories(Path.of(System.getenv().getOrDefault("YIJING_DATA","data"),"share").toAbsolutePath());
        Path card=folder.resolve("lan.html");
        for (int i=0;i<35 && Files.exists(folder.resolve("lan.html.stop")) &&
                Files.exists(folder.resolve("lan.html.pid"));i++) Thread.sleep(100);
        if (existing(card,show)) return 0;
        int gamePort=0;
        for (int n=0;n<(wait?90:1);n++) {
            try (var desktop=new DesktopPort()) {gamePort=desktop.running();}
            if (gamePort!=0) break;
            if (wait) Thread.sleep(500);
        }
        if (gamePort==0) {
            System.out.println("Start Yijing with start.cmd first.");
            return 10;
        }
        try (var file=FileChannel.open(folder.resolve("lan.lock"),StandardOpenOption.CREATE,StandardOpenOption.WRITE);
             var lock=file.tryLock()) {
            if (lock==null) {
                System.out.println("Sharing is already starting. Please wait.");
                for(int i=0;i<80;i++) {
                    if (existing(card,show)) return 0;
                    Thread.sleep(500);
                }
                return 1;
            }
            String ip=lanAddress();
            var options=new ArrayList<>(List.of("--server.address="+ip,"--server.port=0","--invite.game-port="+gamePort,
                    "--invite.output="+card));
            if (show) options.add("--open-browser");
            var pending=folder.resolve("lan.html.pending");
            var cancel=folder.resolve("lan.html.stop");
            Files.deleteIfExists(cancel);
            Files.writeString(pending,Long.toString(ProcessHandle.current().pid()));
            try {InviteServer.launch(options.toArray(String[]::new));}
            finally {
                Files.deleteIfExists(pending);
                Files.deleteIfExists(cancel);
            }
            return 0;
        }
    }
    private static boolean existing(Path card,boolean show) {
        try {
            var pid=card.resolveSibling(card.getFileName()+".pid");
            if (!Files.isRegularFile(card) || !Files.isRegularFile(pid)) return false;
            long number=Long.parseLong(Files.readString(pid).strip());
            if (!ProcessHandle.of(number).map(ProcessHandle::isAlive).orElse(false)) return false;
            System.out.println("Sharing is already active. Invitation card: "+card);
            if (show) try {Desktop.getDesktop().browse(card.toUri());} catch (Exception ignored) {}
            return true;
        } catch (IOException | NumberFormatException e) {return false;}
    }
    static String lanAddress() throws SocketException {
        String forced=System.getenv("YIJING_LAN_IP");
        if (forced!=null && !forced.isBlank()) return forced.strip();
        var candidates=new ArrayList<InetAddress>();
        for(var adapter:Collections.list(NetworkInterface.getNetworkInterfaces())) {
            if (!adapter.isUp() || adapter.isLoopback() || adapter.isVirtual() || adapter.isPointToPoint()) continue;
            var name=(adapter.getName()+" "+adapter.getDisplayName()).toLowerCase(Locale.ROOT);
            if (name.matches(".*(?:virtual|hyper-v|vethernet|vpn|vmware|wsl|bluetooth|loopback|tap-windows).*")) continue;
            for(var ip:Collections.list(adapter.getInetAddresses())) {
                if (ip instanceof Inet4Address && ip.isSiteLocalAddress()) {
                    if (name.matches(".*(?:wi-fi|wireless|wlan|802\\.11).*")) return ip.getHostAddress();
                    candidates.add(ip);
                }
            }
        }
        if (candidates.size()==1) return candidates.get(0).getHostAddress();
        throw new IllegalStateException("Connect to Wi-Fi or set YIJING_LAN_IP to one private local IPv4 address.");
    }
}
