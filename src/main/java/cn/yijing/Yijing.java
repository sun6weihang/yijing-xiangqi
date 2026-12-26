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
        if (args.length > 0 && args[0].equals("invite")) {
            int status=DesktopInvite.run(Arrays.copyOfRange(args,1,args.length));
            if (status!=0) System.exit(status);
            return;
        }
        if (args.length > 0 && args[0].equals("share")) {
            cn.invite.InviteServer.launch(Arrays.copyOfRange(args,1,args.length));
            return;
        }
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
        boolean desktop=open || Arrays.asList(args).contains("--desktop");
        if (desktop && DesktopPort.automatic(args)) {
            try (DesktopPort port=new DesktopPort()) {
                int existing=port.running();
                if (existing>0) {
                    System.out.println("Yijing is already running.");
                    showAddress("127.0.0.1",existing,open);
                    return;
                }
                int selected=port.availablePort();
                if (selected==0) System.out.println("Default port is busy. Using a free port for Yijing.");
                String[] launch=Arrays.copyOf(args,args.length+1);
                launch[args.length]="--server.port="+selected;
                var context=app.run(launch);
                int actual=context.getEnvironment().getRequiredProperty("local.server.port",Integer.class);
                port.record(actual);
                showAddress("127.0.0.1",actual,open);
            }
            return;
        }
        var context=app.run(args);
        var env = context.getEnvironment();
        String host=env.getProperty("server.address","127.0.0.1");
        showAddress(host,env.getRequiredProperty("local.server.port",Integer.class),open);
    }
    private static void showAddress(String host,int port,boolean open) {
        if (host.equals("0.0.0.0") || host.equals("::")) host="127.0.0.1";
        String url="http://"+(host.contains(":")?"["+host+"]":host)+":"+port+"/";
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
