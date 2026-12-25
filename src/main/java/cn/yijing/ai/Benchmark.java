package cn.yijing.ai;

import cn.yijing.chess.Board;
import cn.yijing.chess.Game;
import java.util.*;

/** Repeatable random opponent, alternating seats. The real time limit remains enabled. */
public final class Benchmark {
    public static void main(String[] args) {
        var level=args.length>1 ? Engine.Level.valueOf(args[1]) : Engine.Level.HARD;
        int budget=args.length>2 ? Integer.parseInt(args[2]) : 120;
        int games=args.length>3 ? Integer.parseInt(args[3]) : 20;
        int wins=0, losses=0, calls=0;
        long maxMs=0;
        for (int i=0;i<games;i++) {
            var random=new Random(20201225L+i);
            int side=(i%2==0 ? Board.RED : Board.BLACK);
            Game g=new Game(Board.START);
            var prior=new ArrayList<String>();
            while (g.result()==null && g.size()<300) {
                String move;
                long elapsed=0;
                if (g.board().side()==side) {
                    long start=System.nanoTime();
                    var answer=Engine.choose(g.board(),level,budget,prior);
                    elapsed=(System.nanoTime()-start)/1_000_000;
                    maxMs=Math.max(elapsed,maxMs);
                    calls++;
                    move=answer.move();
                } else {
                    var options=g.board().moves();
                    move=options.get(random.nextInt(options.size()));
                }
                if (g.board().quiet()==0) prior.clear();
                prior.add(g.board().fen());
                g.play(move,elapsed);
            }
            int winner=g.result()==null ? 0 : g.result().winner();
            if (side==winner) wins++;
            if (-side==winner) losses++;
            System.out.printf("game=%02d side=%2d result=%s plies=%d wins=%d maxMs=%d%n",
                    i+1,side,g.result(),g.size(),wins,maxMs);
        }
        System.out.printf("level=%s budget=%d games=%d wins=%d losses=%d draws=%d legalCalls=%d maxMs=%d%n",
                level,budget,games,wins,losses,games-wins-losses,calls,maxMs);
        if (wins*10<games*9 || maxMs>1200) throw new IllegalStateException("Benchmark threshold missed");
    }
}
