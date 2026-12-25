package cn.yijing.store;

import cn.yijing.chess.Game;
import cn.yijing.model.*;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;
import java.util.*;
import static cn.yijing.store.Database.*;

/** Durable outbox. The archived game and its delivery state share one atomic row. */
@Service
public final class Archive {
    public record Item(String id,String mode,Player red,Player black,Game.Result result,long endedAt,
                       int count,String state,RecordData.Report report) {}
    public record Delivery(RecordData data,int retries) {}
    public record Status(boolean paused,int queued,int sent,int rejected,boolean local) {}
    private final Database db;
    private final ObjectMapper json;
    public Archive(Database db,ObjectMapper json) { this.db=db; this.json=json; }

    public void save(RecordData d,boolean waitingForReviews) {
        long next=waitingForReviews ? System.currentTimeMillis()+3500 : 0;
        db.transaction(c->update(c,"""
                INSERT INTO archive(id,red,black,ended,payload,next_at) VALUES(?,?,?,?,?,?)
                ON CONFLICT(id) DO UPDATE SET payload=excluded.payload,next_at=excluded.next_at
                WHERE archive.state='QUEUED'
                """,d.id(),d.red().id(),d.black().id(),d.endedAt(),json.writeValueAsString(d),next));
    }
    public List<Delivery> due(long now) {
        return db.transaction(c->{
            List<Delivery> batch=new ArrayList<>();
            try (var s=query(c,"""
                    SELECT payload,retries FROM archive a WHERE state='QUEUED' AND next_at<=?
                    AND NOT EXISTS(SELECT 1 FROM players WHERE id IN(a.red,a.black) AND paused=1 AND
                        (SELECT count(*) FROM players WHERE id IN(a.red,a.black))<2)
                    ORDER BY next_at,ended LIMIT 16
                    """,now); var r=s.executeQuery()) {
                while (r.next()) batch.add(new Delivery(json.readValue(r.getString(1),RecordData.class),r.getInt(2)));
            }
            return batch;
        });
    }
    public void mark(String id,String state,int retries,long next,String error) {
        db.transaction(c->update(c,"UPDATE archive SET state=?,retries=?,next_at=?,error=? WHERE id=? AND state='QUEUED'",
                state,retries,next,error,id));
    }
    public void pause(Player p,boolean paused) {
        db.transaction(c->{
            update(c,"UPDATE players SET paused=? WHERE id=?",paused ? 1 : 0,p.id());
            if (!paused) update(c,"UPDATE archive SET next_at=0 WHERE (red=? OR black=?) AND state='QUEUED' AND retries>0",p.id(),p.id());
            return null;
        });
    }
    public Status status(Player p,boolean local) {
        return db.transaction(c->{
            boolean paused=false;
            try (var s=query(c,"SELECT paused FROM players WHERE id=?",p.id());var r=s.executeQuery()) {
                if (r.next()) paused=r.getInt(1)==1;
            }
            try (var s=query(c,"SELECT sum(state='QUEUED'),sum(state='SENT'),sum(state='REJECTED') FROM archive WHERE red=? OR black=?",p.id(),p.id()); var r=s.executeQuery()) {
                r.next();
                return new Status(paused,r.getInt(1),r.getInt(2),r.getInt(3),local);
            }
        });
    }
    public List<Item> list(Player p) {
        return db.transaction(c->{
            var items=new ArrayList<Item>();
            try (var s=query(c,"SELECT payload,state FROM archive WHERE red=? OR black=? ORDER BY ended DESC LIMIT 100",p.id(),p.id()); var r=s.executeQuery()) {
                while (r.next()) {
                    var d=json.readValue(r.getString(1),RecordData.class);
                    items.add(new Item(d.id(),d.mode(),d.red(),d.black(),d.result(),d.endedAt(),d.steps().size(),r.getString(2),d.report()));
                }
            }
            return items;
        });
    }
    public RecordData find(String id,Player p) {
        return db.transaction(c->{
            try (var s=query(c,"SELECT payload FROM archive WHERE id=? AND (red=? OR black=?)",id,p.id(),p.id());var r=s.executeQuery()) {
                if (!r.next()) throw Problem.missing();
                return json.readValue(r.getString(1),RecordData.class);
            }
        });
    }
}
