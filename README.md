# 弈境中国象棋

弈境用 Java 实现中国象棋的规则、搜索、评审和联机裁判。四项基础功能包括规则引擎、棋盘交互、人机对战、数据上报与排行榜。限选功能为 **AI 评审员** 和 **联机对战**。另提供中文记谱、TXT 与 JSON 导出、观战、六个开局、六个残局和手机适配。

## 三步启动

1. **解压。** 在 Windows 10 或 11 的 x64 电脑上，把完整交付包解压到可写目录。保留 `runtime`、`target` 和 `start.cmd` 的相对位置。压缩包内附 Java 17 和已构建的程序，可离线启动。
2. **运行。** 双击 `start.cmd`。脚本启动同一进程内的网页、裁判、联机、评审和本地验收平台，随后尝试打开默认浏览器。请保留命令窗口。也可在 PowerShell 中运行 `.\start.cmd --no-browser` 仅启动服务。
3. **开局。** 以启动窗口中 `Yijing` 后的网址为准。默认地址为 [对弈大厅](http://127.0.0.1:18768/)，端口被占用时会自动换用空闲端口。选人机或本地双人，点「开始对弈」。点棋子后再点绿色落点。完成对局后可在「对局记录」复盘。结束服务用 Ctrl+C。

在实际地址后打开 `/health`，应看到 `"name":"弈境"` 和 `"status":"UP"`。若旧标签页提示地址有误，请关掉旧标签页并双击 `start.cmd`。同一目录的程序已在运行时，默认启动器会重新打开它。验收时建议先看 [系统设计](docs/系统设计.md)、[测试与复跑](docs/测试用例与结果.md)、[联机协议](docs/WebSocket协议.md) 和 [开发记录](docs/开发记录.md)。完整交付包另附带章节的实机演示视频和可打印的项目报告。

## 功能截图

**大厅**可选择难度、执子方、每方用时和棋规，也可导入 FEN。

![木纹棋盘和对弈设置](docs/images/home.jpg)

**下棋与复盘**共用棋盘。点右边任一手可以回看当时的局面。底部展示等级、分数、相对损失和建议着法。

![本地对弈第六手与评审](docs/images/board.jpg)

**音乐、音效与语音**在首次点击页面或按键后启用。原创古风曲《松间对弈》循环播放，落子有木棋叩击声，吃子时配合碎响展示金光、飞斩和「吃卒」等水墨题字。将军、求和、和棋、困毙和绝杀各有提示音。红黑双方吃子都报「吃」。普通绝杀报「绝杀」，经典杀法会带上名称，例如「绝杀马后炮」。点右上角喇叭可一键静音，点齿轮可分别调节音乐、音效和语音，也可以直接试听落子、吃子和绝杀。完整包内有约 61 秒的有声视频「弈境-对局特效演示.mp4」和单独的「松间对弈.mp3」。

![红兵吃卒时的碎片和题字](docs/images/audio-capture.jpg)

**将军动画**会圈出被将的将帅，画出攻击路线并显示「将军」题字。点「棋局研习 → 将军演示」可轮流观看车将军、炮将军、马将军、闪将、吃子将军和双将。

![黑车吃兵将军时的攻击线路和提示](docs/images/check-black.jpg)

**对局特效**在求和时提示双方，并在和棋时写明原因。绝杀会标出进攻路线和关键棋子。进入「棋局研习 → 杀法演示」可以直接播放十种杀法，演示不计入战绩。赛后报告和历史棋谱支持「重看终局」。右上角「偏好设置 → 走棋动画」可单独关闭动效。系统开启减少动态效果时保留静态讲解。

![马后炮的马控两翼与炮击线路](docs/images/effects-mate.jpg)

[将军、杀法与语音说明](docs/对局特效.md)　[手机尺寸下的声音设置](docs/images/audio-phone.jpg)　[重炮演示](docs/images/effects-phone.jpg)　[求和提示](docs/images/effects-offer.jpg)

**赛后报告**列出双方平均分、失误次数和最低分的三手棋。点某一手可返回相应局面。

![赛后报告](docs/images/report.jpg)

**联机观战**只显示可用的阅读和离开操作。联机双方都没有悔棋入口。

![只读观战席与同一局棋谱](docs/images/spectator.jpg)

[移动端棋盘](docs/images/phone-game.jpg)　[将军提示](docs/images/check.jpg)　[变着提醒](docs/images/change.jpg)　[对局记录](docs/images/history.jpg)　[排行榜](docs/images/rank.jpg)

## 操作要点

- **双人联机**可用两个浏览器配置文件，分别点击右上角头像，注册并登录不同账号。房主在「联机对弈」创建房间，另一方输入六位房号加入。双方点「准备就绪」后开局。第三个账号可以输入房号观战。刷新页面会尝试恢复对局，断线宽限 60 秒，棋钟继续走。
- **棋规**默认选竞赛 2020。前 25 回合不能协议和棋。若要现场快速演示双方同意和棋，请在创建房间前选「练习模式」。出现裁决提示时，按界面标出的期限变着。复杂裁判棋例的覆盖范围见设计文档。
- **电脑开局**在标准开局首回合避免用炮换底马。遇到炮八平五或炮二平五，黑方电脑会出马护中卒。玩家仍可自由选择合法着法。[实测截图](docs/images/opening-knight.jpg)
- **人机和残局**允许悔棋。重开或新建对局前，正在进行的对局需先确认认输。回看只读，棋钟继续计时。点击回到当前棋局即可继续。
- **同步状态**可在头像菜单中查看。默认随程序启动本地重放平台。外部端点不可用时，本机仍可下棋，已结束棋局会排队补传。请保留 `data` 目录。运行中的未结束对局保存在内存中，关闭 Java 服务会结束这些活动会话。
- **正式验收**尚需学校平台的接口与认证资料、老师指定的 20 个局面。现有 40 个自测局面及本地、回环模拟平台的结果只反映本项目的验证范围。

## 从源码构建

源码版需 JDK 17 或更高版本及 Maven 3.9。第一次构建需要下载 Maven 依赖。已配置开发环境时，在项目根目录执行以下任一启动方式。

```powershell
.\run.ps1 -Build
```

也可以分开构建和启动，适用于安装了 Java 的其他系统。

```sh
mvn -B -ntp package
java -jar target/yijing.jar --desktop
```

在 Windows 上，`.\start.cmd` 找不到 JAR 时会调用 Maven。改动源码或网页资源后请重新打包。交付包中的 `弈境源码.bundle` 保存本地 main 分支的提交历史，可用 `git clone 弈境源码.bundle yijing` 还原独立仓库。

## 自测与自动验收

```powershell
# 完整包内可直接运行，不启动网页服务
.\start.cmd selftest
# 指定题库时只校验这个文件，路径含空格时保留引号
.\start.cmd selftest ".\src\main\resources\positions.txt"

# 有系统 Java 时的等价命令，以及自定义局面集
java -jar target/yijing.jar selftest
java -jar target/yijing.jar selftest src/main/resources/positions.txt

# 高级电脑对固定种子随机棋手，红黑交替，每次预算 150 毫秒
java -jar target/yijing.jar benchmark HARD 150 20

# 源码测试
mvn -B -ntp test
```

规则命令逐行检查 UTF-8 文本，格式为 `名称|FEN|空格分隔的 ICCS 合法着法`，无着时第三列留空。程序列出漏着与多余着法，发现差异时以非零状态退出。独立测试集位于 [positions.txt](src/main/resources/positions.txt)。

本轮 Java 测试 112 项通过，规则自测 40/40。评审测试另遍历了这些局面的 1,107 个合法着法，核对分值、建议着法、评语长度及应手合法性。HTTP、WebSocket 和无头浏览器脚本只用于开发验收。运行方法与实测值见[测试文档](docs/测试用例与结果.md)。

## 技术栈与目录

| 位置 | 用途 |
|---|---|
| `src/main/java/cn/yijing/chess` | 纯 Java 规则、FEN、ICCS、中文记谱、终局与局面自测 |
| `ai` 与 `play` 包 | Alpha-Beta 搜索、固定深度评审、棋钟和对局控制 |
| `web` 和 `store` 包 | Spring Boot 4.2.1、WebSocket、SQLite JDBC 3.51.1.0、补传和排行榜 |
| `src/main/resources/static` | 原生 JavaScript、CSS、SVG 棋盘和离线字体、插图、音乐、音效和中文语音 |
| `src/test` 与 `qa` | JUnit Jupiter 测试、Node 验收、Playwright 和演示录制脚本 |
| `docs` | 设计、协议、测试表、开发记录、运行截图和测量数据 |

## 配置、部署与排查

[环境变量样例](.env.example)列出支持的配置。请通过当前终端或 IDE 设置，程序不自动解析 .env。默认监听本机。局域网联机时可在自己的可信网络中指定服务器的局域网 IP，其他设备访问同一 IP 和端口。普通 HTTP 会明文传输信息，公开部署须使用 HTTPS 和 WSS，并限制数据目录权限。

```powershell
# 需要固定端口时再手动设置。设置后不再自动更换端口。
$env:YIJING_PORT='18770'
.\start.cmd
```

- `YIJING_HOST` 默认 `127.0.0.1`，`YIJING_PORT` 默认 `18768`，`YIJING_DATA` 默认 `./data`。数据库会在首次启动时创建。
- `YIJING_REVIEW_ENABLED=false` 可演示评审降级。外部平台可设置 `YIJING_PLATFORM_URL` 与 `YIJING_PLATFORM_TOKEN`。请先核对[上报契约](docs/系统设计.md)，校方协议可能不同。
- 账号、密码派生值、会话摘要和历史仅属于当前数据目录。请勿将数据库、.env 或真实平台密钥提交到 Git，也不要将已使用过的运行目录整体转发给他人。
- 字体子集来自 Ma Shan Zheng，许可见 [SIL OFL 1.1](src/main/resources/static/art/OFL.txt)。完整包中的 Azul Zulu OpenJDK 17 运行环境保留原始许可、声明和源码获取说明，见 `runtime/legal` 和 `runtime/readme.txt`。
