package cn.invite;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.*;
import org.springframework.core.Ordered;
import org.springframework.core.env.Environment;
import org.springframework.web.socket.config.annotation.*;

import java.net.*;
import java.nio.file.*;
import java.util.Arrays;

/** Separate JVM for invited friends. Deliberately no component scan of the game or its database. */
@Configuration(proxyBeanMethods=false)
@EnableAutoConfiguration
@EnableWebSocket
public class InviteServer implements WebSocketConfigurer {
    private final GameGateway gateway;
    private final InetAddress bind;
    private final boolean internet,pinggy;

    public InviteServer(Environment env) throws Exception {
        var ip=env.getRequiredProperty("server.address");
        if (!ip.matches("[0-9]+(?:\\.[0-9]+){3}")) throw new IllegalArgumentException("Specify one IPv4 address");
        bind=InetAddress.getByName(ip);
        pinggy=env.getProperty("invite.pinggy",Boolean.class,false);
        if (pinggy && env.containsProperty("invite.tunnel")) throw new IllegalArgumentException("Choose one sharing provider");
        internet=pinggy || env.containsProperty("invite.tunnel");
        if (!bind.getHostAddress().equals(ip) || (!ip.equals("127.0.0.1") &&
                (internet || !bind.isSiteLocalAddress() || NetworkInterface.getByInetAddress(bind)==null)))
            throw new IllegalArgumentException("LAN requires a private local address. Internet sharing requires 127.0.0.1.");
        int gamePort=env.getRequiredProperty("invite.game-port",Integer.class);
        gateway=new GameGateway(bind,gamePort,internet);
        if (!gateway.healthy()) throw new IllegalStateException("Please start Yijing first");
    }
    @Bean
    FilterRegistrationBean<GameGateway> invitationGate() {
        var registration=new FilterRegistrationBean<>(gateway);
        registration.setOrder(Ordered.HIGHEST_PRECEDENCE+20);
        return registration;
    }
    @Override public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        var rooms=registry.addHandler(new RoomBridge(gateway.client,gateway.socket),"/ws");
        // The servlet filter checks the exact generated hostname, Origin and invitation before any upgrade.
        if (pinggy) rooms.setAllowedOriginPatterns("https://*.run.pinggy-free.link","https://*.free.pinggy.net");
        else if (internet) rooms.setAllowedOriginPatterns("https://*.trycloudflare.com");
    }
    public static void launch(String[] args) throws Exception {
        if (Arrays.stream(args).noneMatch(a->a.startsWith("--server.address=")) ||
                Arrays.stream(args).noneMatch(a->a.startsWith("--server.port=")))
            throw new IllegalArgumentException("Specify --server.address and --server.port");
        var app=new SpringApplication(InviteServer.class);
        if (Arrays.asList(args).contains("--open-browser")) app.setHeadless(false);
        try (var ctx=app.run(args)) {
            var env=ctx.getEnvironment();
            var server=ctx.getBean(InviteServer.class);
            var output=Path.of(env.getRequiredProperty("invite.output")).toAbsolutePath().normalize();
            int port=env.getRequiredProperty("local.server.port",Integer.class);
            boolean open=Arrays.asList(args).contains("--open-browser");
            Path cancel=output.resolveSibling(output.getFileName()+".stop");
            if (Files.deleteIfExists(cancel)) return;
            try (InviteTunnel tunnel=server.pinggy ? PinggyTunnel.connect(output.getParent(),port,cancel) :
                    server.internet ? new QuickTunnel(Path.of(env.getRequiredProperty("invite.tunnel")),port) : null) {
                String origin=tunnel==null ? "http://"+server.bind.getHostAddress()+":"+port : tunnel.address();
                if (Files.deleteIfExists(cancel)) return;
                server.gateway.enable(origin);
                var card=new ShareCard(output,server.gateway.game.toString(),server.gateway.link());
                try {
                    card.publish(open);
                    System.out.println("Invitation ready. Keep this window open. Ctrl+C stops sharing.");
                    int failures=0;
                    while (ctx.isActive() && !card.stopped() && (tunnel==null || tunnel.alive())) {
                        Thread.sleep(1500);
                        if (server.gateway.healthy()) failures=0;
                        else if (++failures>=4) break;
                    }
                    if (!card.stopped() && tunnel!=null && !tunnel.alive())
                        throw new IllegalStateException("Sharing has ended. Open the sharing launcher again for a new link.");
                } finally { card.close(); }
            }
        }
    }
}
