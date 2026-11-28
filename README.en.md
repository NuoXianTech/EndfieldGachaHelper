# Endfield Gacha Helper

Language / 言語: [简体中文](README.md) | **English** | [日本語](README.ja.md)

<p align="center">
  <img src="apps/desktop/public/app-icon.svg" width="128" alt="Logo"/>
</p>

<p align="center">
  A desktop tool for managing gacha (recruitment) history in <em>Arknights: Endfield</em>. It persistently stores your pull records and keeps them available beyond the official 90-day limitation.
</p>

<p align="center">
  <a href="LICENSE">
    <img src="https://img.shields.io/badge/license-Apache%202.0-blue?style=flat-square" alt="License"/>
  </a>
</p>

## Features

- Sync pull history via the official API
- Statistics & analysis (limited / standard / beginner / weapon banners)
- Pity counter & progress tracking
- Export / import data (JSON / CSV)
- Multi-account and multi-character binding / switching
- Supports CN server Hypergryph accounts and Global Gryphline accounts (Asia and Americas/Europe servers)
- Cloud data sync
- Internationalization (i18n)
- Light / dark mode toggle
- Operator / weapon / banner artwork display
- Pull leaderboards — rankings based on cloud-synced player data (NEW)

## Preview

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

## Tech Stack

| Module | Tech |
|------|------|
| Desktop | Tauri v2 + React + Vite + TailwindCSS |
| Backend API | NestJS + Fastify + Prisma |
| Database | MySQL |

## Quick Start

### Requirements

- Node.js (LTS recommended)
- Rust toolchain (for Tauri builds)
- MySQL 8.x (for cloud sync)

### Install dependencies

```bash
npm install
```

### Start development

```bash
# Start the desktop app
npm run dev:desktop

# Start the backend API (optional; required for cloud sync)
npm run dev:api
```

### Build

```bash
# Build the Tauri desktop application
npm run tauri:build -w @efgachahelper/desktop
```

## Project Structure

```
├── apps/
│   ├── desktop/     # Tauri desktop app
│   └── api/         # NestJS backend API
├── packages/
│   └── shared/      # Shared type definitions
└── infra/           # Infrastructure scripts
```

## Pool Metadata

Banner types and weapon pools are discovered through the official APIs; `/api/content` supplies banner details. Desktop and API share parsing, caching and featured-item ID matching through `packages/pool-data`. Desktop uses SQLite; API uses `POOL_CACHE_PATH` (default `.cache/pools.json`). `apps/desktop/public/data/pools/<poolId>.json` is the only bundled fallback source and is tracked in Git. `npm run pools:update` writes Chinese snapshots directly there. Desktop reads these files; builds derive the API catalog and avatar mapping without overwriting the snapshots. API never reads desktop files at runtime. Run `npm run pools:generate` after editing data and `npm run pools:check` to check generated outputs. See [pool maintenance instructions](apps/desktop/public/data/pools/README.md).

## Author and Maintenance

- Original author: @Yuki
- Author & maintainer: @nuoxi4n

## License

[Apache License 2.0](LICENSE)

