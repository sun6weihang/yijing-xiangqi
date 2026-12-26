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
        // Four consecutive cannon/horse trades are possible at the initial position.
        // Stop only after allowing both sides to recapture in that sequence.
        var e=new Engine(Long.MAX_VALUE,6,false,Set.of());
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
        String action=current+"，"+(captured!=0 ? "吃掉对方的"+name(captured)
                : evasion ? "解除了将军" : intent(p,target,b));
        String comment;
        if (r==0 && b.generate(new int[CAPACITY])==0) {
            comment=current+(b.checked() ? "将军，对方已经无路应将，直接绝杀。" : "封住最后的出路，对方无子可动，构成困毙。");
        } else if (r==0) {
            comment=current+"后双方只剩防守子力，无法继续进攻，局面判和。";
        } else {
            String next;
            if (played.value()==-MATE+2) {
                int taken=b.push(r);
                next="对方可用"+reply+(b.checked() ? "直接绝杀" : "造成困毙");
                b.pop(r,taken);
            } else if (risk!=0) {
                int attacker=b.at(Move.from(r));
                String back=recapture(b,r);
                next="对方可"+reply+"吃"+name(risk);
                if (!back.isEmpty()) {
                    next+="，可用"+back+"回吃"+name(attacker);
                    if (score<60 && Math.abs(risk)!=K && Evaluation.VALUE[Math.abs(risk)]>Evaluation.VALUE[Math.abs(attacker)])
                        next+="，仍有丢子损失";
                } else if (score<60) next+="，注意丢子";
            }
            else if (b.checked()) next="形成将军，对方可用"+reply+"应将";
            else {
                String effect=effect(source,b,target,list,n);
                next=(effect.isEmpty() ? "" : effect+"，")+"对方可应"+reply;
            }
            String advice=loss==0 ? (bestText.equals(current) ? "本手为推荐走法" : "也可考虑等值的"+bestText)
                    : "改走"+bestText+"，估值可提高"+loss+"点";
            if (loss>0 && best.value()==MATE-1) {
                Board win=source.copy();
                win.advance(Move.parse(best.move()));
                advice="改走"+bestText+"可直接"+(win.checked() ? "绝杀" : "困毙对方");
            }
            comment=action+"。"+next+"。"+advice+"。";
        }
        return new Review(score,grade(score),loss,best.move(),bestText,best.value(),played.value(),reply,comment);
    }
    // Compare the same side's legal targets before the move and immediately after it.
    // This describes a threat in the current diagram, never a guaranteed future gain.
    private static String effect(Board before,Board after,int move,int[] legal,int count) {
        Board next=after.forTurn(before.side());
        int[] moves=new int[CAPACITY];
        int n=next.generate(moves);
        int from=Move.from(move),to=Move.to(move),prior=0,now=0,threat=-1;
        boolean[] attacked=new boolean[90];
        for (int i=0;i<count;i++) {
            int m=legal[i];
            if (Move.from(m)==from) prior++;
            if (before.at(Move.to(m))!=0) attacked[Move.to(m)]=true;
        }
        for (int i=0;i<n;i++) {
            int m=moves[i],sq=Move.to(m);
            if (Move.from(m)==to) now++;
            if (next.at(sq)==0 || attacked[sq]) continue;
            if (threat<0 || Evaluation.VALUE[Math.abs(next.at(sq))]>Evaluation.VALUE[Math.abs(next.at(threat))])
                threat=sq;
        }
        if (threat>=0) return "开始威胁"+Move.square(threat)+"的"+name(next.at(threat));
        // In check the original move count measures evasions, not ordinary mobility.
        if (before.checked() || prior==now || Math.abs(next.at(to))==P) return "";
        return "该子的可选落点由"+prior+"个变为"+now+"个";
    }
    private static String recapture(Board b,int reply) {
        int captured=b.push(reply);
        try {
            int[] list=new int[CAPACITY];
            int n=b.generate(list,true), best=0, cost=Integer.MAX_VALUE;
            for (int i=0;i<n;i++) if (Move.to(list[i])==Move.to(reply)) {
                int value=Evaluation.VALUE[Math.abs(b.at(Move.from(list[i])))];
                if (value<cost) { best=list[i]; cost=value; }
            }
            return best==0 ? "" : Notation.text(b,best);
        } finally { b.pop(reply,captured); }
    }
    private static String intent(int p,int move,Board after) {
        int from=Move.from(move),to=Move.to(move),s=Integer.signum(p);
        int kind=Math.abs(p),x=to%9,y=to/9;
        if (kind==P) {
            if (!crossed(from/9,s) && crossed(y,s)) return "过河后可以横走";
            if (y==from/9) return "横移过河"+name(p)+"，占住"+Move.square(to);
            if (crossed(y,s)) return "向对方底线推进，落在"+Move.square(to);
            return (x==0 || x==8 ? "沿边线" : x==4 ? "从中路" : "向河界")+"推进一步";
        }
        if (kind==C && x==4 && from%9!=4) return "调炮占据中线";
        if (kind==N && (from/9==0 || from/9==9) && after.at(from%9==1 ? from-1 : from%9==7 ? from+1 : from)==s*R)
            return "出马为底车让出横行通道";
        if (kind==R && !crossed(from/9,s) && crossed(y,s)) return "过河进入对方阵地";
        if (kind==A || kind==B) return x==4 ? "把"+name(p)+"补到中路" : "将"+name(p)+"调到"+Move.square(to);
        if (kind==K) return "将帅移至"+Move.square(to)+"重新布防";
        if (y==from/9) return "横调"+name(p)+"至"+Move.square(to);
        return (from/9-y)*s>0 ? "向前调"+name(p)+"至"+Move.square(to) : "撤"+name(p)+"至"+Move.square(to);
    }
}
