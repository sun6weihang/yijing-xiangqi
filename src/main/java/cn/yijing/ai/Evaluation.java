package cn.yijing.ai;

import cn.yijing.chess.Board;
import static cn.yijing.chess.Board.*;

/** Values in centipawns, always relative to the side about to move. */
public final class Evaluation {
    private Evaluation() {}
    public static final int[] VALUE={0,15000,205,205,405,915,450,100};
    private static final int[][] TABLE=new int[15][90];
    static {
        for (int p=1;p<=7;p++) {
            for (int i=0;i<90;i++) {
                int x=i%9, y=i/9, center=4-Math.abs(4-x), mid=4-Math.min(4,Math.abs(4-y));
                int bonus=switch(p) {
                    case P -> y>=5 ? (9-y)*3+center : 75+12*center+(y>=1 ? 15 : -45);
                    case R -> 4*center+5*mid+(y==1 ? 30 : 0);
                    case N -> 8*center+10*mid-(x==0 || x==8 ? 24 : 0);
                    case C -> 4*center+3*mid+(y==7 ? 9 : 0);
                    case A,B -> x==4 ? 11 : 0;
                    case K -> (x==4 ? 15 : 0)-(9-y)*24;
                    default -> 0;
                };
                TABLE[7+p][i]=VALUE[p]+bonus;
                TABLE[7-p][89-i]=-TABLE[7+p][i];
            }
        }
    }
    public static int score(Board b) {
        int sum=0;
        for (int i=0;i<90;i++) {
            int p=b.at(i);
            if (p!=0) sum+=TABLE[7+p][i];
        }
        sum+=shelter(b,RED)-shelter(b,BLACK);
        return sum*b.side();
    }
    private static int shelter(Board b,int s) {
        int k=b.king(s), score=0;
        for (int i=k%9-1;i<=k%9+1;i++) {
            int p=b.at(k/9*9-9*s+i)*s;
            if (p==A || p==B) score+=13;
            if (p<0) score-=35;
        }
        for (int i=k-9*s;i>=0 && i<90;i-=9*s) {
            int p=b.at(i)*s;
            if (p==0) continue;
            if (p>0) score+=9;
            if (p==-R || p==-C) score-=22;
            break;
        }
        return score;
    }
}
