package cn.yijing.store;

import cn.yijing.ai.Reviewer;
import cn.yijing.chess.*;
import cn.yijing.model.*;
import cn.yijing.model.RecordData.Feedback;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.json.JsonMapper;
import java.net.InetSocketAddress;
import java.nio.file.Path;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import static org.junit.jupiter.api.Assertions.*;

class StoreTest {
    @TempDir Path dir;
    Database db;
    JsonMapper mapper=new JsonMapper();
    Archive archive;
    Platform platform;
    DeliveryService queue;
    Accounts accounts;
    Player me;
    @BeforeEach void setUp() throws Exception {
        init();
        me=accounts.guest().player();
    }
    void init() throws Exception {
        db=new Database(dir.toString());
        archive=new Archive(db,mapper);
        accounts=new Accounts(db);
        platform=new Platform(db,mapper);
        queue=new DeliveryService(archive,platform,mapper,"","");
    }
    RecordData example(Player p,String reason,int winner) {
        Game game=new Game(Board.START,false);
        var review=Reviewer.review(game.board(),"h2e2");
        game.play("h2e2",10);
        var feedback=List.of(new Feedback(1,"READY",review));
        game.finish(winner,reason);
        return new RecordData(1,UUID.randomUUID().toString(),"LOCAL","CASUAL",p,Player.local(),"NORMAL",
                600000,1,11,game.initial(),game.board().fen(),game.history(),feedback,game.result(),
                RecordData.summarize(game.history(),feedback));
    }
    @Test void loginLogoutAndBadInput() {
        var user=accounts.register("丹青","test-only-password");
        assertEquals(user.player(),accounts.require(user.token()));
        assertEquals(user.player(),accounts.login("丹青","test-only-password").player());
        assertThrows(Problem.class,()->accounts.login("丹青","different-password"));
        assertThrows(Problem.class,()->accounts.register("丹青","test-only-password"));
        assertThrows(Problem.class,()->accounts.register("<bad>","test-only-password"));
        accounts.logout(user.token());
        assertThrows(Problem.class,()->accounts.require(user.token()));
    }
    @Test void deduplicatesAndReplays() {
        RecordData d=example(me,"RESIGN",1);
        assertFalse(platform.accept(d).duplicate());
        assertTrue(platform.accept(d).duplicate());
        assertEquals(1,platform.ranking(me).mine().wins());
        assertEquals(d,platform.received(d.id()));
        assertTrue(archive.list(me).isEmpty());
    }
    @Test void tamperedMoveRejected() {
        var d=example(me,"RESIGN",1);
        String altered=mapper.writeValueAsString(d).replace("h2e2","a3a4");
        var bad=mapper.readValue(altered,RecordData.class);
        assertEquals(422,assertThrows(Problem.class,()->platform.accept(bad)).status);
        assertTrue(platform.ranking(me).top().isEmpty());
    }
    @Test void oldVersionOneGamesStillUploadAsPractice() {
        var original=example(me,"AGREED",0);
        String old=mapper.writeValueAsString(original).replace("\"rules\":\"CASUAL\",","");
        assertFalse(old.contains("\"rules\""));
        var restored=mapper.readValue(old,RecordData.class);
        assertEquals(original,restored);
        platform.accept(restored);
        db.transaction(c->Database.update(c,"UPDATE received SET payload=? WHERE id=?",old,original.id()));
        assertTrue(platform.accept(restored).duplicate());
        assertEquals(1,platform.ranking(me).mine().draws());
    }
    @Test void changingTheResultCannotReuseAnExistingId() {
        var original=example(me,"RESIGN",1);
        platform.accept(original);
        var changed=mapper.readValue(mapper.writeValueAsString(original)
                .replace("\"winner\":1","\"winner\":-1"),RecordData.class);
        assertEquals(-1,changed.result().winner());
        assertEquals(422,assertThrows(Problem.class,()->platform.accept(changed)).status);
        assertEquals(original,platform.received(original.id()));
        assertEquals(1,platform.ranking(me).mine().wins());
    }
    @Test void threeOfflineGamesSurviveRestart() throws Exception {
        archive.pause(me,true);
        for (String reason:List.of("RESIGN","AGREED","TIMEOUT"))
            archive.save(example(me,reason,reason.equals("AGREED") ? 0 : 1),false);
        queue.drain();
        assertEquals(3,archive.status(me,true).queued());
        init();
        assertEquals(3,archive.status(me,true).queued());
        assertTrue(archive.status(me,true).paused());
        archive.pause(me,false);
        queue.drain();
        assertEquals(3,archive.status(me,true).sent());
        assertEquals(2,platform.ranking(me).mine().wins());
        assertEquals(1,platform.ranking(me).mine().draws());
        assertEquals(7,platform.ranking(me).mine().points());
    }
    @Test void realHttpFailureRecoveryAnd422() throws Exception {
        var attempts=new AtomicInteger();
        var server=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        server.createContext("/games",exchange->{
            try (exchange) {
                var data=mapper.readValue(exchange.getRequestBody().readAllBytes(),RecordData.class);
                if (!data.id().equals(exchange.getRequestHeaders().getFirst("Idempotency-Key"))) throw new IllegalArgumentException();
                int call=attempts.incrementAndGet();
                exchange.sendResponseHeaders(call==1 ? 503 : call==2 ? 201 : 422,-1);
            }
        });
        server.start();
        try {
            String url="http://127.0.0.1:"+server.getAddress().getPort();
            var delivery=new DeliveryService(archive,platform,mapper,url,"");
            archive.save(example(me,"TIMEOUT",1),false);
            delivery.drain();
            assertEquals(1,archive.status(me,false).queued());
            init();
            delivery=new DeliveryService(archive,platform,mapper,url,"");
            Thread.sleep(1100);
            delivery.drain();
            assertEquals(1,archive.status(me,false).sent());
            archive.save(example(me,"RESIGN",-1),false);
            delivery.drain(); delivery.drain();
            assertEquals(1,archive.status(me,false).rejected());
            assertEquals(3,attempts.get());
        } finally { server.stop(0); }
    }
    @Test void topFiftyPlusOwnRank() {
        var d=example(me,"RESIGN",-1);
        for (int i=0;i<51;i++) {
            var p=new Player(UUID.randomUUID().toString(),"棋手"+i,"USER");
            platform.accept(example(p,"RESIGN",1));
        }
        platform.accept(d);
        var table=platform.ranking(me);
        assertEquals(50,table.top().size());
        assertEquals(52,table.mine().rank());
        assertEquals(1,table.mine().losses());
    }
}
