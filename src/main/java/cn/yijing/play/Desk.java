package cn.yijing.play;

import cn.yijing.ai.*;
import cn.yijing.chess.*;
import cn.yijing.model.*;
import cn.yijing.model.RecordData.Feedback;
import java.util.*;
import static cn.yijing.chess.Board.*;
import static cn.yijing.model.Problem.bad;

/** One monitor per match. Engine work is off-lock, the commit of a move is atomic. */
public final class Desk {
    public record View(RecordData game,int side,int seat,boolean check,List<String> legal,
                       ClockPair.Times clock,int nextSeq,long revision,boolean thinking,
                       boolean canUndo,int drawOffer,Notice ruling) {}
    public record Notice(int responsible,String reason,int remaining) {}
    private final String id=UUID.randomUUID().toString();
    private final String mode;
    private final String rules;
    private final Engine.Level level;
    private final Player red,black;
    private final long duration,created;
    private final Work work;
    private final Game game;
    private final ClockPair clocks;
    private final List<Feedback> feedback=new ArrayList<>();
    private long ended,revision,generation;
    private boolean thinking,archived;
    private int drawOffer;
    private int drawBalance;

    public Desk(String mode,String rules,Player red,Player black,Engine.Level level,long duration,String fen,Work work) {
        this.mode=mode; this.rules=rules; this.red=red; this.black=black; this.level=level;
        this.work=work; this.duration=duration;
        game=new Game(fen,"XQ2020".equals(rules));
        created=work.now.getAsLong();
        clocks=new ClockPair(duration,game.board().side(),created);
        if (game.result()!=null) throw bad("FINISHED_FEN","此局面已经结束，请选择可继续对弈的局面");
    }
    public String id() { return id; }
    public String mode() { return mode; }
    public synchronized long ended() { return ended; }
    public synchronized long revision() { return revision; }
    public int seat(Player p) {
        if (p==null) return 0;
        return red.id().equals(p.id()) ? RED : black.id().equals(p.id()) ? BLACK : 0;
    }
    private boolean computer(int s) { return (s==RED ? red : black).kind().equals("BOT"); }
    private boolean local() { return mode.equals("LOCAL"); }
    private boolean online() { return mode.equals("ONLINE"); }
    private boolean canUndo(int seat) {
        return ended==0 && !online() && !local() && seat!=0 && game.size()>(seat==Board.parse(game.initial()).side() ? 0 : 1);
    }
    private RecordData snapshot(boolean protect) {
        var steps=game.history();
        List<Feedback> reviews=protect ? feedback.stream().map(f->f.status().equals("PENDING")
                ? new Feedback(f.number(),"DEGRADED",null) : f).toList() : List.copyOf(feedback);
        return new RecordData(1,id,mode,rules,red,black,level.name(),duration,created,ended,game.initial(),
                game.board().fen(),steps,reviews,game.result(),RecordData.summarize(steps,reviews));
    }
    public synchronized View view(Player p) {
        long now=work.now.getAsLong();
        tick(now);
        int seat=seat(p);
        var r=game.ruling();
        Notice notice=ended!=0 || r==null ? null : new Notice(r.responsible(),r.reason(),
                r.responsible()==0 ? 4-r.cursor() : 2-r.offenderMoves());
        return new View(snapshot(false),game.board().side(),seat,game.board().checked(),
                ended==0 ? game.board().moves() : List.of(),clocks.times(ended==0 ? now : ended),
                game.size()+1,revision,thinking,canUndo(seat),drawOffer,notice);
    }
    private void archive() {
        boolean pending=feedback.stream().anyMatch(f->f.status().equals("PENDING"));
        work.save.accept(snapshot(true),pending);
        archived=true;
    }
    private void finish(long at) {
        ended=at; thinking=false; generation++; drawOffer=0; revision++;
        archive();
    }
    public synchronized void tick(long now) {
        if (ended!=0) {
            if (!archived) archive();
            return;
        }
        var expiry=clocks.expiry(now);
        if (expiry!=null) {
            game.finish(-expiry.loser(),expiry.reason());
            finish(expiry.at());
        }
    }
    private void active(long now) {
        tick(now);
        if (game.result()!=null) throw bad("FINISHED","本局已结束");
    }
    public synchronized void connected(Player p,boolean online) {
        long now=work.now.getAsLong();
        tick(now);
        int s=seat(p);
        if (s==0 || ended!=0) return;
        clocks.connected(s,online,now);
        revision++;
    }
    public synchronized void move(Player player,String code,int seq) {
        long now=work.now.getAsLong();
        active(now);
        int s=seat(player);
        if (s==0) throw Problem.denied();
        if (seq!=game.size()+1) throw bad("BAD_SEQ","序号应为 "+(game.size()+1)+"，请同步棋局");
        if (!local() && s!=game.board().side()) throw bad("TURN","还未轮到你走棋");
        execute(code,now);
    }
    private void execute(String code,long now) {
        Board prior=game.board().copy();
        Game.Ply ply;
        try { ply=game.play(code,clocks.spent(now)); }
        catch (IllegalArgumentException ex) { throw bad("ILLEGAL_MOVE","该着法不合法，棋局未改变"); }
        clocks.switchSide(now);
        generation++; revision++; thinking=false; drawOffer=0;
        Feedback pending=new Feedback(ply.number(),"PENDING",null);
        feedback.add(pending);
        if (game.result()!=null) finish(now);
        work.review(prior,code,r->reviewed(pending,r));
        startComputer();
    }
    private synchronized void reviewed(Feedback pending,Reviewer.Review r) {
        int i=pending.number()-1;
        if (i>=feedback.size() || feedback.get(i)!=pending) return;
        feedback.set(i,new Feedback(i+1,r==null ? "DEGRADED" : "READY",r));
        revision++;
        if (ended!=0) { archived=false; archive(); }
    }
    public synchronized void startComputer() {
        if (ended!=0 || thinking || !computer(game.board().side())) return;
        long now=work.now.getAsLong();
        long remaining=clocks.remaining(game.board().side(),now);
        long budget=Math.max(1,Math.min(900,remaining/10));
        long expected=generation;
        thinking=true;
        var prior=new ArrayList<String>();
        for (int i=Math.max(0,game.size()-game.board().quiet());i<game.size();i++) prior.add(game.at(i));
        work.think(game.board().copy(),level,budget,prior,move->computerReply(expected,move));
    }
    private synchronized void computerReply(long expected,String move) {
        long now=work.now.getAsLong();
        tick(now);
        if (ended==0 && thinking && generation==expected) execute(move,now);
    }
    public synchronized void action(Player player,String action) {
        long now=work.now.getAsLong();
        active(now);
        int s=seat(player);
        if (s==0) throw Problem.denied();
        switch(action) {
            case "RESIGN" -> {
                game.finish(local() ? -game.board().side() : -s,"RESIGN");
                finish(now);
            }
            case "UNDO" -> {
                if (!canUndo(s)) throw bad("NO_UNDO","此时无法悔棋");
                int count=game.size()-(game.board().side()==s ? 2 : 1);
                game.rewind(count);
                feedback.subList(count,feedback.size()).clear();
                clocks.rewind(count,game.board().side(),now);
                thinking=false; generation++; revision++;
            }
            case "DRAW" -> {
                if (game.competition() && game.board().fullMove()<=25)
                    throw bad("DRAW_TOO_EARLY","竞赛规则规定前 25 回合（含）不能提和");
                if (local() || (online() && drawOffer==-s)) {
                    game.finish(0,"AGREED");
                    finish(now);
                } else if (online()) {
                    if (drawOffer==s) throw bad("DRAW_PENDING","请等待对方回应提和");
                    if (game.competition()) {
                        if (s!=game.board().side()) throw bad("TURN","请在己方行棋时提和");
                        if (drawBalance*s>=2) throw bad("DRAW_LIMIT","提和次数不能比对方多两次以上");
                        drawBalance+=s;
                    }
                    drawOffer=s; revision++;
                }
                else throw bad("NO_DRAW","人机对战按规则自动判和");
            }
            case "DECLINE" -> {
                if (!online() || drawOffer!=-s) throw bad("NO_OFFER","当前没有待回应的和棋请求");
                drawOffer=0; revision++;
            }
            default -> throw bad("BAD_TYPE","不支持此操作");
        }
    }
}
