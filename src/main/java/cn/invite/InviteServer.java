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

/** Only the chosen local interface is shared. This JVM does not load the game database. */
@Configuration(proxyBeanMethods=false)
@EnableAutoConfiguration
@EnableWebSocket
public class InviteServer implements WebSocketConfigurer {
    private final GameGateway gateway;
    private final InetAddress bind;

    public InviteServer(Environment env) throws Exception {
        bind=localAddress(env.getRequiredProperty("server.address"));
        gateway=new GameGateway(bind,env.getRequiredProperty("invite.game-port",Integer.class));
        if (!gateway.healthy()) throw new IllegalStateException("Please start Yijing first");
    }
    static InetAddress localAddress(String ip) throws SocketException,UnknownHostException {
        if (!ip.matches("[0-9]{1,3}(?:\\.[0-9]{1,3}){3}")) throw new IllegalArgumentException("Specify one local IPv4 address");
        var address=InetAddress.getByName(ip);
        // Loopback supports an isolated two-browser test without exposing any network interface.
        if (!address.getHostAddress().equals(ip) || (!ip.equals("127.0.0.1") &&
                (!address.isSiteLocalAddress() || NetworkInterface.getByInetAddress(address)==null)))
            throw new IllegalArgumentException("Sharing requires one private local IPv4 address");
        return address;
    }
    @Bean
    FilterRegistrationBean<GameGateway> invitationGate() {
        var registration=new FilterRegistrationBean<>(gateway);
        registration.setOrder(Ordered.HIGHEST_PRECEDENCE+20);
        return registration;
    }
    @Override public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(new RoomBridge(gateway.client,gateway.socket),"/ws");
    }
    public static void launch(String[] args) throws Exception {
        if (Arrays.stream(args).noneMatch(a->a.startsWith("--server.address=")) ||
                Arrays.stream(args).noneMatch(a->a.startsWith("--server.port=")))
            throw new IllegalArgumentException("Specify --server.address and --server.port");
        var app=new SpringApplication(InviteServer.class);
        boolean open=Arrays.asList(args).contains("--open-browser");
        if (open) app.setHeadless(false);
        try (var ctx=app.run(args)) {
            var env=ctx.getEnvironment();
            var server=ctx.getBean(InviteServer.class);
            var output=Path.of(env.getRequiredProperty("invite.output")).toAbsolutePath().normalize();
            int port=env.getRequiredProperty("local.server.port",Integer.class);
            server.gateway.enable("http://"+server.bind.getHostAddress()+":"+port);
            try (var card=new ShareCard(output,server.gateway.game.toString(),server.gateway.link())) {
                if (Files.deleteIfExists(output.resolveSibling(output.getFileName()+".stop"))) return;
                card.publish(open);
                System.out.println("Wi-Fi invitation ready. Keep this window open. Ctrl+C stops sharing.");
                int failures=0;
                while (ctx.isActive() && !card.stopped()) {
                    Thread.sleep(1500);
                    if (NetworkInterface.getByInetAddress(server.bind)==null) {
                        System.out.println("Wi-Fi address changed. Open the sharing launcher again.");
                        break;
                    }
                    if (server.gateway.healthy()) failures=0;
                    else if (++failures>=4) break;
                }
            }
        }
    }
}
