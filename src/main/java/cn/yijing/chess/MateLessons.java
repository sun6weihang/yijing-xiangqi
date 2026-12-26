package cn.yijing.chess;

import java.util.List;

/** Read-only examples. Use the same referee and notation as play, without creating a table or a record. */
public final class MateLessons {
    private MateLessons() {}
    public record Example(String initialFen, String fen, List<Game.Ply> steps, Game.Result result) {}
    public record Check(String name, String tip, Example game) {}

    private static Check check(String name, String tip, String layout, String move) {
        Game game = new Game(layout + " w");
        Game.Ply ply = game.play(move, 0);
        if (!ply.check() || game.result() != null) {
            throw new IllegalStateException("Example must allow an escape from check: " + move);
        }
        return new Check(name, tip, new Example(game.initial(), game.board().fen(), game.history(), null));
    }

    public static final List<Check> CHECKS = List.of(
        check("车将军", "红车平到中路，沿直线将军。黑将可以平移避开。",
            "4k4/9/3R5/9/9/9/9/9/9/5K3", "d7e7"),
        check("炮将军", "红炮借黑卒作炮架，隔着一子将军。",
            "4k4/9/9/4p4/9/9/2C6/9/9/3K5", "c3e3"),
        check("马将军", "红马跃入卧槽位，马腿畅通，黑将要离开原位。",
            "4k4/9/9/1N7/9/9/9/9/9/3K5", "b6c8"),
        check("闪将", "红马让开中路，真正将军的是它身后的红车。",
            "4k4/9/9/9/4N4/9/9/4R4/9/3K5", "e5c4"),
        check("吃子将军", "红车吃掉中卒，同时沿中路将军。",
            "4k4/9/9/9/2R1p4/9/9/9/9/5K3", "c5e5"),
        check("双将", "红马跳开后，车和马同时将军。黑将仍有退路。",
            "4k4/9/4N4/4R4/9/9/9/9/9/3K5", "e7c8")
    );

    private static Example lesson(String layout, String move) {
        Game game = new Game(layout + " w");
        game.play(move, 0);
        if (game.result() == null || !"MATE".equals(game.result().reason())) {
            throw new IllegalStateException("Example must end in checkmate: " + move);
        }
        return new Example(game.initial(), game.board().fen(), game.history(), game.result());
    }

    public static final List<Example> ALL = List.of(
        lesson("4k4/9/4N4/9/9/3C5/9/9/9/3K5", "d4e4"),     // 马后炮
        lesson("4k4/3R5/9/9/3C5/9/9/4C4/9/5K3", "d5e5"),    // 重炮
        lesson("4k4/3R2R2/9/9/9/9/9/9/9/5K3", "g8g9"),     // 双车错
        lesson("4k4/8R/5R3/1N7/9/9/9/9/9/3K5", "b6c8"),    // 卧槽马
        lesson("3ak4/8R/5R3/1N7/9/9/9/9/9/3K5", "b6d7"),   // 挂角马
        lesson("4k4/9/2N6/9/9/9/9/9/R8/3K5", "a1a9"),      // 钓鱼马
        lesson("4k4/4a4/4b4/9/R8/9/4C4/9/9/3K5", "a5a9"),  // 铁门栓
        lesson("3akn3/4a4/9/9/C8/9/9/9/9/3K5", "a5a9"),     // 闷宫
        lesson("5k3/9/9/9/8R/9/9/9/9/4K4", "i5f5"),         // 白脸将
        lesson("4k4/9/4NR3/4R4/9/9/9/9/9/3K5", "e7c8")     // 双将
    );
}
