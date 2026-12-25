package cn.yijing;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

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
        var context = SpringApplication.run(Yijing.class, args);
        var env = context.getEnvironment();
        System.out.println("弈境 · 中国象棋  http://" + env.getProperty("server.address")
                + ":" + env.getProperty("local.server.port"));
    }

    @GetMapping({"/health", "/api/health"})
    public Map<String, Object> health() {
        return Map.of("status","UP", "protocol",1, "name","弈境");
    }
}
