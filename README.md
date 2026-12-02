<div align="center">
  <img src="apps/desktop/public/app-icon.svg" width="128" alt="Logo"/>

  <h1>终末地抽卡助手</h1>

  <p>一款用于管理《明日方舟：终末地》抽卡（寻访）记录的桌面工具。持久化记录你的寻访数据，突破官方九十天限制。</p>

  <a href="https://github.com/NuoXianTech/EndfieldGachaHelper/releases">
    <img src="https://img.shields.io/github/v/release/NuoXianTech/EndfieldGachaHelper?style=flat-square" alt="GitHub release"/>
  </a>
  <a href="https://github.com/NuoXianTech/EndfieldGachaHelper/stargazers">
    <img src="https://img.shields.io/github/stars/NuoXianTech/EndfieldGachaHelper?style=flat-square" alt="GitHub stars"/>
  </a>
  <a href="https://github.com/NuoXianTech/EndfieldGachaHelper/network">
    <img src="https://img.shields.io/github/forks/NuoXianTech/EndfieldGachaHelper?style=flat-square" alt="GitHub forks"/>
  </a>
  <a href="https://github.com/NuoXianTech/EndfieldGachaHelper/issues">
    <img src="https://img.shields.io/github/issues/NuoXianTech/EndfieldGachaHelper?style=flat-square" alt="GitHub issues"/>
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/license-Apache%202.0-blue?style=flat-square" alt="License"/>
  </a>
</div>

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

## 界面预览

<div align="center">
  <table>
    <tr>
      <td align="center" width="50%">
        <img src="apps/desktop/screenshots/1.png" width="100%">
      </td>
      <td align="center" width="50%">
        <img src="apps/desktop/screenshots/2.png" width="100%">
      </td>
    </tr>
    <tr>
      <td align="center" width="50%">
        <img src="apps/desktop/screenshots/3.png" width="100%">
      </td>
      <td align="center" width="50%">
        <img src="apps/desktop/screenshots/4.png" width="100%">
      </td>
    </tr>
  </table>
</div>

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

## 免责声明

本项目为非官方工具，与 **鹰角网络 (Hypergryph)** 及其旗下组织/团体/工作室没有任何关联。游戏图片与数据版权归各自权利人所有。

- 本软件按“现状”提供，不保证可用性、稳定性或数据准确性；使用过程中造成的任何数据损失、功能异常或经济损失均由用户自行承担。
- 本软件仅供个人学习与研究使用，禁止商业化使用、再分发或提供任何增值服务；因违反上述限制产生的责任由使用者自行承担。
- 使用本软件需遵守所在地法律法规、游戏/平台服务条款及知识产权要求；如有合规/安全疑虑，请立即停止使用并卸载。
- 本项目不会采集或上传任何个人隐私，所有用户数据与登录凭据仅存储在本地；涉及的游戏数据均由用户自行选择导入/导出。

## 作者与维护

- 原作者：@Yuki
- 维护作者：@nuoxi4n

## 许可证

本项目基于 [Apache License 2.0](LICENSE) 开源。

## 项目趋势

[![Star History Chart](https://api.star-history.com/svg?repos=NuoXianTech/EndfieldGachaHelper&type=Date)](https://star-history.com/#NuoXianTech/EndfieldGachaHelper&Date)