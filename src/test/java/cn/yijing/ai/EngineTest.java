package cn.yijing.ai;

import cn.yijing.chess.*;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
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
    @Test void commentsDescribeVerifiableChanges() {
        Board start=Board.parse(Board.START);
        var central=Reviewer.review(start,"h2e2");
        assertTrue(central.comment().contains("e6的卒"),central.toString());
        assertTrue(central.comment().contains(central.loss()+"点"),central.toString());
        var cannon=Reviewer.review(start,"b2b3");
        assertTrue(cannon.comment().contains("可选落点由12个变为6个"),cannon.toString());
        var rook=Reviewer.review(start,"a0a1");
        assertTrue(rook.comment().contains("吃马"),rook.toString());
        assertTrue(rook.comment().contains("注意丢子"),rook.toString());
        assertEquals(Board.START,start.fen());
    }
    @Test void commentsRecognizeWinningAndMissedMates() {
        Board position=Board.parse("4k4/9/4N4/9/9/3C5/9/9/9/3K5 w");
        var win=Reviewer.review(position,"d4e4");
        assertTrue(win.comment().contains("直接绝杀"),win.toString());
        var missed=Reviewer.review(position,"d4c4");
        assertTrue(missed.comment().contains("改走"+missed.bestNotation()+"可直接绝杀"),missed.toString());
        assertFalse(missed.comment().contains("估值"),missed.toString());
    }
    @Test void everyFixtureMoveHasAConsistentReview() throws Exception {
        int total=0;
        try (var input=new BufferedReader(new InputStreamReader(
                getClass().getResourceAsStream("/positions.txt"),StandardCharsets.UTF_8))) {
            for (String line:input.lines().toList()) {
                if (line.isBlank() || line.startsWith("#")) continue;
                String[] fields=line.split("\\|",-1);
                if (fields[2].isBlank()) continue;
                Board board=Board.parse(fields[1]);
                var legal=board.moves();
                for (String move:fields[2].split(" ")) {
                    var result=Reviewer.review(board,move);
                    String text=result.comment();
                    assertTrue(text.length()>=15 && text.length()<=80,text);
                    assertTrue(text.startsWith(Notation.text(board,Move.parse(move))),text);
                    assertTrue(legal.contains(result.bestMove()),text);
                    assertEquals(result.bestValue()-result.value(),result.loss(),text);
                    assertEquals(Math.round(100*Math.exp(-result.loss()/190.0)),result.score(),text);
                    Board after=board.copy();
                    after.play(Move.parse(move));
                    if (!result.reply().isBlank()) {
                        assertTrue(after.moves().stream().anyMatch(reply ->
                                Notation.text(after,Move.parse(reply)).equals(result.reply())),text);
                    } else assertTrue(after.insufficient() || after.moves().isEmpty(),text);
                    assertEquals(fields[1],board.fen());
                    total++;
                }
            }
        }
        assertEquals(1107,total);
    }
    @ParameterizedTest @CsvSource({"100,妙手","95,妙手","94,好棋","88,好棋","87,正着","75,正着",
             "74,疑问手","60,疑问手","59,失误","40,失误","39,败着","0,败着"})
    void grades(int score,String expected) { assertEquals(expected,Reviewer.grade(score)); }
}
