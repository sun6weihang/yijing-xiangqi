package cn.yijing.play;

import cn.yijing.ai.Engine.Level;
import cn.yijing.chess.Board;
import cn.yijing.model.*;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import java.util.*;
import java.util.concurrent.*;

@Service
public final class Tables {
    private final ConcurrentMap<String,Desk> desks=new ConcurrentHashMap<>();
    private final Work work;
    public Tables(Work work) { this.work=work; }

    public record Options(String mode,Integer side,Level level,Integer seconds,String fen,String rules) {}
    public static long duration(int seconds) {
        if (seconds<10 || seconds>7200) throw Problem.bad("BAD_TIME","每方用时应在 10 秒至 120 分钟之间");
        return seconds*1000L;
    }
    public Desk open(Options spec,Player owner) {
        String mode=spec.mode();
        if (mode==null || !Set.of("LOCAL","AI","PUZZLE").contains(mode)) throw Problem.bad("BAD_MODE","无效的对局模式");
        Level level=spec.level()==null ? Level.NORMAL : spec.level();
        String rules=spec.rules()==null ? "XQ2020" : spec.rules();
        if (!Set.of("XQ2020","CASUAL").contains(rules)) throw Problem.bad("BAD_RULES","请选择有效的棋规");
        if (spec.side()!=null && (spec.side() < -1 || spec.side()>1))
            throw Problem.bad("BAD_SIDE","请选择红方、黑方或随机");
        Player other="LOCAL".equals(mode) ? Player.local() : Player.computer(level);
        boolean black=!"LOCAL".equals(mode) && (Integer.valueOf(-1).equals(spec.side())
                || Integer.valueOf(0).equals(spec.side()) && ThreadLocalRandom.current().nextBoolean());
        String fen=spec.fen()==null || spec.fen().isBlank() ? Board.START : spec.fen();
        return add(new Desk(mode,rules,black ? other : owner,black ? owner : other,level,
                duration(spec.seconds()==null ? 600 : spec.seconds()),fen,work));
    }
    public Desk online(Player red,Player black,int seconds,String rules) {
        String resolved=rules==null?"XQ2020":rules;
        return add(new Desk("ONLINE",resolved,red,black,Level.NORMAL,duration(seconds),Board.START,work));
    }
    private Desk add(Desk d) {
        desks.put(d.id(),d);
        d.startComputer();
        return d;
    }
    public Desk owned(String id,Player p) {
        Desk d=desks.get(id);
        if (d==null) throw Problem.missing();
        if (d.seat(p)==0 || "ONLINE".equals(d.mode())) throw Problem.denied();
        return d;
    }
    @Scheduled(fixedDelay=120)
    public void tick() {
        long now=work.now.getAsLong();
        desks.forEach((id,d)->{
            d.tick(now);
            if (d.ended()>0 && now-d.ended()>15*60_000L) desks.remove(id,d);
        });
    }
}
