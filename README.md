# 暴走植物园 v2（Go 后端 + 重构网页版）

完整保留原有 12 个塔防与 Roguelike 玩法内核模块，彻底重写了 **Go 权威后端**、**WebSocket 双人联机房** 与 **现代化模块化前端用户界面 (UI)**。

## 架构概览

```text
baozou-plant/
├── server/           # Go 零依赖后端（HTTP API + RFC 6455 WebSocket 联机房 + 原子落盘仓储）
│   ├── cmd/api/      # 启动入口（优雅停机，同时托管 web/ 静态站点）
│   ├── internal/
│   │   ├── config/   # 环境变量 + shared/game-config.json 加载
│   │   ├── model/    # 玩家、存档、流水账、战斗记录模型
│   │   ├── repo/     # 乐观锁 (rev) 仓储接口 + 原子文件落盘实现
│   │   ├── service/  # 鉴权 (HS256 JWT)、存档、服务端抽卡/保底、战斗结算、基地时钟收益
│   │   ├── coop/     # 自建 WebSocket 4 位房号中继中心（替代 PeerJS）
│   │   └── handler/  # REST 路由、鉴权中间件、CORS、静态托管
│   └── migrations/   # SQLite / MySQL 建表脚本 (001_init.sql)
├── web/              # 模块化 ES 前端（设计令牌 + SVG 图标 + 60 帧画布与 10 Hz HUD 解耦）
│   └── src/          # api / store / engine / components / views / styles
├── bundle.js         # 复用的 12 模块玩法内核（由 Go 后端直接挂载至 /engine/bundle.js）
└── shared/
    └── game-config.json  # 植物池、抽卡权重、建筑升级、10 关战役前后端唯一配置源
```

## 快速启动

要求：Go 1.19+（零外部依赖、零 CGO，macOS / Linux / Windows 开箱即用）。

```bash
cd server
go run ./cmd/api
```

启动后浏览器访问：`http://localhost:8080`

## 运行测试

```bash
cd server
go test -race -v ./...
```

## 核心接口

| 接口 | 方法 | 说明 |
| :--- | :--- | :--- |
| `/api/v1/health` | `GET` | 健康检查与活跃联机房数量 |
| `/api/v1/auth/guest` | `POST` | 游客登录并签发 Bearer 令牌 |
| `/api/v1/save` | `GET` / `PUT` | 存档读取与带 `rev` 乐观锁的写入（冲突返回 `409`） |
| `/api/v1/gacha/draw` | `POST` | 服务端权威抽卡（支持 `X-Idempotency-Key` 幂等、10 抽保底与 25% 宝石掉落） |
| `/api/v1/battle/settle` | `POST` | 战后星级校验与金币上限防篡改结算 |
| `/api/v1/base/collect` | `POST` | 基于服务端时钟的基地离线收益领取 |
| `/api/v1/base/upgrade` | `POST` | 事务扣金币升级建筑 |
| `/api/v1/coop/room` | `POST` | 申请 4 位数字联机房间码 |
| `/ws/v1/coop?room=XXXX` | `WS` | 双人实时联机通道（支持 9 类原协议消息与 2 秒心跳） |
