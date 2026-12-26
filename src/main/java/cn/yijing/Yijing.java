package cn.yijing;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;
import java.net.URI;
import java.awt.Desktop;
import java.util.Arrays;

@SpringBootApplication
@EnableScheduling
@RestController
public class Yijing {
    public static void main(String[] args) throws Exception {
        if (args.length > 0 && args[0].equals("benchmark")) {
            cn.yijing.ai.Benchmark.main(args);
            return;
        }
        if (args.length > 0 && args[0].equals("selftest")) {
            cn.yijing.chess.SelfTest.run(args);
            return;
        }
        var app = new SpringApplication(Yijing.class);
        boolean open=Arrays.asList(args).contains("--open-browser");
        if (open) app.setHeadless(false);
        var context=app.run(args);
        var env = context.getEnvironment();
        String host=env.getProperty("server.address","127.0.0.1");
        if (host.equals("0.0.0.0") || host.equals("::")) host="127.0.0.1";
        String url="http://"+(host.contains(":")?"["+host+"]":host)+":"+env.getProperty("local.server.port");
        System.out.println("Yijing  "+url);
        if (open) {
            try {
                if (Desktop.isDesktopSupported() && Desktop.getDesktop().isSupported(Desktop.Action.BROWSE))
                    Desktop.getDesktop().browse(URI.create(url));
            } catch (Exception e) {
                System.out.println("Open the address above in a browser.");
            }
        }
    }

    @GetMapping({"/health", "/api/health"})
    public Map<String, Object> health() {
        return Map.of("status","UP", "protocol",1, "name","弈境");
    }
}
