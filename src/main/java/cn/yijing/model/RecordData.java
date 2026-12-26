package cn.yijing.model;

import cn.yijing.ai.Reviewer.Review;
import cn.yijing.chess.Game;
import java.util.*;

/** Versioned payload used both for a live snapshot and for a replayable archived game. */
public record RecordData(int version,String id,String mode,String rules,Player red,Player black,String level,
                         long initialMs,long createdAt,long endedAt,String initialFen,String fen,
                         List<Game.Ply> steps,List<Feedback> reviews,Game.Result result,Report report) {
    // Older version-1 records predate the selector and always used practice rules.
    public RecordData {
        if (version==1 && rules==null) rules="CASUAL";
    }
    public record Feedback(int number,String status,Review review) {}
    public record Stats(int count,double average,int mistakes) {}
    public record Report(Stats red,Stats black,List<Integer> worst,int degraded,int pending) {}

    public static Report summarize(List<Game.Ply> steps,List<Feedback> reviews) {
        int[] sums={0,0}, count={0,0}, errors={0,0};
        int degraded=0,pending=0;
        List<Feedback> done=new ArrayList<>();
        for (Feedback f:reviews) {
            if (f.status().equals("PENDING")) { pending++; continue; }
            if (f.review()==null) { degraded++; continue; }
            done.add(f);
            int s=steps.get(f.number()-1).side()>0 ? 0 : 1;
            int score=f.review().score();
            count[s]++; sums[s]+=score;
            if (score<60) errors[s]++;
        }
        Stats[] sides=new Stats[2];
        for (int i=0;i<2;i++) sides[i]=new Stats(count[i],count[i]==0 ? 0 : Math.round(10.0*sums[i]/count[i])/10.0,errors[i]);
        done.sort(Comparator.comparingInt(f->f.review().score()));
        return new Report(sides[0],sides[1],done.stream().limit(3).map(Feedback::number).toList(),degraded,pending);
    }
    public boolean participant(String userId) {
        return red.id().equals(userId) || black.id().equals(userId);
    }
}
