package cn.invite;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.qrcode.QRCodeWriter;
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel;
import javax.imageio.ImageIO;
import java.awt.Desktop;
import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.*;

/** A local-only file for the owner. Never published as a web resource or sent to a QR service. */
final class ShareCard implements AutoCloseable {
    private final Path output,qr,stop,pid;
    private final String game,link;
    private final Thread cleanup=new Thread(this::close,"invite-cleanup");
    ShareCard(Path output,String game,String link) {
        if (!output.toString().endsWith(".html")) throw new IllegalArgumentException("Invitation output must be HTML");
        this.output=output;
        this.game=game;
        this.link=link;
        String file=output.getFileName().toString();
        qr=output.resolveSibling(file.substring(0,file.length()-5)+".png");
        stop=output.resolveSibling(file+".stop");
        pid=output.resolveSibling(file+".pid");
    }
    private byte[] image() throws Exception {
        var matrix=new QRCodeWriter().encode(link,BarcodeFormat.QR_CODE,540,540,
                Map.of(EncodeHintType.ERROR_CORRECTION,ErrorCorrectionLevel.M,EncodeHintType.MARGIN,4));
        var image=new BufferedImage(matrix.getWidth(),matrix.getHeight(),BufferedImage.TYPE_INT_RGB);
        for (int y=0;y<image.getHeight();y++) for (int x=0;x<image.getWidth();x++)
            image.setRGB(x,y,matrix.get(x,y)?0x132e28:0xffffff);
        var buffer=new ByteArrayOutputStream();
        ImageIO.write(image,"png",buffer);
        return buffer.toByteArray();
    }
    void publish(boolean open) throws Exception {
        boolean external=link.startsWith("https:");
        boolean backup=link.contains(".run.pinggy-free.link/");
        String until=LocalTime.now().plusHours(1).format(DateTimeFormatter.ofPattern("HH:mm"));
        var png=image();
        String template;
        try (var in=getClass().getResourceAsStream("/invite/card.html")) {
            template=new String(Objects.requireNonNull(in).readAllBytes(),StandardCharsets.UTF_8);
        }
        String html=template.replace("@@QR@@",Base64.getEncoder().encodeToString(png))
                .replace("@@GAME@@",game).replace("@@LINK@@",link)
                .replace("@@EXPIRES@@",backup?Long.toString(System.currentTimeMillis()+3_590_000L):"0")
                .replace("@@MODE@@",backup?"备用联机":external?"异地联机":"同网联机")
                .replace("@@TIP@@",backup?"Pinggy 临时转发约在房主当地时间 "+until+" 到期，最长 60 分钟。首次打开请点 Enter site。链接可能包含网络出口 IP，并含临时邀请码。":
                        external?"朋友可使用手机流量或其他网络。连接由 Cloudflare 临时转发，重新分享会换网址。"
                        :"请连接同一 Wi-Fi。此入口使用明文 HTTP，请使用游戏专用密码。公共网络若限制设备互访，可改用异地联机。");
        Files.createDirectories(output.getParent());
        if (stopped()) return;
        Files.write(qr,png);
        Files.writeString(pid,Long.toString(ProcessHandle.current().pid()));
        Files.writeString(output,html);
        Files.deleteIfExists(output.resolveSibling(output.getFileName()+".pending"));
        Runtime.getRuntime().addShutdownHook(cleanup);
        System.out.println("Local invitation card: "+output);
        if (open) {
            try {Desktop.getDesktop().browse(output.toUri());}
            catch (Exception e) {System.out.println("Open the invitation file above in a browser.");}
        }
    }
    boolean stopped() {return Files.exists(stop);}
    @Override public synchronized void close() {
        try {
            if (!Files.exists(output) || !Files.readString(output).contains(link)) return;
            Files.deleteIfExists(output);
            Files.deleteIfExists(qr);
            Files.deleteIfExists(stop);
            Files.deleteIfExists(pid);
        } catch (IOException ignored) {}
    }
}
