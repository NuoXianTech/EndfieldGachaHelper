# 终末地抽卡助手

<p align="center">
  <img src="apps/desktop/public/app-icon.svg" width="128" alt="Logo"/>
</p>

<p align="center">
  一款用于管理《明日方舟：终末地》抽卡（寻访）记录的桌面工具。持久化记录你的寻访数据，突破官方九十天限制
</p>

<p align="center">
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/license-Apache%202.0-blue?style=flat-square" alt="License"/>
  </a>
</p>

## 功能

- 抽卡记录官方接口拉取同步
- 抽卡数据统计分析（限定/常驻/新手/武器）
- 抽卡保底/进度提示
- 导出/导入数据（JSON/CSV）
- 多账号多角色绑定/切换
- 支持国服鹰角网络账号与国际服Gryphline（Asia和Americas/Europe服务器）账号
- 云端数据同步
- 国际化支持
- 深/浅色模式切换
- 干员/武器/卡池图片素材展示
- 抽卡排行—根据使用了云同步玩家的数据进行排行（NEW）

## 预览

<p align="center">
  <img src="apps/desktop/screenshots/1.png" width="90%" />
</p>
<p align="center">
  <img src="apps/desktop/screenshots/2.png" width="90%" />
</p>
<p align="center">
  <img src="apps/desktop/screenshots/3.png" width="90%" />
</p>
<p align="center">
  <img src="apps/desktop/screenshots/4.png" width="90%" />
</p>
<p align="center">
  <img src="apps/desktop/screenshots/5.png" width="90%" />
</p>
<p align="center">
  <img src="apps/desktop/screenshots/6.png" width="90%" />
</p>
<p align="center">
  <img src="apps/desktop/screenshots/7.png" width="90%" />
</p>

## 技术栈

| 模块     | 技术                                  |
| -------- | ------------------------------------- |
| 桌面端   | Tauri v2 + React + Vite + TailwindCSS |
| 后端 API | NestJS + Fastify + Prisma             |
| 数据库   | MySQL                                 |

## 快速开始

### 环境要求

- Node.js（建议 LTS）
- Rust 工具链（用于 Tauri 构建）
- MySQL 8.x（云同步功能）

### 安装依赖

```bash
npm install
```

### 启动开发

```bash
# 启动桌面端
npm run dev:desktop

# 启动后端 API（先按 apps/api/README.md 单独安装依赖、配置环境和数据库）
npm run dev:api
```

### 构建

```bash
# 构建 Tauri 桌面应用
npm run tauri:build -w @efgachahelper/desktop
```

### 独立后端

后端 `apps/api` 是独立 Node.js 工程，不参与桌面端 npm workspaces。只需复制这个目录即可安装、构建和部署，完整步骤见 [后端说明](apps/api/README.md)。

```bash
cd apps/api
npm ci
npm run build
npm test
npm run package
```

发布产物位于 `apps/api/releases/<时间>/EndfieldGachaHelper-server.tar.gz`，包含服务端源码、编译结果、迁移和固定版本的卡池解析包。不包含桌面端、私钥、`.env` 或用户数据。

## 目录结构

```
├── apps/
│   ├── desktop/     # Tauri 桌面端
│   │   └── public/game/
│   │       ├── portraits/
│   │       │   ├── characters/  # 干员头像
│   │       │   └── weapons/     # 武器头像
│   │       ├── currencies/      # 嵌晶玉、武库配额图标
│   │       └── pools/           # 中文卡池快照
│   └── api/         # NestJS 后端 API
├── packages/
│   ├── shared/      # 共享类型定义
│   └── pool-data/   # 卡池解析、缓存、维护工具与校验测试
└── infra/           # 基础设施脚本
```

## 卡池数据维护

卡池类型与武器池列表由官方接口发现，UP 等资料通过官方 `/api/content` 获取。桌面与 API 共用 `packages/pool-data` 的校验、缓存和 ID 匹配规则；新卡池不再要求手工添加 JSON。

`apps/desktop/public/game/pools/<poolId>.json` 是唯一的内置兜底数据源，直接提交到 Git。`npm run pools:update` 默认更新此目录，桌面按需读取这些 JSON，维护时从同一份数据生成 API 离线快照和标题头像映射；后端提交这些资料，普通构建不访问桌面目录。桌面缓存存入 SQLite，API 缓存位置由 `POOL_CACHE_PATH` 指定，API 运行时不读取桌面目录。

后端资料更新使用 `npm run api:refresh-pools`；修改桌面卡池后可执行 `npm run pools:generate` 和 `npm run pools:check`。字段说明、图片位置及验证方法见 [卡池维护说明](apps/desktop/public/game/pools/README.md)。

卡池维护入口统一位于 `packages/pool-data/tools/pools.mjs`，直接复用共享解析器；`npm run test:pools` 包含解析、生成、更新和头像资源校验。根目录 npm 命令仅转发到该工作区。

## 作者与维护

- 原作者：@Yuki
- 维护作者：@nuoxi4n

## 许可证

[Apache License 2.0](LICENSE)
