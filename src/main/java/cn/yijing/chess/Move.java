package cn.yijing.chess;

/** ICCS notation: a0 is the red player's lower left corner. */
public final class Move {
    private Move() {}
    public static int of(int from, int to) { return (from << 7) | to; }
    public static int from(int m) { return m >>> 7; }
    public static int to(int m) { return m & 127; }
    public static String square(int s) {
        return String.valueOf((char) ('a' + s % 9)) + (9 - s / 9);
    }
    public static String text(int m) { return square(from(m)) + square(to(m)); }
    public static int parse(String code) {
        if (code == null || code.length() != 4) throw new IllegalArgumentException("着法格式应为 h2e2");
        return of(parseSquare(code, 0), parseSquare(code, 2));
    }
    private static int parseSquare(String s, int index) {
        int x = s.charAt(index) - 'a', y = '9' - s.charAt(index + 1);
        if (x < 0 || x > 8 || y < 0 || y > 9) throw new IllegalArgumentException("坐标超出棋盘");
        return y * 9 + x;
    }
}
