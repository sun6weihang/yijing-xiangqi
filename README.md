# 弈境：中国象棋

弈境是一款以 Java 17 编译的中国象棋应用。它包含单机与人机对弈、房间联机与观战、AI 逐手评审、中文棋谱、复盘、计时、SQLite 存档、对局上报和排行榜。默认使用《中国象棋竞赛规则（2020）》；创建对局时也可选练习模式。

## 快速启动

需要安装 JDK 17 或更高版本。Windows PowerShell 下，在项目根目录运行：

```powershell
.\run.ps1
```

脚本会优先使用现有的 `target/yijing.jar`。首次启动前如果尚未打包，可执行 `mvn package`，或使用 `-Build` 参数让脚本打包。页面默认在 `http://127.0.0.1:18765`，健康检查在 `http://127.0.0.1:18765/health`。数据默认写入项目根目录的 `data/`，该目录已加入 Git 忽略规则。

```powershell
mvn -B -ntp package
java -jar target/yijing.jar
```

可用环境变量修改绑定地址、端口、数据库目录、评审开关或学校平台设置：

```powershell
$env:YIJING_HOST = '127.0.0.1'
$env:YIJING_PORT = '18765'
$env:YIJING_DATA = '.\data'
$env:YIJING_REVIEW_ENABLED = 'true'
# 可选的正式平台地址。对外地址需使用 HTTPS。
$env:YIJING_PLATFORM_URL = ''
$env:YIJING_PLATFORM_TOKEN = ''
```

变量清单见 [`.env.example`](.env.example)。应用不会把示例文件当作秘密存储，也不会自动加载 `.env`。

## 自测与测试

规则固定局面自测不启动 Web 服务：

```powershell
java -jar target/yijing.jar selftest
```

Maven 单元及集成测试：

```powershell
mvn -o -B -ntp test
```

本工作区的最近结果为 97 项 JUnit 测试全部通过。固定局面文件包含 40 组合法着法基准。验收脚本、测试环境和用例记录见 [`docs/测试用例与结果.md`](docs/测试用例与结果.md)。

可选 AI 基准命令如下。它让高级 AI 与固定种子的随机行棋者完成 20 局，运行时间取决于机器：

```powershell
java -jar target/yijing.jar benchmark HARD 120 20
```

浏览器流程脚本位于 `qa/`，在有 Node.js、Playwright 和可用 Chromium/Edge 的环境中使用。它们会创建临时账号与数据，请使用独立验收实例，不要把正式数据目录指向测试目录。

## 功能与设计资料

- [系统设计与运行结构](docs/系统设计.md)
- [联机 WebSocket 协议](docs/WebSocket协议.md)
- [测试用例与结果](docs/测试用例与结果.md)
- [开发记录与已知限制](docs/开发记录.md)
- `src/main/resources/static/` 为随 JAR 提供的前端页面。
- `qa/` 为自动验收脚本。脚本只使用自身启动的 Java 进程和隔离数据库。

规则引擎可独立于界面使用。棋盘和引擎支持 FEN/ICCS，联机裁判、AI、练习、平台重放校验共用 Java 规则核心。

## 账号、数据与网络

访客可体验本地与人机功能。联机房间要求注册账号并登录。SQLite 文件保存在 `YIJING_DATA` 指定目录。密码以 PBKDF2 派生哈希保存，不保存明文密码。HTTPS 可选正式平台地址。未配置平台地址时，应用使用内置本地参考平台演示重放校验与排行榜。

内置参考平台不是学校平台的替代联调结果。学校 API 契约、令牌和老师指定的固定验收局面尚未随需求书提供，因此需取得这些材料后再验证外部接口字段与认证方式。

## 安全边界

不要提交真实平台令牌、`.env`、SQLite 数据库、个人对局数据或密钥文件。样例配置不含秘密。正式部署请由管理员提供 HTTPS 平台地址与受保护的令牌配置，并限制 SQLite 数据目录的系统访问权限。
