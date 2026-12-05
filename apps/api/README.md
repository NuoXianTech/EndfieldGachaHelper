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

在本机执行 `npm run package`，只上传 `releases/<时间>/EndfieldGachaHelper-server_<版本>.tar.gz`。文件名中的版本读取包内 `package.json`，同时生成同名 `.sha256` 校验文件。GitHub 发布工作流会先将服务端 `package.json` 和锁文件的版本同步为发布标签对应的版本，例如 `v0.1.0` 生成 `EndfieldGachaHelper-server_0.1.0.tar.gz`。也可以直接上传此目录，排除 `node_modules`、`.env`、`.cache` 和 `releases`。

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
全新部署使用空的专用 MySQL 数据库执行 `npm run db:deploy`，按顺序建立全部表、索引、外键和唯一约束。已经使用 `20261129000000_init` 初始化的部署，更新服务端后也需执行 `npm run db:deploy`，新增注册策略表并保留现有用户和数据；更早且未采用此迁移历史的数据库不在自动升级范围内。

在 1Panel 中创建独立 Node.js 24 项目，工作目录设为解压的 `server`，启动命令 `npm start`。数据库主机填写 Node 进程实际可达的 MySQL 地址；容器内的 `localhost` 不是 MySQL 容器。

默认端口 3011。健康检查 `/api/health`；数据库就绪检查 `/api/health/ready`。域名通过已有 OpenResty 反向代理转发到此进程，并保留 `/api` 前缀。无需改造现有 1Panel 环境。

反向代理需传递 `X-Forwarded-For`，`.env` 的 `TRUST_PROXY` 只填写该代理访问 API 时的实际来源 IP 或网段。普通同机进程可填 `127.0.0.1,::1`；容器部署按实际网络填写。留空时忽略转发头。限流使用识别后的客户端 IP，避免代理后的所有用户共用额度。此服务按单进程部署，启动命令不要使用集群模式。

## 卡池资料与接口

`vendor` 存放固定版本的卡池解析 npm 包和离线快照 `pools.gz`。日常启动优先查询官方资料并写入 `POOL_CACHE_PATH`；不依赖桌面目录。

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

### 认证设置与 Cloudflare 人机验证

管理控制台的「认证设置」提供注册开关，以及注册、登录、找回密码三个独立的 CF 验证开关，保存到数据库后立即生效，重启后保留，修改会写入操作日志。默认允许注册、关闭三项人机验证；升级迁移保留已有注册设置，新增两项默认关闭。

- 关闭「允许新用户注册」：同时拒绝注册验证码发送和创建账号，包括使用此前已经发出的邮箱验证码。已有用户的登录、找回密码和同步不受影响。
- 开启「CF 注册人机验证」：发送注册邮件和提交注册各需要一个新的 Turnstile token；服务端调用 Cloudflare Siteverify 校验 token、action 和允许域名。缺少 token、过期、重复、验证失败或网络异常均拒绝操作，不会降级放行。邮箱验证码、IP 限流和每邮箱 60 秒发送间隔继续生效。

- 开启「CF 登录人机验证」：校验密码前必须通过验证；登录失败后重试需新 token。已有会话和刷新令牌不受影响。
- 开启「CF 找回密码人机验证」：发送重置邮件和提交新密码各需新 token。关闭注册不影响此开关。
- 三个场景共用 CF 配置，token 的 action 必须分别匹配 `register`、`login`、`reset`，不能跨场景使用。登录和提交新密码每 IP 每分钟各最多 5 次；验证码发送每 IP 每分钟 3 次，每邮箱同一用途 60 秒间隔，邮箱验证码最多允许 5 次错误尝试。IP 限流使用进程内存，多实例部署还需在共享网关配置限流。

首次启用时，在 Cloudflare 创建 Turnstile widget，将 **API 的公开域名** 加入允许域名，并在服务端 `.env` 填写：

```dotenv
TURNSTILE_SITE_KEY=你的站点公钥
TURNSTILE_SECRET_KEY=你的服务端密钥
TURNSTILE_HOSTNAMES=api.your-domain.com
```

`TURNSTILE_HOSTNAMES` 只写实际加载验证页面的域名（不含协议、端口、路径或通配符），多个域名用逗号分隔。配置三项后重启一次，再在管理后台启用开关。只开启注册开关不需要填写这些参数；未配置完整时后台拒绝开启 CF 验证。Secret Key 仅从服务端环境读取，接口、客户端和日志不返回密钥。

桌面端通过 `/api/auth/config` 读取开关，嵌入 `/api/auth/turnstile?action=register|login|reset` 验证页面。验证页面使用服务端域名，无需将桌面应用的本地域名加入 Cloudflare；支持反向代理路径前缀。正式部署使用 HTTPS，代理必须允许此验证页面被桌面窗口嵌入，不能对它添加 `X-Frame-Options: DENY/SAMEORIGIN` 或限制为同源的 `frame-ancestors`。管理控制台仍禁止嵌入。客户端需要能够访问 `challenges.cloudflare.com`。

管理员开启某项 CF 验证后，不支持该验证场景的旧客户端将无法执行对应操作，需要升级客户端；已登录会话不受影响。关闭注册不影响登录、找回密码的验证策略。桌面端无法获取认证策略时会暂时禁用提交，并提供重试入口。开关调整无需重新发布桌面端。人机验证能提高批量注册和密码攻击成本，不能完全杜绝人工或高级自动化滥用。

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

桌面端直接检查 GitHub Releases 的最新正式版本，提示用户前往发布页手动下载。后端无需托管更新清单、安装包或签名私钥。
