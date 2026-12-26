# 联机依赖

## Cloudflare 临时转发

解压版随附 Cloudflare 官方发布的 Windows x64 工具，原文件未改动，包内命名为 `tools/cloudflared.exe`。只有用户开启「异地联机」时才会启动。主游戏和「同网联机」都可以离线运行。

- 版本为 [cloudflared 2026.12.2](https://github.com/cloudflare/cloudflared/releases/tag/2026.12.2)。
- 仅有源码时，可将[官方 Windows x64 程序](https://github.com/cloudflare/cloudflared/releases/download/2026.12.2/cloudflared-windows-amd64.exe)保存为上述文件名。
- SHA-256 为 `6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264`。Java 会在启动工具前校验。升级版本时需同时更新程序、校验值和说明。
- 上游为 [Cloudflare](https://github.com/cloudflare/cloudflared)，随附 [Apache License 2.0](Apache-2.0.txt)。使用临时转发时适用 [Cloudflare 服务条款](https://www.cloudflare.com/website-terms/)。临时域名可能变化，服务没有在线时长保证。

## Pinggy 备用入口

选择「备用联机」会使用系统的 Windows OpenSSH 客户端，通过 [Pinggy 的免费服务](https://pinggy.io/docs/) 临时转发。连接只指向本机的邀请入口。用户不需要购买套餐或提供 SSH 密钥。每次最长 60 分钟，详见[免费版帮助](https://pinggy.io/help/)和[首次打开提示](https://pinggy.io/docs/http_tunnels/screening/)。运行包未附带 OpenSSH 或 Pinggy 客户端。

## 本地二维码

使用 [ZXing Core 3.5.3](https://github.com/zxing/zxing/tree/zxing-3.5.3/core) 生成和测试二维码，采用 [Apache License 2.0](Apache-2.0.txt)。构建工具会将该组件打进 JAR，生成二维码时无需联网。
