# 终末地抽卡助手

语言 / Language / 言語: **简体中文** | [English](README.en.md) | [日本語](README.ja.md)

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

| 模块 | 技术 |
|------|------|
| 桌面端 | Tauri v2 + React + Vite + TailwindCSS |
| 后端 API | NestJS + Fastify + Prisma |
| 数据库 | MySQL |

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

# 启动后端 API（可选，云同步功能需要）
npm run dev:api
```

### 构建

```bash
# 构建 Tauri 桌面应用
npm run tauri:build -w @efgachahelper/desktop
```

## 目录结构

```
├── apps/
│   ├── desktop/     # Tauri 桌面端
│   │   └── public/data/pools/  # 中文卡池数据的唯一维护位置
│   └── api/         # NestJS 后端 API
├── packages/
│   ├── shared/      # 共享类型定义
│   └── pool-data/   # 卡池解析、缓存、维护工具与校验测试
└── infra/           # 基础设施脚本
```

## 卡池数据维护

卡池类型与武器池列表由官方接口发现，UP 等资料通过官方 `/api/content` 获取。桌面与 API 共用 `packages/pool-data` 的校验、缓存和 ID 匹配规则；新卡池不再要求手工添加 JSON。

`apps/desktop/public/data/pools/<poolId>.json` 是唯一的内置兜底数据源，直接提交到 Git。`npm run pools:update` 默认更新此目录，桌面按需读取这些 JSON，构建时从同一份数据生成 API 内嵌资料和标题头像映射。桌面缓存存入 SQLite，API 缓存位置由 `POOL_CACHE_PATH` 指定，API 运行时不读取桌面目录。

修改后可执行 `npm run pools:generate` 和 `npm run pools:check`。字段说明、图片位置及验证方法见 [卡池维护说明](apps/desktop/public/data/pools/README.md)。

卡池维护入口统一位于 `packages/pool-data/tools/pools.mjs`，直接复用共享解析器；`npm run test:pools` 包含解析、生成、更新和头像资源校验。根目录 npm 命令仅转发到该工作区。

## 与 endfield-gacha 交换抽卡记录

在“设置 → 数据管理 → endfield-gacha 兼容”中，可以导入和导出 JSON、XLSX：

- JSON 兼容参考项目的 `userdata/gacha/<账号>.json` 和 WebDAV 账号备份。带账号信息的文件按平台、区服、角色识别账号；没有账号信息的原始文件导入当前选中的账号。导出仅包含当前账号，不携带登录凭证。
- XLSX 使用“角色记录”“武器记录”两个工作表，以及原项目的八列表头。导入前选择目标账号；文件没有物品 ID，需从对应卡池资料唯一匹配角色/武器，无法匹配时整份文件不写入。
- 重复记录按账号、类别和 `seqId` 去重，超长序号保留为字符串；冲突记录会阻止导入。JSON 中的分组、`kind`、`poolVersion`、`poolType` 和 `nameText` 会保留，已有记录缺失的附加信息也会补齐；明确冲突的卡池版本会阻止导入。
- XLSX 时间使用本机时区，精度为秒；原格式不含账号、物品 ID、武器类型和卡池版本，不能代替完整 JSON 备份。奖励条目和重构累计次数不作为抽卡记录导入，奖励跳过数量会在结果中显示。

所参考的源码没有 XLSX 导入入口；此处导出的 XLSX 与其导出表格一致，供查看及导回本项目。兼容 JSON 可用于其原始记录文件或 WebDAV 账号备份；缺少内部登录 UID 的本地账号只导出不带账号信息的原始记录格式。

## 作者与维护

- 原作者：@Yuki
- 维护作者：@nuoxi4n

## 许可证

[Apache License 2.0](LICENSE)
