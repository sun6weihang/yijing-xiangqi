package cn.yijing.play;

import java.util.ArrayList;
import java.util.List;
import static cn.yijing.chess.Board.*;

/** Server clock. A disconnect does not pause the active player's remaining time. */
public final class ClockPair {
    public static final long GRACE=60_000;
    public record Times(long red,long black,long redOffline,long blackOffline,long serverTime) {}
    public record Expiry(int loser,String reason,long at) {}
    private final List<long[]> snapshots=new ArrayList<>();
    private final long[] offline={0,0};
    private long began;
    private int active;
    public ClockPair(long duration,int side,long now) {
        snapshots.add(new long[]{duration,duration});
        active=side; began=now;
    }
    private static int index(int side) { return side==RED ? 0 : 1; }
    private long[] last() { return snapshots.get(snapshots.size()-1); }
    public long spent(long now) { return Math.max(0,now-began); }
    public long remaining(int side,long now) {
        return Math.max(0,last()[index(side)]-(active==side ? spent(now) : 0));
    }
    public void switchSide(long now) {
        long[] after=last().clone();
        after[index(active)]=remaining(active,now);
        snapshots.add(after);
        active=-active;
        began=now;
    }
    public void rewind(int ply,int side,long now) {
        snapshots.subList(ply+1,snapshots.size()).clear();
        active=side; began=now;
    }
    public void connected(int side,boolean isOnline,long now) {
        if (isOnline) offline[index(side)]=0;
        else if (offline[index(side)]==0) offline[index(side)]=now;
    }
    public Expiry expiry(long now) {
        long at=began+last()[index(active)];
        int loser=active;
        String reason="TIMEOUT";
        for (int i=0;i<2;i++) {
            long due=offline[i]+GRACE;
            if (offline[i]>0 && due<at) {
                at=due; loser=i==0 ? RED : BLACK; reason="DISCONNECT";
            }
        }
        return now>=at ? new Expiry(loser,reason,at) : null;
    }
    public Times times(long now) {
        return new Times(remaining(RED,now),remaining(BLACK,now),offline[0],offline[1],now);
    }
}
