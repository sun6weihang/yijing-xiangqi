package cn.yijing.model;

import cn.yijing.ai.Engine.Level;

public record Player(String id,String name,String kind) {
    public boolean ranked() { return "USER".equals(kind) || "GUEST".equals(kind); }
    public boolean registered() { return "USER".equals(kind); }
    public static Player computer(Level level) {
        String label=switch(level) { case EASY -> "初级"; case NORMAL -> "中级"; case HARD -> "高级"; };
        return new Player("bot-"+level,"弈境 · "+label,"BOT");
    }
    public static Player local() { return new Player("local","本地棋友","LOCAL"); }
}
