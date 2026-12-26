# 联机 WebSocket 协议

## 连接与消息封装

浏览器连接同源 `/ws`，页面在 HTTPS 下使用 `wss://`，本地 HTTP 下使用 `ws://`。客户端发出的 JSON 都带协议版本 `v` 和消息类型 `type`。服务端的业务错误采用同样带版本的 `ERROR` 消息，字段 `code` 与 `message`。

```json
{"v":1,"type":"AUTH","token":"登录接口返回的 token"}
```

登录成功后服务端返回 `AUTH_OK`。联机需要注册用户，匿名访客会收到 `NEED_ACCOUNT`。同一连接认证两次会收到 `DUP_AUTH`。认证后客户端可发送 `PING`，服务端回复 `PONG`。浏览器每 7 秒发送一次心跳，超过 22 秒未得到有效消息会重连。

好友从[邀请入口](邀请联机.md)进入时，页面先以一次同源 POST 交换邀请凭据。邀请进程在 WebSocket 升级前核对激活域名、来源和邀请 Cookie。异地入口还要求 HTTPS 转发，Cookie 带 Secure 标记。每个浏览器连接对应一条独立的本机游戏连接，转发层不改变协议版本、棋手令牌、席位或消息顺序。邀请凭据仅允许使用分享入口，房间仍按以上流程认证。

## 客户端消息

| `type` | 主要字段 | 行为 |
|---|---|---|
| `AUTH` | `token` | 发送本地登录接口颁发的会话令牌。认证成功后才能操作房间。 |
| `CREATE` | `side`、`seconds`、`rules` | 建房。`side` 为 `1` 红方、`-1` 黑方或 `0` 随机。`seconds` 为单方秒数，范围 10–7200。`rules` 可选 `XQ2020` 或 `CASUAL`，默认 `XQ2020`。成功后由 `STATE.room.code` 返回 6 位房间号。 |
| `JOIN` | `room` | 以第二名参赛者身份加入等待中的空位。 |
| `WATCH` | `room` | 作为只读观众加入。 |
| `READY` | 无 | 参赛双方各发送一次。双方在线且均准备后开局。 |
| `MOVE` | `move`、`seq` | 提交 ICCS 着法及递增序号。首着序号为 1，之后必须为 `着数 + 1`。 |
| `DRAW` | 无 | 提和或回应对手的和棋提议。双方同意后以 `AGREED` 结束。竞赛模式前 25 回合不接受提和。此后只能在己方用时内主动提出，次数最多比对方多两次。 |
| `DECLINE` | 无 | 拒绝当前对手的提和请求。 |
| `RESIGN` | 无 | 当前玩家认输。 |
| `SYNC` | 无 | 请求权威完整房间状态。 |
| `RESUME` | `room` | WebSocket 重连后恢复当前参赛席位和权威状态。 |
| `LEAVE` | 无 | 退出已结束对局或尚未开始的房间。进行中的参赛者必须先结束对局。 |
| `PING` | 无 | 心跳探测。 |

参赛者发送 `UNDO` 会收到 `NO_UNDO`。服务端设置单条文本消息上限为 8192 字节。发送队列积压超过 128 条时关闭连接。

## 服务端消息

- `AUTH_OK` 带已认证玩家对象。
- `STATE` 带 `room` 对象，服务端在房间变更、准备、落子、计时状态变化和重连时广播。
- `ERROR` 带 `code`、`message`。收到拒绝后客户端应按提示恢复状态或发送 `SYNC`。
- `PONG` 确认心跳。
- `LEFT` 确认主动离开。
- `CLOSED` 表示房间已结束或过期清理。
- `REPLACED` 表示同一账号的新连接替代了旧连接。

`STATE.room` 含房号、房主、对手、房主方、初始秒数、棋规、双方准备状态、在线状态、观众数、当前连接是否旁观，以及可空的 `view`。`view` 来自服务端 `Desk.View`，含记录、当前行棋方、己方席位、将军标志、服务端给出的合法着法、双方计时、下一序号、修订号、AI 思考状态和提和状态。`watching` 为真时只能同步与观战，不能落子、提和或认输。

## 快照字段

| JSON 路径或字段 | 定义 |
|---|---|
| room.code、host、guest | 六位字符串，房主与客方身份对象。guest 可空。玩家含 id、name、kind。 |
| hostSide、seconds、rules | 房主实际执子方，每方初始秒数和规则模式。 |
| hostReady、guestReady、hostOnline、guestOnline | 双方准备与在线布尔值。watchers 是观众数，watching 是当前连接是否观战。 |
| view.game | 开局前 view 为空。开局后 game 包含对局标识、FEN、逐手 steps、逐手 reviews 和终局 result。 |
| view.side、seat、check、legal | 当前行棋方、己方席位、被将标记、合法 ICCS 字符串数组。红为 1，黑为 -1，观众席位为 0。 |
| view.clock | red、black 以毫秒记录余时。redOffline、blackOffline 是断线时间戳，在线为 0。serverTime 为服务器毫秒时间戳。 |
| view.nextSeq、revision | 下一落子序号与状态修订号。评审更新可以改变修订号，不会消耗走子序号。 |
| thinking、canUndo、drawOffer、ruling | 电脑思考、能否悔棋、提和方和可空裁决。ruling 包含 responsible、reason 与 remaining。 |

合法消息示例采用标准开局第一手。后续走子先查最近 STATE 中的 nextSeq。

```json
{"v":1,"type":"MOVE","seq":1,"move":"h2e2"}
```

## 典型时序

1. A、B 各建立独立连接，分别发送 AUTH，收到 AUTH_OK。
2. A 发送 CREATE。收到 STATE 后分享 room.code。B 发送 JOIN，第三人可发送 WATCH。
3. 两个参赛者各发 READY。服务端在双方均在线时开局，向全房间广播包含初始棋钟和 nextSeq=1 的 STATE。
4. 红方发 MOVE，服务端校验身份、轮次、序号和合法性。成功时广播 STATE，失败时仅向发送者返回 ERROR。客户端可用 SYNC 重新请求快照。
5. 一方断线时，另一方和观众收到离线标记。新连接完成 AUTH 后发 RESUME，服务端确认原席位并广播最新状态。
6. 结算时服务端将相同的 result 广播给各方，随后异步上报。结果含 winner 与 reason，和棋时 winner 为 0。

## 断线与时钟

断开时保留该玩家的席位，并继续按正常对局时钟计时。服务器在断线满 60 秒时以 `DISCONNECT` 结束对局。时间归零也可能以 `TIMEOUT` 先结束。60 秒内同账号重连并发送 `RESUME`，服务端返回存活的房间、完整棋局、轮次和剩余时钟。短断线不暂停任何一方的棋钟。

## 主要错误码

| 错误码 | 含义与客户端动作 |
|---|---|
| `BAD_JSON`、`BAD_VERSION`、`BAD_TYPE`、`BAD_REQUEST` | 消息格式、版本或类型无效。修正请求后可 `SYNC`。 |
| `AUTH`、`NEED_ACCOUNT`、`DUP_AUTH` | 会话无效、需要注册账号、重复认证。按登录状态重建连接。 |
| `NOT_FOUND`、`FORBIDDEN` | 房间不存在或无权进入。返回房间入口。 |
| `IN_ROOM`、`IN_GAME`、`STARTED`、`NOT_STARTED` | 房间状态不允许该操作。先同步状态。 |
| `FULL`、`PLAYER` | 房间参赛位或观战位已满，或参赛者不能以观众身份加入。 |
| `BAD_SIDE`、`BAD_RULES` | 创建房间的方位或棋规无效。 |
| `NO_ROOM`、`READ_ONLY` | 尚未加入房间，或观众尝试修改对局。 |
| `TURN`、`BAD_SEQ`、`ILLEGAL_MOVE` | 不是当前方、序号错误、着法不合法。同步权威状态后处理。 |
| `NO_UNDO` | 联机禁止悔棋。 |
| `DRAW_TOO_EARLY`、`NO_OFFER` | 赛事前 25 回合提和受限，或没有可以拒绝的提和。 |
| `BAD_TIME`、`FINISHED` | 用时不在 10 至 7200 秒内，或试图操作已结束的对局。 |
| `DRAW_PENDING`、`DRAW_LIMIT` | 等待对方答复，或己方提和次数已达相对上限。 |

## 序号错误与恢复示例

开局时应由红方走第 1 手。若红方误发第 2 手，服务端会拒绝本次请求。

```json
{"v":1,"type":"MOVE","seq":2,"move":"h2e2"}
{"v":1,"type":"ERROR","code":"BAD_SEQ","message":"序号应为 1，请同步棋局"}
```

客户端发送 `{"v":1,"type":"SYNC"}`。检查返回的 `room.view`，确认 `side` 为己方，`nextSeq` 为 1，且 `legal` 仍包含 `h2e2`，再用正确序号提交。收到新的 `STATE` 后显示炮二平五，轮到黑方，`nextSeq` 为 2。评审完成后还会更新 `revision`，序号仍为 2。

协议依据为 `RoomHub`、`Desk` 与前端 `net.js` 的当前实现。版本变更时同步更新本文件和浏览器协议测试。
