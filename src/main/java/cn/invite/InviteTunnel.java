package cn.invite;

/** An opt-in internet route. Its child process belongs only to this sharing window. */
interface InviteTunnel extends AutoCloseable {
    String address() throws Exception;
    boolean alive();
    @Override void close();
}
