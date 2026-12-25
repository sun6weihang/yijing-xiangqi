package cn.yijing.model;

/** Public protocol failure. User-visible messages never contain stack traces or SQL. */
public final class Problem extends RuntimeException {
    public final String code;
    public final int status;
    public Problem(int status,String code,String message) {
        super(message); this.status=status; this.code=code;
    }
    public static Problem bad(String code,String message) { return new Problem(400,code,message); }
    public static Problem denied() { return new Problem(403,"FORBIDDEN","你无权执行此操作"); }
    public static Problem auth() { return new Problem(401,"AUTH","请先登录或重新进入棋苑"); }
    public static Problem missing() { return new Problem(404,"NOT_FOUND","未找到对应的房间或对局"); }
}
