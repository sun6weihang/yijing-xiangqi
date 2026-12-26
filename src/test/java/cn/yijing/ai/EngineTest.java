package cn.yijing.ai;

import cn.yijing.chess.*;
import java.util.List;
import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.*;
import static org.junit.jupiter.api.Assertions.*;

class EngineTest {
    @Test void repeatedCallsMeetBudget() {
        Board b=Board.parse(Board.START);
        for (int i=0;i<20;i++) {
            long start=System.nanoTime();
            var move=Engine.choose(b,Engine.Level.HARD,60);
            assertTrue((System.nanoTime()-start)/1e6 < 1200);
            assertTrue(b.legal(Move.parse(move.move())));
            assertEquals(Board.START,b.fen());
            b.play(Move.parse(move.move()));
            b=Board.parse(Board.START);
        }
    }
    @ParameterizedTest @EnumSource(Engine.Level.class) void emptyBudget(Engine.Level level) {
        Board b=Board.parse(Board.START);
        var c=Engine.choose(b,level,0);
        assertTrue(b.legal(Move.parse(c.move())));
        assertEquals(0,c.depth());
    }
    @Test void firstMoveMate() {
        Board b=Board.parse("4k4/3R2R2/9/9/9/9/9/9/9/5K3 w");
        var c=Engine.choose(b,Engine.Level.HARD,200);
        b.play(Move.parse(c.move()));
        assertTrue(b.moves().isEmpty());
    }
    @Test void deterministicReview() {
        Board b=Board.parse(Board.START);
        var first=Reviewer.review(b,"h2e2");
        for (int i=0;i<20;i++) {
            long start=System.nanoTime();
            var r=Reviewer.review(b,"h2e2");
            assertTrue((System.nanoTime()-start)/1e6 < 3000);
            assertEquals(first,r);
        }
        assertEquals(Board.START,b.fen());
    }
    @Test void blunderIsExplained() {
        var b=Board.parse("3k5/9/9/9/1r7/9/9/9/9/R3K4 w");
        var r=Reviewer.review(b,"a0a5");
        assertTrue(r.score()<60,r.toString());
        assertTrue(r.comment().contains("丢子"),r.toString());
        assertTrue(r.comment().contains("吃车"),r.toString());
    }
    @Test void openingPawnIsNotAMaterialBlunder() {
        Board b=Board.parse(Board.START);
        for (String code:List.of("a3a4","c3c4","e3e4","g3g4","i3i4")) {
            var r=Reviewer.review(b,code);
            assertTrue(r.score()>=75,r.toString());
            assertFalse(r.comment().contains("丢子"));
        }
    }
    @Test void twentyCommentsAndFormula() {
        var b=Board.parse(Board.START);
        for (String code:b.moves().stream().limit(20).toList()) {
            var r=Reviewer.review(b,code);
            assertTrue(r.comment().length()>=15 && r.comment().length()<=80);
            assertTrue(b.legal(Move.parse(r.bestMove())));
            assertEquals(r.bestValue()-r.value(),r.loss());
            assertEquals((int)Math.round(100*Math.exp(-r.loss()/190.0)),r.score());
            assertTrue(r.comment().contains(Notation.text(b,Move.parse(code))));
        }
    }
    @ParameterizedTest @CsvSource({"100,妙手","95,妙手","94,好棋","88,好棋","87,正着","75,正着",
             "74,疑问手","60,疑问手","59,失误","40,失误","39,败着","0,败着"})
    void grades(int score,String expected) { assertEquals(expected,Reviewer.grade(score)); }
}
