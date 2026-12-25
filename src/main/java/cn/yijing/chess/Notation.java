package cn.yijing.chess;

import java.util.ArrayList;
import java.util.List;
import static cn.yijing.chess.Board.*;

/** Write the move from the perspective of the player about to move. */
public final class Notation {
    private Notation() {}
    private static String num(int s,int n) {
        return String.valueOf((s==RED ? "〇一二三四五六七八九" : "０１２３４５６７８９").charAt(n));
    }
    private static String file(int s,int x) { return num(s,s==RED ? 9-x : x+1); }
    public static String text(Board b,int move) {
        int from=Move.from(move), to=Move.to(move), s=b.side(), p=b.at(from), type=Math.abs(p);
        int x=from%9, y=from/9, dx=to%9, dy=to/9;
        String prefix=Board.name(p)+file(s,x);
        if (type==N || type==R || type==P || type==C) {
            List<Integer> same=new ArrayList<>();
            for (int row=0;row<10;row++) {
                int i=(s==RED ? row : 9-row)*9+x;
                if (b.at(i)==p) same.add(i);
            }
            if (same.size()>1) {
                int index=same.indexOf(from);
                String which=index==0 ? "前" : index==same.size()-1 ? "后"
                        : same.size()==3 ? "中" : num(s,index+1);
                boolean otherFile=false;
                if (type==P) {
                    for (int col=0;col<9;col++) {
                        if (col==x) continue;
                        int n=0;
                        for (int row=0; row<10;row++) if (b.at(row*9+col)==p) n++;
                        if (n>1) otherFile=true;
                    }
                }
                prefix=which+(otherFile ? file(s,x) : Board.name(p));
            }
        }
        if (dy==y) return prefix+"平"+file(s,dx);
        return prefix+((y-dy)*s>0 ? "进" : "退")+(x==dx ? num(s,Math.abs(y-dy)) : file(s,dx));
    }
}
