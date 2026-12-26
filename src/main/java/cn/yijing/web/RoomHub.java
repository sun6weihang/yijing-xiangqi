package cn.yijing.web;

import cn.yijing.model.*;
import cn.yijing.play.*;
import cn.yijing.store.Accounts;
import jakarta.annotation.PreDestroy;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.*;
import org.springframework.web.socket.handler.TextWebSocketHandler;
import tools.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.security.SecureRandom;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import static cn.yijing.model.Problem.bad;

/** Room membership and numbering are serialized. Outgoing network writes run on a separate pool. */
@Component
public final class RoomHub extends TextWebSocketHandler {
    public record Message(Integer v,String type,String token,String room,Integer side,Integer seconds,String rules,
                          Integer seq,String move) {}
    public record State(String code,Player host,Player guest,int hostSide,int seconds,String rules,boolean hostReady,
                        boolean guestReady,boolean hostOnline,boolean guestOnline,int watchers,
                        boolean watching,Desk.View view) {}
    private final ExecutorService writers=cn.yijing.Threads.pool("socket-",4,256);
    private final class Peer {
        final WebSocketSession socket;
        final Queue<TextMessage> pending=new ConcurrentLinkedQueue<>();
        final AtomicBoolean writing=new AtomicBoolean();
        Player user;
        Room room;
        boolean watching;
        String token;
        long lastAuth=System.currentTimeMillis();
        Peer(WebSocketSession socket) { this.socket=socket; }
        void send(Object object) {
            if (!socket.isOpen()) return;
            if (pending.size()>128) { close(); return; }
            pending.add(new TextMessage(mapper.writeValueAsString(object)));
            schedule();
        }
        void schedule() {
            if (!writing.compareAndSet(false,true)) return;
            try {
                writers.execute(()->{
                    try {
                        TextMessage msg;
                        while ((msg=pending.poll())!=null && socket.isOpen()) socket.sendMessage(msg);
                    } catch (Exception e) { close(); }
                    finally {
                        writing.set(false);
                        if (!pending.isEmpty() && socket.isOpen()) schedule();
                    }
                });
            } catch (RejectedExecutionException full) { close(); }
        }
        void close() {
            try { socket.close(CloseStatus.NORMAL); } catch (IOException ignored) {}
        }
        void error(Problem p) { send(Map.of("v",1,"type","ERROR","code",p.code,"message",p.getMessage())); }
    }
    private static final class Room {
        final String code,rules;
        final Player host;
        final int side,seconds;
        final Set<Peer> clients=new LinkedHashSet<>();
        Player guest;
        boolean hostReady,guestReady;
        long touched=System.currentTimeMillis(),sentRevision=-1;
        Desk game;
        Room(String code,Player host,int side,int seconds,String rules) {
            this.code=code; this.host=host; this.side=side; this.seconds=seconds; this.rules=rules;
        }
        boolean online(Player p) { return p!=null && clients.stream().anyMatch(c->p.equals(c.user) && !c.watching); }
        boolean player(Player p) { return host.equals(p) || p.equals(guest); }
        State state(Peer c) {
            return new State(code,host,guest,side,seconds,rules,hostReady,guestReady,online(host),online(guest),
                    (int)clients.stream().filter(x->x.watching).count(),c.watching,game==null ? null : game.view(c.user));
        }
        void sync(Peer c) { c.send(Map.of("v",1,"type","STATE","room",state(c))); }
        void broadcast() {
            sentRevision=game==null ? -1 : game.revision();
            for (Peer c:List.copyOf(clients)) sync(c);
            touched=System.currentTimeMillis();
        }
    }
    private final Map<String,Room> rooms=new HashMap<>();
    private final Map<String,Peer> peers=new HashMap<>();
    private final Accounts accounts;
    private final Tables tables;
    private final ObjectMapper mapper;
    private final SecureRandom random=new SecureRandom();

    public RoomHub(Accounts accounts,Tables tables,ObjectMapper mapper) {
        this.accounts=accounts; this.tables=tables; this.mapper=mapper;
    }
    @Override public synchronized void afterConnectionEstablished(WebSocketSession session) {
        session.setTextMessageSizeLimit(8192);
        peers.put(session.getId(),new Peer(session));
    }
    @Override public synchronized void afterConnectionClosed(WebSocketSession session,CloseStatus status) {
        Peer p=peers.remove(session.getId());
        if (p!=null) detach(p,false);
    }
    @Override protected synchronized void handleTextMessage(WebSocketSession session,TextMessage raw) {
        Peer p=peers.get(session.getId());
        if (p==null) return;
        try {
            Message m;
            try { m=mapper.readValue(raw.getPayload(),Message.class); }
            catch (RuntimeException e) { throw bad("BAD_JSON","消息格式无效"); }
            if (m==null || !Integer.valueOf(1).equals(m.v())) throw bad("BAD_VERSION","仅支持第 1 版协议");
            if (m.type()==null) throw bad("BAD_TYPE","缺少消息类型");
            if ("AUTH".equals(m.type())) {
                if (p.user!=null) throw bad("DUP_AUTH","此连接已经登录");
                var user=accounts.require(m.token());
                if (!user.registered()) throw bad("NEED_ACCOUNT","联机对弈需要正式账号");
                p.token=m.token(); p.user=user;
                p.send(Map.of("v",1,"type","AUTH_OK","player",user));
                return;
            }
            if (p.user==null) throw Problem.auth();
            if ("PING".equals(m.type())) { p.send(Map.of("v",1,"type","PONG")); return; }
            accounts.require(p.token);
            switch (m.type()) {
                case "CREATE","JOIN","WATCH","RESUME" -> enter(p,m);
                case "LEAVE" -> {
                    if (p.room!=null && p.room.game!=null && p.room.game.ended()==0 && !p.watching)
                        throw bad("IN_GAME","对局仍在进行，请先认输或结束对局");
                    detach(p,true);
                    p.send(Map.of("v",1,"type","LEFT"));
                }
                default -> play(p,m);
            }
        } catch (Problem e) { p.error(e); }
        catch (RuntimeException e) { p.error(bad("BAD_REQUEST","无法处理此消息，请重新同步")); }
    }
    private void enter(Peer p,Message m) {
        if (p.room!=null) throw bad("IN_ROOM","请先退出当前房间");
        Room room;
        boolean watch="WATCH".equals(m.type());
        if ("CREATE".equals(m.type())) {
            int side=m.side()==null ? 0 : m.side();
            if (side< -1 || side>1) throw bad("BAD_SIDE","请选择红方、黑方或随机");
            if (side==0) side=random.nextBoolean() ? 1 : -1;
            int seconds=m.seconds()==null ? 600 : m.seconds();
            Tables.duration(seconds);
            String code;
            do { code=Integer.toString(100000+random.nextInt(900000)); } while (rooms.containsKey(code));
            String rules=m.rules()==null?"XQ2020":m.rules();
            if (!Set.of("XQ2020","CASUAL").contains(rules)) throw bad("BAD_RULES","请选择有效的棋规");
            room=new Room(code,p.user,side,seconds,rules);
            rooms.put(code,room);
        } else {
            room=rooms.get(m.room());
            if (room==null) throw Problem.missing();
            if (watch && room.player(p.user)) throw bad("PLAYER","参赛者请重新加入对局");
            if (!watch && !room.player(p.user)) {
                if ("RESUME".equals(m.type())) throw Problem.denied();
                if (room.guest!=null || room.game!=null) throw bad("FULL","房间已满，可以选择观战");
                room.guest=p.user;
            }
        }
        if (watch && room.clients.size()>=52) throw bad("FULL","观战席已满");
        if (!watch && room.online(p.user)) {
            for (Peer old:List.copyOf(room.clients)) if (p.user.equals(old.user) && !old.watching) {
                room.clients.remove(old); old.room=null;
                old.send(Map.of("v",1,"type","REPLACED"));
            }
        }
        p.room=room; p.watching=watch; room.clients.add(p);
        if (room.game!=null && !watch) room.game.connected(p.user,true);
        room.broadcast();
    }
    private void play(Peer p,Message m) {
        Room room=p.room;
        if (room==null) throw bad("NO_ROOM","请先加入房间");
        if ("SYNC".equals(m.type())) { room.sync(p); return; }
        if (p.watching) throw bad("READ_ONLY","观战席只可查看棋局");
        if ("READY".equals(m.type())) {
            if (room.game!=null) throw bad("STARTED","已经开局");
            if (p.user.equals(room.host)) room.hostReady=true; else room.guestReady=true;
            if (room.hostReady && room.guestReady && room.online(room.host) && room.online(room.guest)) {
                room.game=tables.online(room.side==1 ? room.host : room.guest,
                        room.side==1 ? room.guest : room.host,room.seconds,room.rules);
            }
        } else {
            if (room.game==null) throw bad("NOT_STARTED","双方准备后开局");
            switch (m.type()) {
                case "MOVE" -> room.game.move(p.user,m.move(),m.seq()==null ? 0 : m.seq());
                case "RESIGN","DRAW","DECLINE" -> room.game.action(p.user,m.type());
                case "UNDO" -> throw bad("NO_UNDO","联机模式禁止悔棋");
                default -> throw bad("BAD_TYPE","未知消息类型");
            }
        }
        room.broadcast();
    }
    private void detach(Peer p,boolean explicit) {
        Room r=p.room;
        if (r==null) return;
        r.clients.remove(p); p.room=null;
        if (!p.watching) {
            if (r.game!=null) r.game.connected(p.user,false);
            else if (p.user.equals(r.host)) {
                r.hostReady=false;
                if (explicit) { closeRoom(r); return; }
            } else {
                r.guestReady=false;
                if (explicit) r.guest=null;
            }
        }
        r.broadcast();
    }
    private void closeRoom(Room r) {
        rooms.remove(r.code);
        for (Peer p:r.clients) {
            p.room=null;
            p.send(Map.of("v",1,"type","CLOSED"));
        }
        r.clients.clear();
    }
    @Scheduled(fixedDelay=200)
    public synchronized void refresh() {
        long now=System.currentTimeMillis();
        for (Room r:List.copyOf(rooms.values())) {
            if (r.game!=null && r.game.revision()!=r.sentRevision) r.broadcast();
            if (r.game!=null && r.game.ended()>0 && now-r.game.ended()>900_000) closeRoom(r);
            else if (r.game==null && !r.online(r.host) && now-r.touched>120_000) closeRoom(r);
            else if (r.game==null && r.guest!=null && !r.online(r.guest) && now-r.touched>60_000) {
                r.guest=null; r.guestReady=false; r.broadcast();
            }
        }
        for (Peer p:List.copyOf(peers.values())) if (now-p.lastAuth>=15_000) {
            p.lastAuth=now;
            try { accounts.require(p.token); }
            catch (Problem e) { p.close(); }
        }
    }
    @PreDestroy void shutdown() { writers.shutdownNow(); }
}
