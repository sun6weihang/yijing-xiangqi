package cn.yijing.play;

import cn.yijing.ai.Engine;
import cn.yijing.chess.*;
import cn.yijing.model.*;
import cn.yijing.store.Platform;
import org.junit.jupiter.api.Test;
import java.util.*;
import java.util.concurrent.atomic.AtomicLong;
import static org.junit.jupiter.api.Assertions.*;

class DeskTest {
    final Player a=new Player("a","甲","USER"), b=new Player("b","乙","USER");
    final AtomicLong now=new AtomicLong(100000);
    final List<RecordData> saved=new ArrayList<>();
    final List<Runnable> calls=new ArrayList<>();
    Work work=new Work(calls::add,Runnable::run,true,(d,pending)->saved.add(d),now::get);
    Desk desk(String mode,long length) {
        return new Desk(mode,a,mode.equals("AI") ? Player.computer(Engine.Level.EASY) : b,
                Engine.Level.EASY,length,Board.START,work);
    }
    @Test void timeForEachSeatAndTimeout() {
        var d=desk("ONLINE",30000);
        now.addAndGet(2000);
        d.move(a,"a3a4",1);
        assertEquals(28000,d.view(a).clock().red());
        now.addAndGet(10000);
        assertEquals(20000,d.view(a).clock().black());
        now.addAndGet(20000);
        assertEquals(new Game.Result(1,"TIMEOUT"),d.view(a).game().result());
        assertEquals(0,d.view(b).clock().black());
        assertEquals(1,saved.size());
        Platform.verify(saved.get(0));
    }
    @Test void reconnectAfter20Seconds() {
        var d=desk("ONLINE",180000);
        d.move(a,"b0c2",1);
        d.connected(b,false);
        now.addAndGet(20000); d.connected(b,true);
        var v=d.view(b);
        assertEquals(160000,v.clock().black());
        assertEquals(0,v.clock().blackOffline());
        assertEquals(-1,v.side());
        assertEquals(v.game().fen(),d.view(a).game().fen());
        d.move(b,"h9g7",2);
    }
    @Test void disconnectDeadlineAndEarlyClock() {
        var d=desk("ONLINE",180000);
        d.connected(b,false);
        now.addAndGet(59999);
        assertNull(d.view(a).game().result());
        now.addAndGet(2);
        d.connected(b,true);
        assertEquals(new Game.Result(1,"DISCONNECT"),d.view(a).game().result());
        var shortGame=desk("ONLINE",30000);
        shortGame.connected(b,false);
        now.addAndGet(70000);
        assertEquals(new Game.Result(-1,"TIMEOUT"),shortGame.view(a).game().result());
    }
    @Test void wrongTurnSequenceAndObserver() {
        var d=desk("ONLINE",30000);
        assertEquals("TURN",assertThrows(Problem.class,()->d.move(b,"h9g7",1)).code);
        assertEquals("BAD_SEQ",assertThrows(Problem.class,()->d.move(a,"b0c2",2)).code);
        assertThrows(Problem.class,()->d.move(Player.local(),"b0c2",1));
        for(int k=0;k<50;k++) assertThrows(Problem.class,()->d.move(a,"f9e6",1));
        assertEquals(Board.START,d.view(a).game().fen());
        d.move(a,"b0c2",1);
        assertThrows(Problem.class,()->d.move(b,"h9g7",1));
        assertThrows(Problem.class,()->d.action(a,"UNDO"));
        assertEquals(1,d.view(b).game().steps().size());
    }
    @Test void lateComputerAfterUndoDoesNothing() {
        var d=desk("AI",300000);
        d.move(a,"h2e2",1);
        assertTrue(d.view(a).thinking());
        d.action(a,"UNDO");
        calls.get(0).run();
        assertEquals(Board.START,d.view(a).game().fen());
        assertTrue(d.view(a).game().reviews().isEmpty());
        d.move(a,"a3a4",1); calls.get(1).run();
        assertEquals(2,d.view(a).game().steps().size());
        d.action(a,"UNDO");
        assertEquals(Board.START,d.view(a).game().fen());
    }
    @Test void degradedReviewDoesNotBlockResignation() {
        work=new Work(Runnable::run,Runnable::run,false,(d,w)->saved.add(d),now::get);
        var d=desk("LOCAL",600000);
        d.move(a,"h2e2",1); d.action(a,"RESIGN");
        assertEquals(1,saved.get(0).report().degraded());
        assertEquals("RESIGN",saved.get(0).result().reason());
        Platform.verify(saved.get(0));
    }
    @Test void onDiskFallbackIsReplacedAfterDelayedReview() {
        work=new Work(Runnable::run,calls::add,true,(d,w)->saved.add(d),now::get);
        var d=desk("LOCAL",600000);
        d.move(a,"h2e2",1); d.action(a,"DRAW");
        assertEquals(1,saved.get(0).report().degraded());
        calls.get(0).run();
        assertEquals(1,saved.get(1).report().red().count());
        assertEquals(0,saved.get(1).report().degraded());
        Platform.verify(saved.get(1));
    }
    @Test void offerAndDeclineDraw() {
        var d=desk("ONLINE",600000);
        d.action(a,"DRAW"); d.action(b,"DECLINE");
        assertEquals(0,d.view(a).drawOffer());
        d.action(b,"DRAW"); d.action(a,"DRAW");
        assertEquals(new Game.Result(0,"AGREED"),saved.get(0).result());
    }
}
