package cn.yijing.ai;

import cn.yijing.chess.Board;
import cn.yijing.chess.Move;

import java.util.*;
import java.util.concurrent.ThreadLocalRandom;

import static cn.yijing.ai.Evaluation.VALUE;

/** Iterative deepening with a legal fallback and a private transposition table per search. */
public final class Engine {
    public static final int MATE=30000, INF=32000;
    private static final int SLOTS=1<<15;
    private static final long[][] RANDOM=new long[90][15];
    static {
        var r=new SplittableRandom(30465);
        for (long[] row : RANDOM) for (int i=0;i<row.length;i++) row[i]=r.nextLong();
    }
    public enum Level { EASY, NORMAL, HARD }
    public record Choice(String move,int value,int depth,long nodes,long elapsedMs) {}
    private static final class Deadline extends RuntimeException {
        private Deadline() { super(null,null,false,false); }
    }
    private static final Deadline DEADLINE=new Deadline();
    private final int[][] moves=new int[32][Board.CAPACITY], order=new int[32][Board.CAPACITY];
    private final int[] killers=new int[32], pv=new int[32];
    private final long[] path=new long[32];
    private final long[] hashes;
    private final int[] depths, values, flags, bestMoves;
    private final Set<Long> prior;
    private final long end;
    private final int extensions;
    private int[] rootMoves;
    private long nodes;

    Engine(long end,int extensions,boolean cache,Set<Long> prior) {
        this.end=end; this.extensions=extensions; this.prior=prior;
        int capacity=cache ? SLOTS : 0;
        hashes=new long[capacity]; depths=new int[capacity]; values=new int[capacity];
        flags=new int[capacity]; bestMoves=new int[capacity];
    }
    private static long hash(Board b) {
        long h=b.side();
        for (int i=0;i<90;i++) if (b.at(i)!=0) h^=RANDOM[i][b.at(i)+7];
        return h;
    }
    public static Choice choose(Board source,Level level,long budgetMs) {
        return choose(source,level,budgetMs,List.of());
    }
    public static Choice choose(Board source,Level level,long budgetMs,List<String> earlier) {
        long start=System.nanoTime();
        Board b=source.copy();
        int[] root=new int[Board.CAPACITY];
        int count=b.generate(root);
        if (count==0) throw new IllegalArgumentException("该局面没有合法着法");
        count=Opening.select(b,level,root,count);
        int chosen=root[0], value=Evaluation.score(b), depth=0;
        long nodes=0;
        long budget=Math.min(Math.max(0,budgetMs-8),switch(level) {
            case EASY -> 30; case NORMAL -> 240; case HARD -> 850;
        });
        if (budget>0 && level==Level.EASY) {
            // A novice sometimes overlooks captures and never searches an opponent's reply.
            var rng=ThreadLocalRandom.current();
            chosen=root[rng.nextInt(count)];
            if (rng.nextInt(100)<35) {
                int best=-INF;
                for (int i=0;i<count;i++) {
                    int m=root[i],taken=b.push(m);
                    int score=-Evaluation.score(b)+rng.nextInt(151);
                    b.pop(m,taken);
                    if (score>best) { best=score; chosen=m; }
                }
            }
            int taken=b.push(chosen);
            value=-Evaluation.score(b);
            b.pop(chosen,taken);
            depth=1; nodes=count;
        } else if (budget>0) {
            Set<Long> prior=new HashSet<>();
            for (String fen:earlier) prior.add(hash(Board.parse(fen)));
            Engine e=new Engine(start+budget*1_000_000L,level==Level.NORMAL ? 2 : 5,true,prior);
            e.rootMoves=Arrays.copyOf(root,count);
            int max=level==Level.NORMAL ? 3 : 12;
            try {
                for (int d=1;d<=max;d++) {
                    int score=e.search(b,d,-INF,INF,0);
                    if (e.pv[0]!=0) {
                        chosen=e.pv[0]; value=score; depth=d;
                    }
                    if (Math.abs(score)>MATE-64 || System.nanoTime()>=e.end) break;
                }
            } catch (Deadline done) {
                // b is a private disposable copy. Only completed depths may replace the fallback.
            }
            nodes=e.nodes;
        }
        return new Choice(Move.text(chosen),value,depth,nodes,(System.nanoTime()-start)/1_000_000);
    }
    private void tick() {
        if (((++nodes)&63)==0 && (System.nanoTime()>=end || Thread.currentThread().isInterrupted()))
            throw DEADLINE;
    }
    private void order(Board b,int ply,int n,int hint) {
        int[] list=moves[ply], weights=order[ply];
        for (int i=0;i<n;i++) {
            int m=list[i],target=Math.abs(b.at(Move.to(m)));
            int value=m==hint ? 100000 : target!=0 ? 20000+VALUE[target]*16-Math.abs(VALUE[Math.abs(b.at(Move.from(m)))])
                    : m==killers[ply] ? 1000 : 0;
            int j=i;
            while (j>0 && weights[j-1]<value) {
                weights[j]=weights[j-1]; list[j]=list[j-1]; j--;
            }
            list[j]=m; weights[j]=value;
        }
    }
    int principal(int ply) { return pv[ply]; }
    int search(Board b,int depth,int alpha,int beta,int ply) {
        tick();
        pv[ply]=0;
        if (b.insufficient()) return 0;
        if (depth<=0) return tactical(b,alpha,beta,ply,extensions);
        long h=hash(b);
        if (ply>0 && prior.contains(h)) return 0;
        for (int i=ply-2;i>=0;i-=2) if (path[i]==h) return 0;
        path[ply]=h;
        int slot=(int)h & (SLOTS-1), hint=0;
        if (hashes.length>0 && hashes[slot]==h) {
            hint=bestMoves[slot];
            if (ply>0 && depths[slot]>=depth) {
                int v=values[slot];
                if (flags[slot]==0 || (flags[slot]<0 && v<=alpha) || (flags[slot]>0 && v>=beta)) {
                    pv[ply]=hint;
                    return v;
                }
            }
        }
        int[] list=moves[ply];
        int n;
        if (ply==0 && rootMoves!=null) {
            n=rootMoves.length;
            System.arraycopy(rootMoves,0,list,0,n);
        } else n=b.generate(list);
        if (n==0) return -MATE+ply;
        order(b,ply,n,hint);
        int initial=alpha,best=-INF;
        for (int i=0;i<n;i++) {
            int m=list[i], taken=b.push(m);
            int score=-search(b,depth-1,-beta,-alpha,ply+1);
            b.pop(m,taken);
            if (score>best) { best=score; pv[ply]=m; }
            if (best>alpha) alpha=best;
            if (alpha>=beta) {
                if (taken==0) killers[ply]=m;
                break;
            }
        }
        if (hashes.length>0 && Math.abs(best)<MATE-64) {
            hashes[slot]=h; depths[slot]=depth; values[slot]=best;
            flags[slot]=best<=initial ? -1 : best>=beta ? 1 : 0;
            bestMoves[slot]=pv[ply];
        }
        return best;
    }
    private int tactical(Board b,int alpha,int beta,int ply,int left) {
        tick();
        boolean check=b.checked();
        if (left==0) {
            if (check && b.generate(moves[ply])==0) return -MATE+ply;
            return Evaluation.score(b);
        }
        int best=check ? -INF : Evaluation.score(b);
        if (best>=beta) return best;
        if (best>alpha) alpha=best;
        int[] list=moves[ply];
        int n=b.generate(list,!check);
        if (n==0 && (check || b.generate(list)==0)) return -MATE+ply;
        order(b,ply,n,0);
        for (int i=0;i<n;i++) {
            int m=list[i],taken=b.push(m);
            int score=-tactical(b,-beta,-alpha,ply+1,left-1);
            b.pop(m,taken);
            if (score>best) best=score;
            if (best>alpha) alpha=best;
            if (alpha>=beta) break;
        }
        return best;
    }
}
