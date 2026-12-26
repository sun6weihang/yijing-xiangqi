package cn.invite;

import jakarta.servlet.*;
import jakarta.servlet.http.*;
import org.springframework.web.filter.OncePerRequestFilter;
import tools.jackson.databind.ObjectMapper;
import java.io.*;
import java.net.*;
import java.net.http.*;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.Semaphore;
import java.util.regex.Pattern;

/** Only the game on the local loopback port can be reached through this invite. */
final class GameGateway extends OncePerRequestFilter {
    private static final String ID="[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
    private static final Pattern GET=Pattern.compile("/health|/api/(?:me|rankings|sync|checks|mates|history|(?:history|games)/"+ID+")");
    private static final Pattern POST=Pattern.compile("/api/(?:guest|login|register|logout|rules|line|sync|engine|games(?:/"+ID+")?)");
    private static final Pattern STATIC=Pattern.compile("/(?:index\\.html|[a-z-]+\\.(?:js|css)|(?:art|audio)/[a-zA-Z0-9.-]+)?");
    private static final int BODY_LIMIT=8192;
    private static final SecureRandom RANDOM=new SecureRandom();
    private static final ObjectMapper JSON=new ObjectMapper();
    final HttpClient client=HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1)
            .proxy(ProxySelector.of(null)).connectTimeout(Duration.ofSeconds(3)).build();
    final URI game,socket;
    private final String invite=token(),ticket=token(),cookie;
    private final byte[] landing;
    private final boolean internet;
    private final int network,mask;
    private volatile URI origin;
    private final Semaphore calls=new Semaphore(32);
    private final Window invitations=new Window(80),accounts=new Window(40),work=new Window(60);
    private static final class Window {
        private long start=System.nanoTime();
        private final int limit;
        private int used;
        Window(int limit) {this.limit=limit;}
        synchronized boolean allow() {
            long now=System.nanoTime();
            if (now-start>=60_000_000_000L) {start=now; used=0;}
            return ++used<=limit;
        }
    }
    GameGateway(InetAddress bind,int port,boolean internet) throws IOException {
        if (port<1 || port>65535) throw new IllegalArgumentException("Invalid game port");
        this.internet=internet;
        game=URI.create("http://127.0.0.1:"+port);
        socket=URI.create("ws://127.0.0.1:"+port+"/ws");
        cookie=internet ? "__Host-yijingInvite" : "yijingInvite";
        short prefix=NetworkInterface.getByInetAddress(bind).getInterfaceAddresses().stream()
                .filter(x->x.getAddress().equals(bind)).findFirst().orElseThrow().getNetworkPrefixLength();
        mask=bind.isLoopbackAddress() ? -1 : -1 << (32-Math.max(1,prefix));
        network=ByteBuffer.wrap(bind.getAddress()).getInt() & mask;
        try (var in=GameGateway.class.getResourceAsStream("/invite/landing.html")) {
            landing=Objects.requireNonNull(in).readAllBytes();
        }
    }
    void enable(String url) { origin=URI.create(url); }
    String link() {
        // Pinggy's confirmation button reassigns the browser URL. A fragment-only navigation
        // would leave a first-time visitor on that notice until they manually reloaded.
        boolean screened=origin.getHost().endsWith(".run.pinggy-free.link");
        return origin+(screened?"/i?join=":"/i#")+invite;
    }
    private static String token() {
        byte[] bytes=new byte[24]; RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }
    private record Health(String name,String status,int protocol) {}
    boolean healthy() {
        try {
            var request=HttpRequest.newBuilder(game.resolve("/health")).timeout(Duration.ofSeconds(3)).GET().build();
            var response=client.send(request,HttpResponse.BodyHandlers.ofInputStream());
            try (var in=response.body()) {
                return response.statusCode()==200 && new Health("弈境","UP",1).equals(JSON.readValue(in.readNBytes(2048),Health.class));
            }
        } catch (Exception e) { return false; }
    }
    private boolean admitted(HttpServletRequest request) {
        var cookies=request.getCookies();
        if (cookies!=null) for (var c:cookies)
            if (cookie.equals(c.getName()) && MessageDigest.isEqual(ticket.getBytes(StandardCharsets.UTF_8),
                    c.getValue().getBytes(StandardCharsets.UTF_8))) return true;
        return false;
    }
    private static void error(HttpServletResponse response,int status,String message) throws IOException {
        response.setStatus(status);
        response.setContentType("application/json;charset=UTF-8");
        response.getOutputStream().write(JSON.writeValueAsBytes(Map.of("message",message,"code","INVITE_"+status)));
    }
    private static byte[] read(HttpServletRequest request,int limit) throws IOException {
        if (request.getContentLengthLong()>limit) return null;
        byte[] data=request.getInputStream().readNBytes(limit+1);
        return data.length>limit ? null : data;
    }
    @Override protected void doFilterInternal(HttpServletRequest req,HttpServletResponse res,FilterChain chain)
            throws ServletException,IOException {
        res.setHeader("X-Robots-Tag","noindex, nofollow, noarchive");
        res.setHeader("X-Content-Type-Options","nosniff");
        res.setHeader("X-Frame-Options","DENY");
        res.setHeader("Referrer-Policy","no-referrer");
        res.setHeader("Cache-Control","private,no-store");
        URI site=origin;
        if (site==null) {res.setStatus(503);return;}
        res.setHeader("Content-Security-Policy","default-src 'self'; connect-src 'self' "+
                (internet?"wss://":"ws://")+site.getAuthority()+
                "; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'");
        byte[] remote=InetAddress.getByName(req.getRemoteAddr()).getAddress();
        String caller=req.getHeader("Origin"),path=req.getRequestURI(),method=req.getMethod();
        boolean get=method.equals("GET"),post=method.equals("POST");
        if (remote.length!=4 || (ByteBuffer.wrap(remote).getInt() & mask)!=network ||
                !site.getAuthority().equalsIgnoreCase(req.getHeader("Host")) ||
                ((caller!=null || post || path.equals("/ws")) && !site.toString().equals(caller)) ||
                (internet && !"https".equalsIgnoreCase(req.getHeader("X-Forwarded-Proto")))) {
            error(res,403,"请通过房主发来的完整邀请链接进入");return;
        }
        boolean ok=admitted(req);
        if (get && (path.equals("/i") || (path.equals("/") && !ok))) {
            res.setContentType("text/html;charset=UTF-8");res.getOutputStream().write(landing);return;
        }
        if (get && path.equals("/invitation.js")) {
            res.setContentType("text/javascript;charset=UTF-8");
            try (var in=GameGateway.class.getResourceAsStream("/invite/invitation.js")) {
                Objects.requireNonNull(in).transferTo(res.getOutputStream());
            }
            return;
        }
        if (post && path.equals("/invite")) {
            if (!invitations.allow()) {error(res,429,"邀请请求过多，请稍后重试");return;}
            byte[] data=read(req,64);
            if (data==null || !MessageDigest.isEqual(invite.getBytes(StandardCharsets.UTF_8),data)) {
                error(res,403,"邀请已失效，请向房主索取新链接");return;
            }
            res.setHeader("Set-Cookie",cookie+"="+ticket+"; Path=/; HttpOnly; SameSite=Strict"+(internet?"; Secure":""));
            res.setStatus(204);return;
        }
        if (!ok) {error(res,403,"请重新打开房主发来的完整邀请链接");return;}
        if ((get && path.equals("/ws")) || ((get||method.equals("HEAD")) && STATIC.matcher(path).matches())) {
            chain.doFilter(req,res);return;
        }
        if (!(get && GET.matcher(path).matches() || post && POST.matcher(path).matches())) {
            error(res,404,"此入口仅用于游戏");return;
        }
        if ((Set.of("/api/login","/api/register","/api/guest").contains(path) && !accounts.allow()) ||
                (Set.of("/api/engine","/api/games").contains(path) && !work.allow()) || !calls.tryAcquire()) {
            error(res,429,"操作太频繁，请稍后再试");return;
        }
        try { forward(req,res,path,post); }
        finally { calls.release(); }
    }
    private void forward(HttpServletRequest req,HttpServletResponse res,String path,boolean post) throws IOException {
        var call=HttpRequest.newBuilder(game.resolve(path)).timeout(Duration.ofSeconds(12)).header("Accept","application/json");
        String auth=req.getHeader("Authorization");
        if (auth!=null && auth.matches("Bearer [A-Za-z0-9_-]{43}")) call.header("Authorization",auth);
        if (post) {
            byte[] data=read(req,BODY_LIMIT);
            if (data==null) {error(res,413,"请求过长");return;}
            call.header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofByteArray(data));
        }
        HttpResponse<byte[]> reply;
        try { reply=client.send(call.build(),HttpResponse.BodyHandlers.ofByteArray()); }
        catch (InterruptedException e) {Thread.currentThread().interrupt();res.setStatus(503);return;}
        catch (IOException e) {error(res,502,"暂时连不上房主的游戏，请稍后重试");return;}
        if (!reply.headers().firstValue("Content-Type").orElse("").startsWith("application/json")) {
            error(res,502,"房主的棋局服务暂时不可用");return;
        }
        res.setStatus(reply.statusCode());res.setContentType("application/json;charset=UTF-8");
        res.getOutputStream().write(reply.body());
    }
}
