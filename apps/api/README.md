# 独立后端 API

此目录可单独复制、建仓库、安装、测试和部署。正常构建不读取仓库根目录、桌面源码或桌面图片。

保留 NestJS + Prisma + MySQL。一个进程提供认证、云同步、排行榜；不需要 Redis、队列或额外容器。

## 本地开发

需要 Node.js 22/24、MySQL 8。推荐 Node.js 24。在本目录运行：

```bash
npm ci
cp .env.example .env
# 填写 .env 后再继续
npm run db:deploy
npm run start:dev
```

两份 JWT 密钥各用 `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` 生成。密钥缺失、相同或太短时服务会拒绝启动。SMTP 可以全部留空用于本地开发，但发送验证码会失败；正式注册需要填写邮箱配置。

## 部署

在本机执行 `npm run package`，只上传 `releases/<时间>/EndfieldGachaHelper-server.tar.gz`。也可以直接上传此目录，排除 `node_modules`、`.env`、`.cache` 和 `releases`。

在服务器解压后的 `server` 目录执行：

```bash
cp .env.example .env
# 先填写 .env 中的数据库、JWT 密钥和 SMTP 配置
npm ci --omit=dev
npm run prisma:generate
npm run db:deploy
npm start
```

包内包含编译结果，不需要服务器编译。修改源码时执行 `npm ci --include=dev`、`npm run build`。
本维护版本面向全新部署。`prisma/migrations/20261129000000_init/migration.sql` 是唯一初始迁移，直接建立全部表、索引、外键和唯一约束。使用空的专用 MySQL 数据库执行 `npm run db:deploy` 即可；它不用于升级旧版数据库，也不需要执行去重或修复 SQL。

在 1Panel 中创建独立 Node.js 24 项目，工作目录设为解压的 `server`，启动命令 `npm start`。数据库主机填写 Node 进程实际可达的 MySQL 地址；容器内的 `localhost` 不是 MySQL 容器。

默认端口 3011。健康检查 `/api/health`；数据库就绪检查 `/api/health/ready`。域名通过已有 OpenResty 反向代理转发到此进程，并保留 `/api` 前缀。无需改造现有 1Panel 环境。

反向代理需传递 `X-Forwarded-For`，`.env` 的 `TRUST_PROXY` 只填写该代理访问 API 时的实际来源 IP 或网段。普通同机进程可填 `127.0.0.1,::1`；容器部署按实际网络填写。留空时忽略转发头。限流使用识别后的客户端 IP，避免代理后的所有用户共用额度。此服务按单进程部署，启动命令不要使用集群模式。

## 卡池资料与接口

`vendor` 存放固定版本的卡池解析 npm 包（包含源码），`src/generated/pool-catalog.ts` 是已提交的兜底资料。日常启动优先查询官方资料并写入 `POOL_CACHE_PATH`；不依赖桌面目录。

`vendor/*.tgz` 是后端通过 `file:vendor/...` 引用的本地依赖，需要和 `package.json`、`package-lock.json` 一起提交 Git，并随服务端部署包上传。`node_modules`、`dist` 和 `releases` 不提交 Git。

维护者修改共享解析器时应提升 `packages/pool-data` 版本，在仓库根执行 `npm run api:refresh-pools`，使用标准 `npm pack` 导出依赖包，再更新后端依赖版本和锁文件。普通服务端部署不需要这一步。

开发启动和构建由 Nest CLI 负责，Prisma 客户端直接由 `prisma generate` 生成。`scripts/package.mjs` 只收集发布文件、排除私密文件并压缩，不修改源码、依赖声明或数据库。记录去重、验证码并发控制和同步失败处理都由应用及数据库本身完成。

## 管理控制台

控制台位于 `/admin/`，管理接口位于 `/api/admin/`。和 API 共用一个进程、一个部署包，不需要另外部署前端。`npm run build` 同时构建服务端及控制台；`npm run package` 包含控制台静态资源、源码和完整锁文件。管理前端源码位于 `admin/`，构建结果为 `console-dist/`。

在服务端 `.env` 中设置：

```dotenv
ADMIN_ENABLED=true
ADMIN_USERNAME=admin
ADMIN_PASSWORD="你实际要使用的密码"
```

`ADMIN_PASSWORD` 填什么，登录时就输入什么，不需要转换为 hex、Base64 或哈希；密码大小写和首尾空格都保留。含 `#`、空格或 `$` 等符号时用引号包裹。管理员凭据仅从服务端读取，不提交 Git、不嵌入前端、不通过接口返回。

管理员登录与普通用户令牌隔离。控制台提供用户搜索和详情、启用/禁用、撤销会话、排行榜资格限制、游戏账号与记录查询/删除、手动刷新排行榜和操作日志。禁用或撤销会话会立即使该用户现有访问令牌失效。删除需再次输入目标邮箱、UID 或记录序号确认；删除云记录不代表删除客户端本地数据，客户端后续可能重新上传。

管理会话有效期 8 小时，使用 HttpOnly、SameSite=Strict Cookie；生产环境增加 Secure，因此必须通过 HTTPS 访问。修改管理员账号或密码后重启服务，旧会话失效。`ADMIN_ENABLED=false` 时控制台和管理接口返回 404，不受 `NODE_ENV` 的 Swagger 开关影响。

本地开发使用 `npm run start:dev` 启动完整服务。单独调试界面可运行 `npm run dev:console`（5274 端口，通过代理连接 3011 的 API）；界面修改后重新 `npm run build:console` 即可更新服务端提供的页面。反向代理需同时转发 `/admin/` 和 `/api/`，保持二者同源。

Swagger 由 `NODE_ENV` 控制：`development` 和 `test` 开启 `/docs`（界面）、`/docs-json` 和 `/docs-yaml`（接口定义）；`production` 不注册这些路由。未设置时默认为 `development`，部署模板默认 `production`。本地开发要查看文档时修改 `.env` 的 `NODE_ENV=development`。不再使用 `API_DOCS` 配置。

Nest 的 Swagger 编译插件从 DTO 类型、校验规则和注释生成参数说明。需要离线接口文件时，配置环境后执行 `npm run openapi` 导出 `openapi.json`；该命令不会启动 HTTP 服务，不受在线文档开关影响。

## 检查

```bash
npm run lint
npm run typecheck
npm test
```

真实 MySQL 集成测试使用单独的测试数据库：设置 `DATABASE_URL` 指向名称以 `_test` 结尾的专用库，设置 `RUN_DB_TESTS=1`，执行 `npm run db:deploy` 和 `npm run test:integration`。测试创建隔离账号、验证认证/同步/排行行为，结束后清理测试账号。

桌面自动更新的安装包、签名和 latest.json 单独发布，与本进程生命周期无关。签名私钥不能上传服务端。
