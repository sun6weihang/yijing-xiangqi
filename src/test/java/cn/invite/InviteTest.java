package cn.invite;

import com.google.zxing.*;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import javax.imageio.ImageIO;
import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;

import static org.junit.jupiter.api.Assertions.*;

class InviteTest {
    private static final String HOST="test-only.trycloudflare.com";
    private static final String ORIGIN="https://"+HOST;
    private static GameGateway gateway() throws Exception {
        var entry=new GameGateway(InetAddress.getByName("127.0.0.1"),12345,true);
        entry.enable(ORIGIN);
        return entry;
    }
    private static MockHttpServletRequest request(String method,String path) {
        var req=new MockHttpServletRequest(method,path);
        req.setRemoteAddr("127.0.0.1");
        req.addHeader("Host",HOST);
        req.addHeader("X-Forwarded-Proto","https");
        req.addHeader("Origin",ORIGIN);
        return req;
    }
    private static MockHttpServletResponse send(GameGateway gateway,MockHttpServletRequest request) throws Exception {
        var response=new MockHttpServletResponse();
        gateway.doFilter(request,response,(req,res)->((MockHttpServletResponse)res).setStatus(299));
        return response;
    }
    private static Cookie accept(GameGateway gateway) throws Exception {
        var enter=request("POST","/invite");
        enter.setContent(gateway.link().split("#")[1].getBytes(StandardCharsets.UTF_8));
        var response=send(gateway,enter);
        assertEquals(204,response.getStatus());
        var header=response.getHeader("Set-Cookie");
        assertNotNull(header);
        var attributes=java.util.Arrays.asList(header.split("; *"));
        for(String wanted:new String[]{"HttpOnly","SameSite=Strict","Secure","Path=/"})
            assertTrue(attributes.contains(wanted),wanted);
        String[] parts=header.split(";")[0].split("=");
        assertEquals("__Host-yijingInvite",parts[0]);
        assertNotEquals(gateway.link().split("#")[1],parts[1]);
        return new Cookie(parts[0],parts[1]);
    }
    @Test void onlyTheCurrentInvitationCanOpenRooms() throws Exception {
        var gateway=gateway();
        var req=request("GET","/ws");
        assertEquals(403,send(gateway,req).getStatus());
        req.setCookies(accept(gateway));
        assertEquals(299,send(gateway,req).getStatus());
        assertEquals(403,send(gateway(),req).getStatus());
    }
    @Test void cloudRequiresTheExactHostAndSecureForwarding() throws Exception {
        var gateway=gateway();
        var cookie=accept(gateway);
        for (var name:new String[]{"Origin","Host","X-Forwarded-Proto"}) {
            var req=request("GET","/ws");
            req.setCookies(cookie);
            req.removeHeader(name);
            assertEquals(403,send(gateway,req).getStatus());
            req.addHeader(name,switch(name){
                case "Origin"->"https://other.trycloudflare.com";
                case "Host"->"other.trycloudflare.com";
                default->"http";
            });
            assertEquals(403,send(gateway,req).getStatus());
        }
    }
    @Test void onlySelectedGameRoutesAreShared() throws Exception {
        var gateway=gateway();
        var cookie=accept(gateway);
        for(String path:new String[]{"/api/platform/rankings","/api/platform/games","/data","/invite/card.html"}) {
            var req=request("GET",path);
            req.setCookies(cookie);
            assertEquals(404,send(gateway,req).getStatus());
        }
        var req=request("POST","/api/register");
        req.setCookies(cookie);
        req.setContent(new byte[8193]);
        assertEquals(413,send(gateway,req).getStatus());
        var landing=send(gateway,request("GET","/i"));
        assertEquals(200,landing.getStatus());
        assertFalse(landing.getContentAsString().contains(gateway.link().split("#")[1]));
    }
    @Test void qrMatchesInvitationAndStopClearsTheLocalCard(@TempDir Path dir) throws Exception {
        var gateway=gateway();
        Path card=dir.resolve("internet.html");
        try (var files=new ShareCard(card,"http://127.0.0.1:12345",gateway.link())) {
            files.publish(false);
            assertTrue(Files.readString(card).contains(gateway.link()));
            var image=ImageIO.read(dir.resolve("internet.png").toFile());
            int width=image.getWidth(),height=image.getHeight();
            var pixels=image.getRGB(0,0,width,height,null,0,width);
            var bitmap=new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(width,height,pixels)));
            assertEquals(gateway.link(),new QRCodeReader().decode(bitmap).getText());
            assertFalse(files.stopped());
            Files.createFile(dir.resolve("internet.html.stop"));
            assertTrue(files.stopped());
        }
        try (var paths=Files.list(dir)) {assertEquals(0,paths.count());}
    }
    @Test void screenedLinkDoesNotRequireASecondNavigation(@TempDir Path dir) throws Exception {
        var gateway=gateway();
        gateway.enable("https://test-only.run.pinggy-free.link");
        assertTrue(gateway.link().matches("https://test-only\\.run\\.pinggy-free\\.link/i\\?join=[a-zA-Z0-9_-]{32}"));
        var output=dir.resolve("pinggy.html");
        try (var files=new ShareCard(output,"http://127.0.0.1:12345",gateway.link())) {
            files.publish(false);
            String html=Files.readString(output);
            assertTrue(html.contains("最长 60 分钟"));
            assertTrue(html.contains("Enter site"));
            assertFalse(html.contains("@@"));
            assertFalse(html.contains("const expiry=0"));
        }
    }
}
