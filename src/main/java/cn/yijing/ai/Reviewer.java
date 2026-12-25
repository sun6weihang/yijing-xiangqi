package cn.yijing.ai;

import cn.yijing.chess.Board;
import cn.yijing.chess.Move;
import cn.yijing.chess.Notation;
import java.util.*;

import static cn.yijing.ai.Engine.*;
import static cn.yijing.chess.Board.*;

/** Fixed horizon and deterministic tie-breaking are independent of playing strength and CPU speed. */
public final class Reviewer {
    private Reviewer() {}
    public record Review(int score,String grade,int loss,String bestMove,String bestNotation,
                         int bestValue,int value,String reply,String comment) {}
    public record Line(String move,int value,int response) {}

    public static int score(int loss) { return (int)Math.round(100*StrictMath.exp(-loss/190.0)); }
    public static String grade(int s) {
        return s>=95 ? "妙手" : s>=88 ? "好棋" : s>=75 ? "正着" : s>=60 ? "疑问手" : s>=40 ? "失误" : "败着";
    }
    public static Review review(Board source,String code) {
        Board b=source.copy();
        int target=Move.parse(code);
        int[] list=new int[CAPACITY];
        int n=b.generate(list);
        var e=new Engine(Long.MAX_VALUE,2,false,Set.of());
        Line best=null, played=null;
        for (int i=0;i<n;i++) {
            int move=list[i], taken=b.push(move);
            int value=-e.search(b,1,-INF,INF,1);
            var line=new Line(Move.text(move),value,e.principal(1));
            b.pop(move,taken);
            if (best==null || value>best.value()) best=line;
            if (move==target) played=line;
        }
        if (played==null) throw new IllegalArgumentException("无法评审非法着法");
        int loss=best.value()-played.value();
        int score=score(loss);
        String bestText=Notation.text(b,Move.parse(best.move()));
        String current=Notation.text(b,target);
        int p=b.at(Move.from(target)), captured=b.at(Move.to(target));
        boolean evasion=b.checked();
        b.advance(target);
        int r=played.response();
        String reply=r==0 ? "" : Notation.text(b,r);
        int risk=r==0 ? 0 : b.at(Move.to(r));
        String action=current+(captured!=0 ? "吃掉对方的"+name(captured)
                : evasion ? "解除了将军" : intent(p,target));
        String comment;
        if (r==0 && b.generate(new int[CAPACITY])==0) {
            comment=current+(b.checked() ? "将军，对方已经无路应将，直接绝杀。" : "封住最后的出路，对方无子可动，构成困毙。");
        } else if (r==0) {
            comment=current+"后双方只剩防守子力，无法继续进攻，局面判和。";
        } else {
            String next;
            if (risk!=0) next="对方可走"+reply+"吃"+name(risk)+(score<60 ? "，有丢子损失" : "");
            else if (b.checked()) next="形成将军，对方可用"+reply+"应将";
            else next="对方可应"+reply;
            String advice=loss==0 ? "这步与最佳着法等值" : "改走"+bestText+"可少损失"+loss+"分值";
            comment=action+"。"+next+"。"+advice+"。";
        }
        return new Review(score,grade(score),loss,best.move(),bestText,best.value(),played.value(),reply,comment);
    }
    private static String intent(int p,int move) {
        int from=Move.from(move),to=Move.to(move),s=Integer.signum(p);
        if (Math.abs(p)==P && !crossed(from/9,s) && crossed(to/9,s)) return "渡过河界，增加了横走的选择";
        if (to%9==4 && from%9!=4) return "把"+name(p)+"调至中路";
        if (to/9==from/9) return "把"+name(p)+"横移至"+Move.square(to);
        return (from/9-to/9)*s>0 ? "将"+name(p)+"推进到"+Move.square(to) : "将"+name(p)+"退至"+Move.square(to);
    }
}
