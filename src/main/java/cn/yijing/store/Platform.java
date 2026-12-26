package cn.yijing.store;

import cn.yijing.chess.Game;
import cn.yijing.model.*;
import cn.yijing.ai.Reviewer;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;
import java.sql.*;
import java.util.*;
import static cn.yijing.store.Database.*;

/** Offline reference implementation of the open platform's replay and ranking contract. */
@Service
public final class Platform {
    public record Rank(int rank,String id,String name,int wins,int losses,int draws,int points) {}
    public record Ranking(List<Rank> top,Rank mine) {}
    public record Receipt(String id,boolean duplicate) {}
    private final Database db;
    private final ObjectMapper json;
    public Platform(Database db,ObjectMapper json) { this.db=db; this.json=json; }

    private static void require(boolean ok) {
        if (!ok) throw new Problem(422,"REPLAY_INVALID","对局记录未通过逐手重放校验");
    }
    public static void verify(RecordData data) {
        try {
            require(data!=null && data.version()==1 && data.result()!=null && data.endedAt()>=data.createdAt());
            require(UUID.fromString(data.id()).toString().equals(data.id()));
            require(Set.of("LOCAL","AI","ONLINE","PUZZLE").contains(data.mode()));
            require(Set.of("XQ2020","CASUAL").contains(data.rules()));
            require(!data.red().id().equals(data.black().id()) && data.initialMs()>0);
            require(data.steps().size()==data.reviews().size());
            var game=new Game(data.initialFen(),"XQ2020".equals(data.rules()));
            for (int i=0;i<data.steps().size();i++) {
                Game.Ply submitted=data.steps().get(i);
                Game.Ply actual=game.play(submitted.move(),submitted.elapsedMs());
                require(submitted.equals(actual));
                var f=data.reviews().get(i);
                require(f.number()==i+1);
                if (f.review()==null) require("DEGRADED".equals(f.status()));
                else {
                    var r=f.review();
                    require("READY".equals(f.status()) && r.loss()>=0 && r.loss()==r.bestValue()-r.value()
                            && r.score()==Reviewer.score(r.loss()) && r.grade().equals(Reviewer.grade(r.score())));
                }
            }
            if (game.result()==null) {
                if ("TIMEOUT".equals(data.result().reason())) require(data.result().winner()==-game.board().side());
                if ("DISCONNECT".equals(data.result().reason())) require("ONLINE".equals(data.mode()));
                game.finish(data.result().winner(),data.result().reason());
            }
            require(game.result().equals(data.result()) && game.board().fen().equals(data.fen()));
            require(RecordData.summarize(data.steps(),data.reviews()).equals(data.report()));
        } catch (Problem e) { throw e; }
        catch (RuntimeException ex) { require(false); }
    }
    public Receipt accept(RecordData data) {
        verify(data);
        String payload=json.writeValueAsString(data);
        return db.transaction(c->{
            int n=update(c,"INSERT OR IGNORE INTO received(id,payload,received_at) VALUES(?,?,?)",
                    data.id(),payload,System.currentTimeMillis());
            if (n==0) {
                try (var s=query(c,"SELECT payload FROM received WHERE id=?",data.id());var r=s.executeQuery()) {
                    require(r.next() && data.equals(json.readValue(r.getString(1),RecordData.class)));
                }
                return new Receipt(data.id(),true);
            }
            if (!data.mode().equals("PUZZLE")) {
                record(c,data.red(),data.result().winner());
                record(c,data.black(),-data.result().winner());
            }
            return new Receipt(data.id(),false);
        });
    }
    private static void record(Connection c,Player player,int result) throws SQLException {
        if (!player.ranked()) return;
        update(c,"""
                INSERT INTO standings(id,name,wins,losses,draws) VALUES(?,?,?,?,?)
                ON CONFLICT(id) DO UPDATE SET wins=wins+excluded.wins,losses=losses+excluded.losses,
                draws=draws+excluded.draws,name=excluded.name
                """,player.id(),player.name(),result==1 ? 1 : 0,result==-1 ? 1 : 0,result==0 ? 1 : 0);
    }
    public Ranking ranking(Player player) {
        return db.transaction(c->{
            var top=new ArrayList<Rank>();
            Rank mine=new Rank(0,player.id(),player.name(),0,0,0,0);
            try (var s=query(c,"""
                WITH places AS (
                    SELECT row_number() OVER(ORDER BY 3*wins+draws DESC,wins DESC,losses,id) AS place,
                    id,name,wins,losses,draws,3*wins+draws AS points FROM standings)
                SELECT * FROM places WHERE place<=50 OR id=? ORDER BY place
                """,player.id());var r=s.executeQuery()) {
                while (r.next()) {
                    var item=new Rank(r.getInt(1),r.getString(2),r.getString(3),r.getInt(4),
                            r.getInt(5),r.getInt(6),r.getInt(7));
                    if (item.rank()<=50) top.add(item);
                    if (item.id().equals(player.id())) mine=item;
                }
            }
            return new Ranking(top,mine);
        });
    }
    public RecordData received(String id) {
        return db.transaction(c->{
            try (var s=query(c,"SELECT payload FROM received WHERE id=?",id); var r=s.executeQuery()) {
                if (!r.next()) throw Problem.missing();
                return json.readValue(r.getString(1),RecordData.class);
            }
        });
    }
}
