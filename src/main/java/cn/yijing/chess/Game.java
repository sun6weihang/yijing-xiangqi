package cn.yijing.chess;

import java.util.*;

/**
 * A legal move is the only way to extend history. Real games, replay validation,
 * the benchmark and the room referee all call this object.
 */
public final class Game {
    public record Result(int winner, String reason) {
        public Result {
            if (winner < -1 || winner > 1) throw new IllegalArgumentException("胜方无效");
        }
    }
    public record Ply(int number, int side, String move, String notation, String fen,
                      boolean check, int captured, long elapsedMs) {}
    private Board board;
    private final String initial;
    private final List<Ply> plies = new ArrayList<>();
    private final List<String> keys = new ArrayList<>();
    private final boolean competition;
    private final List<Ruling> rulings=new ArrayList<>();
    public record Ruling(int period,int cursor,int offenderMoves,int responsible,String reason,
                         List<Integer> expected) {}
    private final List<Board> positions=new ArrayList<>();
    private Result result;

    public Game(String fen) { this(fen,true); }
    public Game(String fen,boolean competition) {
        this.competition=competition;
        board=Board.parse(fen);
        if (board.checked(-board.side())) throw new IllegalArgumentException("非行棋方处于被将军状态，局面无效");
        initial=board.fen();
        keys.add(board.key());
        positions.add(board.copy());
        rulings.add(null);
        result=adjudicate();
    }
    public boolean competition() { return competition; }
    public Ruling ruling() { return rulings.get(size()); }
    public String initial() { return initial; }
    public Board board() { return board; }
    public Board position(int ply) { return positions.get(ply).copy(); }
    public int size() { return plies.size(); }
    public Result result() { return result; }
    public List<Ply> history() { return List.copyOf(plies); }
    public String at(int plyCount) { return plyCount==0 ? initial : plies.get(plyCount-1).fen(); }

    public Ply play(String code, long elapsed) {
        if (result!=null) throw new IllegalStateException("对局已经结束");
        int m=Move.parse(code);
        if (!board.legal(m)) throw new IllegalArgumentException("该着法不合法");
        String label=Notation.text(board,m);
        int captured=board.at(Move.to(m)), side=board.side();
        board.advance(m);
        Ply ply=new Ply(size()+1,side,code,label,board.fen(),board.checked(),captured,Math.max(0,elapsed));
        plies.add(ply);
        keys.add(board.key());
        positions.add(board.copy());
        rulings.add(null);
        result=adjudicate();
        return ply;
    }
    public void finish(int winner, String cause) {
        if (result!=null) throw new IllegalStateException("对局已经结束");
        if (!Set.of("RESIGN","TIMEOUT","DISCONNECT","AGREED").contains(cause)
                || (cause.equals("AGREED") != (winner==0))) throw new IllegalArgumentException("外部终局原因无效");
        if ("AGREED".equals(cause) && competition && board.fullMove()<=25)
            throw new IllegalArgumentException("竞赛规则前 25 回合不能协议和棋");
        result=new Result(winner,cause);
    }
    public void rewind(int count) {
        if (count<0 || count>size() || result!=null) throw new IllegalArgumentException("无法回退到该手");
        plies.subList(count,size()).clear();
        keys.subList(count+1,keys.size()).clear();
        positions.subList(count+1,positions.size()).clear();
        rulings.subList(count+1,rulings.size()).clear();
        board=positions.get(count).copy();
    }
    private Result adjudicate() {
        if (board.generate(new int[Board.CAPACITY])==0)
            return new Result(-board.side(),board.checked() ? "MATE" : "STALEMATE");
        if (board.insufficient()) return new Result(0,"MATERIAL");
        if (competition && size()>=12 && board.quiet()>=12) {
            Result repetition=competitionRuling();
            if (repetition!=null) return repetition;
        } else if (!competition && size()>=8 && board.quiet()>=8) {
            // Compare board AND side to move. FEN counters never participate in repetition.
            int repeats=1, last=size();
            for (int i=last-2; i>=Math.max(0,last-board.quiet());i-=2) {
                if (!keys.get(i).equals(keys.get(last)) || ++repeats<3) continue;
                boolean redChecks=true, blackChecks=true;
                for (int j=i;j<last;j++) {
                    Ply ply=plies.get(j);
                    if (ply.side()==Board.RED) redChecks &= ply.check();
                    else blackChecks &= ply.check();
                }
                if (redChecks!=blackChecks) return new Result(redChecks ? Board.BLACK : Board.RED,"PERPETUAL");
                return new Result(0,"REPETITION");
            }
        }
        if (board.quiet()>=120) {
            int red=0,black=0;
            for (int i=size()-1;i>=Math.max(0,size()-board.quiet());i--) {
                Ply p=plies.get(i);
                if (p.check()) { if (p.side()>0) red++; else black++; }
            }
            // Automatic audit: both players must have completed 60 countable turns.
            int r=(board.quiet()+(board.side()==Board.BLACK ? 1 : 0))/2-Math.max(0,red-10);
            int b=(board.quiet()+(board.side()==Board.RED ? 1 : 0))/2-Math.max(0,black-10);
            if (Math.min(r,b)>=60) return new Result(0,"LIMIT");
        }
        return null;
    }
    /** Articles 4.3 and 23: three full cycles, then at most two rounds to change course. */
    private Result competitionRuling() {
        int n=size();
        Ruling prior=rulings.get(n-1);
        if (prior!=null) {
            Ply current=plies.get(n-1);
            int cursor=prior.cursor();
            int move=Move.parse(current.move());
            if (move!=prior.expected().get(cursor%prior.period())) {
                rulings.set(n,null);
                return null;
            }
            cursor++;
            int offenderMoves=prior.offenderMoves()+(prior.responsible()!=0
                    && current.side()==prior.responsible()?1:0);
            rulings.set(n,new Ruling(prior.period(),cursor,offenderMoves,prior.responsible(),
                    prior.reason(),prior.expected()));
            if (prior.responsible()!=0 && offenderMoves>=2)
                return new Result(-prior.responsible(),prior.reason());
            if (prior.responsible()==0 && cursor>=Math.min(4,prior.period()))
                return new Result(0,"REPETITION");
            return null;
        }
        // 23.2 counts the first move entering the cycle, unless it was a capture.
        // Compare the positions reached after each move of all three passes.
        for (int d=4;d*3<=Math.min(n,board.quiet());d+=2) {
            if (!keys.get(n).equals(keys.get(n-d))) continue;
            boolean triple=true;
            for (int i=n-3*d+1;i<=n-d;i++) {
                if (!keys.get(i).equals(keys.get(i+d))) { triple=false; break; }
            }
            if (!triple) continue;
            var decision=CycleJudge.classify(this,n-d,n);
            int offender=decision.side();
            String cause=decision.reason();
            if (cause.equals("PERPETUAL")) return new Result(-offender,cause);
            if (offender==0 && board.fullMove()<=25) {
                offender=Board.RED;
                cause="EARLY_REPEAT";
            }
            List<Integer> expected=new ArrayList<>();
            for(int i=n-d;i<n;i++) expected.add(Move.parse(plies.get(i).move()));
            rulings.set(n,new Ruling(d,0,0,offender,cause,List.copyOf(expected)));
            break;
        }
        return null;
    }
}
