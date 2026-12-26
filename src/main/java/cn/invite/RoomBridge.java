package cn.invite;

import org.springframework.web.socket.*;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.time.Duration;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;

/** One upstream socket for each invited player, preserving the game's own authentication and frame order. */
final class RoomBridge extends TextWebSocketHandler {
    private final HttpClient client;
    private final URI upstream;
    private final Semaphore available=new Semaphore(64);
    private final ConcurrentMap<String,Pipe> pipes=new ConcurrentHashMap<>();
    RoomBridge(HttpClient client,URI upstream) {
        this.client=client;this.upstream=upstream;
    }
    @Override public void afterConnectionEstablished(WebSocketSession browser) throws IOException {
        if (!available.tryAcquire()) {browser.close(CloseStatus.SERVICE_OVERLOAD);return;}
        browser.setTextMessageSizeLimit(8192);
        var pipe=new Pipe(browser);
        pipes.put(browser.getId(),pipe);
        try {
            var channel=client.newWebSocketBuilder().connectTimeout(Duration.ofSeconds(4))
                    .buildAsync(upstream,pipe).get(5,TimeUnit.SECONDS);
            if (pipe.closed.get()) channel.abort();
        } catch (Exception e) {pipe.stop();}
    }
    @Override protected void handleTextMessage(WebSocketSession browser,TextMessage message) {
        var pipe=pipes.get(browser.getId());
        if (pipe==null) return;
        try { pipe.channel.sendText(message.getPayload(),true).get(4,TimeUnit.SECONDS); }
        catch (Exception e) { pipe.stop(); }
    }
    @Override public void handleTransportError(WebSocketSession browser,Throwable error) {
        var pipe=pipes.get(browser.getId());
        if (pipe!=null) pipe.stop();
    }
    @Override public void afterConnectionClosed(WebSocketSession browser,CloseStatus status) {
        var pipe=pipes.get(browser.getId());
        if (pipe!=null) pipe.stop();
    }
    private final class Pipe implements WebSocket.Listener {
        final WebSocketSession browser;
        final StringBuilder parts=new StringBuilder();
        final AtomicBoolean closed=new AtomicBoolean();
        volatile WebSocket channel;
        Pipe(WebSocketSession browser) {this.browser=browser;}
        @Override public void onOpen(WebSocket ws) {
            channel=ws;
            if (closed.get()) ws.abort();
            else ws.request(1);
        }
        @Override public CompletionStage<?> onText(WebSocket ws,CharSequence part,boolean last) {
            if (parts.length()+part.length()>4_194_304) {stop();return null;}
            parts.append(part);
            try {
                if (last) {
                    browser.sendMessage(new TextMessage(parts.toString()));
                    parts.setLength(0);
                }
                ws.request(1);
            } catch (IOException | RuntimeException e) {stop();}
            return null;
        }
        @Override public CompletionStage<?> onClose(WebSocket ws,int status,String reason) {stop();return null;}
        @Override public void onError(WebSocket ws,Throwable error) {stop();}
        void stop() {
            if (!closed.compareAndSet(false,true)) return;
            pipes.remove(browser.getId(),this);
            available.release();
            var ws=channel;
            if (ws!=null && !ws.isOutputClosed())
                ws.sendClose(WebSocket.NORMAL_CLOSURE,"").orTimeout(2,TimeUnit.SECONDS).exceptionally(e->{ws.abort();return null;});
            try {if (browser.isOpen()) browser.close();} catch (IOException ignored) {}
        }
    }
}
