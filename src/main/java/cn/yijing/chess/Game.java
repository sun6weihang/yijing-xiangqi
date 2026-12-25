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
    private Result result;

    public Game(String fen) {
        board=Board.parse(fen);
        if (board.checked(-board.side())) throw new IllegalArgumentException("非行棋方处于被将军状态，局面无效");
        initial=board.fen();
        keys.add(board.key());
        result=adjudicate();
    }
    public String initial() { return initial; }
    public Board board() { return board; }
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
        result=adjudicate();
        return ply;
    }
    public void finish(int winner, String cause) {
        if (result!=null) throw new IllegalStateException("对局已经结束");
        if (!Set.of("RESIGN","TIMEOUT","DISCONNECT","AGREED").contains(cause)
                || (cause.equals("AGREED") != (winner==0))) throw new IllegalArgumentException("外部终局原因无效");
        result=new Result(winner,cause);
    }
    public void rewind(int count) {
        if (count<0 || count>size() || result!=null) throw new IllegalArgumentException("无法回退到该手");
        plies.subList(count,size()).clear();
        keys.subList(count+1,keys.size()).clear();
        board=Board.parse(at(count));
    }
    private Result adjudicate() {
        if (board.generate(new int[Board.CAPACITY])==0)
            return new Result(-board.side(),board.checked() ? "MATE" : "STALEMATE");
        if (board.insufficient()) return new Result(0,"MATERIAL");
        if (size()>=8 && board.quiet()>=8) {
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
            int effective=board.quiet()-Math.max(0,red-10)-Math.max(0,black-10);
            if (effective>=120) return new Result(0,"LIMIT");
        }
        return null;
    }
}
