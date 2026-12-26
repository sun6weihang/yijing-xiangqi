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
    private static final String HOST="127.0.0.1:18769";
    private static final String ORIGIN="http://"+HOST;
    private static GameGateway gateway() throws Exception {
        var entry=new GameGateway(InetAddress.getByName("127.0.0.1"),12345);
        entry.enable(ORIGIN);
        return entry;
    }
    private static MockHttpServletRequest request(String method,String path) {
        var req=new MockHttpServletRequest(method,path);
        req.setRemoteAddr("127.0.0.1");
        req.addHeader("Host",HOST);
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
        for(String wanted:new String[]{"HttpOnly","SameSite=Strict","Path=/"})
            assertTrue(attributes.contains(wanted),wanted);
        String[] parts=header.split(";")[0].split("=");
        assertEquals("yijingInvite",parts[0]);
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
    @Test void wifiRequiresTheExactHostAndOrigin() throws Exception {
        var gateway=gateway();
        var cookie=accept(gateway);
        for (var name:new String[]{"Origin","Host"}) {
            var req=request("GET","/ws");
            req.setCookies(cookie);
            req.removeHeader(name);
            assertEquals(403,send(gateway,req).getStatus());
            req.addHeader(name,name.equals("Origin")?"http://127.0.0.1:18768":"127.0.0.1:18768");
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
        Path card=dir.resolve("lan.html");
        try (var files=new ShareCard(card,"http://127.0.0.1:12345",gateway.link())) {
            files.publish(false);
            assertTrue(Files.readString(card).contains(gateway.link()));
            var image=ImageIO.read(dir.resolve("lan.png").toFile());
            int width=image.getWidth(),height=image.getHeight();
            var pixels=image.getRGB(0,0,width,height,null,0,width);
            var bitmap=new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(width,height,pixels)));
            assertEquals(gateway.link(),new QRCodeReader().decode(bitmap).getText());
            assertFalse(files.stopped());
            Files.createFile(dir.resolve("lan.html.stop"));
            assertTrue(files.stopped());
        }
        try (var paths=Files.list(dir)) {assertEquals(0,paths.count());}
    }
    @Test void sharingRejectsPublicAndWildcardBindAddresses() throws Exception {
        assertTrue(InviteServer.localAddress("127.0.0.1").isLoopbackAddress());
        for (String address:new String[]{"0.0.0.0","203.0.113.5","localhost","::","127.0.0.2"})
            assertThrows(IllegalArgumentException.class,()->InviteServer.localAddress(address));
    }
    @Test void requestsOutsideTheBoundSubnetDoNotReachTheGame() throws Exception {
        var gateway=gateway();
        var cookie=accept(gateway);
        for (String outside:new String[]{"10.0.1.1","192.168.5.3","203.0.113.1","::1"}) {
            var req=request("GET","/ws");
            req.setRemoteAddr(outside);
            req.setCookies(cookie);
            assertEquals(403,send(gateway,req).getStatus());
        }
    }
    @Test void cardIsSelfContainedAndIncludesNoNetworkScripts(@TempDir Path dir) throws Exception {
        var gateway=gateway();
        assertTrue(gateway.link().matches("http://127[.]0[.]0[.]1:18769/i#[a-zA-Z0-9_-]{32}"));
        var output=dir.resolve("lan.html");
        try (var files=new ShareCard(output,"http://127.0.0.1:12345",gateway.link())) {
            files.publish(false);
            String html=Files.readString(output);
            assertTrue(html.contains("同网联机"));
            assertTrue(html.contains("function roomCode("));
            assertTrue(html.contains("var qrcode = function()"));
            assertFalse(html.contains("<script src="));
            assertFalse(html.contains("@@"));
        }
    }
}
