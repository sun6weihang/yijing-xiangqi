package cn.yijing.chess;

import java.util.HashSet;
import java.util.List;
import java.util.Set;
import static cn.yijing.chess.Board.*;

/** Classifies the forcing moves of a completed cycle. No search engine scores or time limits. */
final class CycleJudge {
    private CycleJudge() {}
    record Decision(int side,String reason) {}
    private enum Attack { CHECK, MATE_THREAT, CHASE, IDLE }
    // Exchange categories only. A horse and cannon are peers, unlike a positional AI evaluation.
    private static final int[] VALUE={0,10000,10,10,100,1000,100,1};

    static Decision classify(Game game,int start,int end) {
        List<Game.Ply> history=game.history();
        var red=pressure(game,history,start,end,RED);
        var black=pressure(game,history,start,end,BLACK);
        if (red.equals("PERPETUAL")!=black.equals("PERPETUAL"))
            return red.equals("PERPETUAL") ? new Decision(RED,red) : new Decision(BLACK,black);
        if (red.isEmpty()!=black.isEmpty())
            return red.isEmpty() ? new Decision(BLACK,black) : new Decision(RED,red);
        return new Decision(0,"REPETITION");
    }

    private static String pressure(Game game,List<Game.Ply> history,int start,int end,int side) {
        Set<Attack> kinds=new HashSet<>();
        for (int i=start;i<end;i++) {
            Game.Ply p=history.get(i);
            if (p.side()!=side) continue;
            Attack kind=p.check() ? Attack.CHECK :
                    classifyMove(game.position(i),game.position(i+1),Move.parse(p.move()),side);
            if (kind==Attack.IDLE) return "";
            kinds.add(kind);
        }
        if (kinds.size()>1) return "MIXED_ATTACK";
        if (kinds.contains(Attack.CHECK)) return "PERPETUAL";
        return kinds.contains(Attack.MATE_THREAT) ? "MATE_THREAT" : "CHASE";
    }

    private static Attack classifyMove(Board before,Board after,int move,int side) {
        int moved=Move.to(move);
        if (Math.abs(after.at(moved))==K && before.checked()) return Attack.IDLE;
        // What can the mover do next if the other side ignores the threat?
        Board next=after.forTurn(side);
        if (canMateInOne(next)) return Attack.MATE_THREAT;
        int[] captures=new int[CAPACITY];
        int n=next.generate(captures,true);
        for (int i=0;i<n;i++) {
            int capture=captures[i], from=Move.from(capture), target=Move.to(capture);
            int attacker=Math.abs(next.at(from)), victim=Math.abs(next.at(target));
            if (attacker==K || attacker==P) continue;
            if (victim==P && !crossed(target/9,-side)) continue;
            // Ignore an unrelated threat which already existed before this move.
            if (from!=moved && before.legal(capture) && winsExchange(before,capture)) continue;
            if (attacker==victim && after.legal(Move.of(target,from))) continue;
            if (winsExchange(next,capture)) return Attack.CHASE;
        }
        return Attack.IDLE;
    }

    private static boolean canMateInOne(Board b) {
        int[] moves=new int[CAPACITY], replies=new int[CAPACITY];
        int n=b.generate(moves);
        for (int i=0;i<n;i++) {
            int m=moves[i], taken=b.push(m);
            boolean mate=b.checked() && b.generate(replies)==0;
            b.pop(m,taken);
            if (mate) return true;
        }
        return false;
    }

    private static boolean winsExchange(Board b,int capture) {
        // A defender cannot capture its own piece. First perform the hypothetical
        // capture, then generate legal replies on that square, including pinned defenders.
        int taken=b.push(capture);
        try {
            int target=Move.to(capture);
            return !canMateInOne(b) && VALUE[Math.abs(taken)]>recaptureGain(b,target);
        } finally { b.pop(capture,taken); }
    }

    /** Each branch removes a piece. A player can always decline to recapture. */
    private static int recaptureGain(Board b,int square) {
        int[] moves=new int[CAPACITY];
        int n=b.generate(moves,true), gain=0, value=VALUE[Math.abs(b.at(square))];
        for (int i=0;i<n;i++) {
            int m=moves[i];
            if (Move.to(m)!=square) continue;
            int taken=b.push(m);
            gain=Math.max(gain,value-recaptureGain(b,square));
            b.pop(m,taken);
            if (gain==value) break;
        }
        return gain;
    }
}
