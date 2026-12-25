package cn.yijing.store;

import cn.yijing.model.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;
import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import org.slf4j.*;

@Service
public final class DeliveryService {
    private static final Logger LOG=LoggerFactory.getLogger(DeliveryService.class);
    private final HttpClient client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();
    private final Archive archive;
    private final Platform platform;
    private final ObjectMapper mapper;
    private final String endpoint, token;
    public DeliveryService(Archive archive,Platform platform,ObjectMapper mapper,
                           @Value("${YIJING_PLATFORM_URL:}") String url,
                           @Value("${YIJING_PLATFORM_TOKEN:}") String token) {
        this.archive=archive; this.platform=platform; this.mapper=mapper;
        this.endpoint=url.strip().replaceAll("/+$",""); this.token=token;
        if (!local()) {
            URI u=URI.create(endpoint);
            if (!"https".equals(u.getScheme()) && !("http".equals(u.getScheme())
                    && ("localhost".equals(u.getHost()) || "127.0.0.1".equals(u.getHost()))))
                throw new IllegalArgumentException("外部平台必须使用 HTTPS");
        }
    }
    public boolean local() { return endpoint.isEmpty(); }
    private HttpRequest.Builder request(String path) {
        var req=HttpRequest.newBuilder(URI.create(endpoint+path)).timeout(Duration.ofMillis(3000))
                .header("Accept","application/json");
        if (!token.isBlank()) req.header("Authorization","Bearer "+token);
        return req;
    }
    public Platform.Ranking ranking(Player p) {
        if (local()) return platform.ranking(p);
        try {
            var res=client.send(request("/rankings?player="+p.id()).GET().build(),HttpResponse.BodyHandlers.ofString());
            if (res.statusCode()/100==2) return mapper.readValue(res.body(),Platform.Ranking.class);
        } catch (InterruptedException e) { Thread.currentThread().interrupt(); }
        catch (Exception e) { LOG.warn("排行榜服务暂不可用"); }
        throw new Problem(503,"RANK_UNAVAILABLE","暂时无法连接排行榜，请稍后重试");
    }
    private void deliver(RecordData d) throws Exception {
        if (local()) { platform.accept(d); return; }
        var req=request("/games").header("Idempotency-Key",d.id()).header("Content-Type","application/json")
                .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(d))).build();
        int status=client.send(req,HttpResponse.BodyHandlers.discarding()).statusCode();
        if (status==422) throw new Problem(422,"REPLAY_INVALID","平台拒绝了该棋谱");
        if (status/100!=2) throw new java.io.IOException("平台暂不可用");
    }

    @Scheduled(fixedDelay=750,scheduler="deliveryClock")
    public synchronized void drain() {
        for (var job:archive.due(System.currentTimeMillis())) {
            var id=job.data().id();
            try {
                deliver(job.data());
                archive.mark(id,"SENT",job.retries(),0,null);
            } catch (Exception e) {
                if (e instanceof Problem p && p.status==422) {
                    archive.mark(id,"REJECTED",job.retries(),0,p.code);
                    LOG.warn("平台拒绝棋谱 {}",id);
                    continue;
                }
                long delay=Math.min(30_000L,1000L<<Math.min(job.retries(),5));
                archive.mark(id,"QUEUED",job.retries()+1,System.currentTimeMillis()+delay,"PLATFORM_UNAVAILABLE");
                if (e instanceof InterruptedException) { Thread.currentThread().interrupt(); break; }
            }
        }
    }
}
