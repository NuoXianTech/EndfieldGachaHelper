# 卡池元数据

这里是内置卡池资料的唯一维护位置，每个卡池一个 `<poolId>.json`。运行时通过官方接口获取新卡池，内置资料用于离线或官方不再提供旧池资料时兜底。桌面和 API 共用 `packages/pool-data` 的解析、UP 判断与刷新规则。

## 在线获取和缓存

- 桌面同步通过 `/api/record/char/meta` 发现角色池类型；失败时回退到内置的 Special、Rerun、Joint、Standard、Beginner。武器池通过 `/api/record/weapon/pool` 发现，普通池逐池同步，重构池通过 `pool_ids` 合并请求。
- 个别卡池同步失败不会丢弃其他已成功获取的池，完成页会列出失败项。失败池的分页结果整批不写入，避免下次增量同步因新记录已落库而跳过缺失的旧页。
- 分页结构缺失、空页却声明还有下一页、缺少记录 ID 或游标重复均视为失败；仅一个重构武器池也使用官方合并参数 `pool_ids`。
- 从角色记录与武器池列表获取真实 `poolId`，再请求 `/api/content?lang=zh-cn&pool_id=...&server_id=...`。不按游戏版本号拼接卡池 ID。新旧本地记录在同步后都会尝试补全资料，统计页也会按需补全。
- 国服使用 `ef-webview.hypergryph.com`，国际服使用 `ef-webview.gryphline.com`。缓存按平台、区服、语言和卡池 ID 隔离，24 小时后重新请求；失败保留缓存/内置资料，5 分钟后允许重试，每端最多 3 个资料请求并行。
- 桌面缓存存入现有 SQLite 的 `pool_metadata` 表。API 自行请求官方资料并写入 `POOL_CACHE_PATH`（默认 `.cache/pools.json`），不会信任客户端上传的 UP 判断，也不读取桌面目录。API 部署需包含工作区依赖 `@efgachahelper/pool-data` 及其 `dist` 构建产物；缓存目录需可写并持久化，多进程使用独立缓存文件。
- UP 使用 `all` 中的六星物品 ID 匹配；特殊/联合池从 `rotate_reward_item_list` 解析多个 UP，不把普通轮换名单当作 UP 名单。元数据不完整时不计入“歪”，显示缺少资料的提示；已有抽卡记录仍会保留。
- 多 UP 声明必须完整且每个名称唯一对应六星物品；资料缺失时不展示无法可靠计算的限定 UP 平均抽数。切换账号时不显示上一账号的卡池统计。
- 新角色池类型显示在“其他寻访”中。此次接入负责卡池发现、记录同步和 UP 资料；重构池跨版本累计保底的 `/rerun-counts` 接口尚未接入，不将其当作普通限定池展示保底。
- 重构武器池也不按普通武器池规则推算第 10/18 次累计奖励；排队中的资料请求支持立即取消，兜底文件暂时读取失败后允许重试。

## 新增或修改卡池

优先通过官方公开接口刷新已有快照，额外参数用于添加已经确认的卡池 ID：

```sh
npm run pools:update
npm run pools:update -- weaponbox_1_6_1 weaponbox_1_6_2
npm run pools:assets:check
```

目录仅维护中文角色池和武器池，目前包含 18 个角色池、24 个武器池。已合并 38 份中文资料，另外 4 个未提供中文版本的旧池保留项目已有中文快照。JSON 使用 UTF-8 编码和两空格缩进。

命令按国服、`zh-cn`、`server_id=1` 获取资料，校验后更新源文件并生成两端产物。官方返回 `40402` 时保留旧文件；网络错误或资料不完整会报告失败，不覆盖旧资料。支持重构池、多 UP 池及版本字段。此命令不使用登录凭证，也不自动枚举完整卡池列表。

1. 复制同类卡池的 JSON，文件名必须与 `id` 一致。保留官方 ID 的原始拼写，例如 `weponbox_1_0_1`，不要改为 `weaponbox_1_0_1`。
2. 填写名称、分类、物品列表和展示信息。单 UP 使用 `featuredItemId`，多 UP 使用 `featuredItemIds`，两者不能同时填写；所有 ID 必须引用 `items` 中的六星物品。UP 名称及多 UP 信物列表由物品名称生成。
3. 角色头像放在 `apps/desktop/public/charimg/<itemId>.png`，武器头像放在 `apps/desktop/public/wpnimg/<itemId>.png`，文件名必须与物品 ID 对应。卡池不再显示背景图，无需维护 `public/content` 素材。
4. 在仓库根目录执行：

   ```sh
   npm run pools:generate
   npm run pools:check
   npm run test:pools
   npm run test -w @efgachahelper/pool-data
   npm run test -w @efgachahelper/api
   npm run test -w @efgachahelper/desktop
   ```

提交 `data/pools` 中的源文件和新增图片即可。生成文件被 Git 忽略，不能在生成文件中直接维护数据。

`pools:assets:check` 检查卡池引用的头像是否缺失，并验证 `charimg`、`wpnimg` 中的全部 PNG。头像库独立于内置卡池快照维护：在线同步可能返回快照尚未收录的角色，不能因当前快照未引用某个角色就删除其头像。界面从本地头像库加载图片，不加载卡池背景图。

卡池标题优先使用官方配置的 `up6_ids`，直接读取本地角色/武器头像；官方完整资料不可用时，使用同一份 `data/pools` 自动生成的标题头像映射，多 UP 池显示多个头像。无需另外手工维护头像与卡池 ID 对照。

## 字段

| 字段 | 说明 |
| --- | --- |
| `schemaVersion` | 当前为 `1` |
| `id` | 官方卡池 ID，与文件名一致，仅允许小写字母、数字、下划线分段 |
| `category` | `character` 或 `weapon` |
| `poolType` | 角色为 `special`、`standard`、`beginner`、`rerun`、`extra`、`joint`；武器为 `weapon`（原资料无类型字段）、`normal`、`rerun` |
| `name` | 卡池名称 |
| `featuredItemId` | UP 六星物品 ID；仅没有 UP 的角色常驻/新手池允许 `null` |
| `featuredItemIds` | 多 UP 角色池的六星物品 ID 数组，与 `featuredItemId` 二选一 |
| `versionNum` | 可选的官方卡池版本字符串，保留重构池版本 |
| `timezone` | 原始卡池资料使用的整数时区偏移 |
| `items` | 物品列表：`id`、`name`、`rarity`；武器可带 `type` |
| `display` | 展示信息，见下表 |

| `display` 字段 | 说明 |
| --- | --- |
| `featuredImage` / `featuredBanner` | 官方返回的图片/横幅地址，保留数据兼容，界面不渲染 |
| `featuredAvatar` | 可选官方 UP 头像地址；当前界面优先使用本地头像 |
| `fiveStarName` / `fiveStarImage` | 可选五星展示信息 |
| `featuredTokenName` | 可选角色信物名称 |
| `rotationImage` / `rotation` | 可选轮换图和 `{ name, times, image? }` 列表 |
| `onceRewardName` / `rotationRewardName` | 可选的一次性与轮换奖励名称 |
| `hardGuaranteeCharacters` | 可选的官方保证角色列表 |
| `ticketName` / `tenPullTicketName` | 可选寻访凭证名称 |
| `linkedCharacterPoolName` | 可选关联角色池名称 |
| `giftWeaponName` / `giftBoxName` / `giftRewardName` | 可选武器赠礼名称 |
| `gifts` | 可选 `{ type, name }` 礼物列表 |

生成器检查字段、重复 ID、分类对应关系、物品唯一性、UP 引用及展示结构。无效数据会阻止生成和构建，避免只更新一端或静默使用拼错的字段。

## 生成产物和开发流程

- 桌面：`apps/desktop/public/data/pools/<poolId>.json`，保持原有 `{ code, data: { pool, timezone }, msg }` 数据形状，通过 `/data/pools/<poolId>.json` 按需加载。卡池背景已移除，仅使用物品头像。
- API：`apps/api/src/generated/pool-catalog.ts`，编译进入 `apps/api/dist/generated/pool-catalog.js`。生产运行无需仓库的 `data` 目录或桌面 `public` 目录，只需正常 API 构建产物及其依赖。
- 标题头像映射：`apps/desktop/src/generated/pool-avatars.ts`，由卡池 UP ID 自动生成，和其他生成产物一样不提交。
- `npm run build`、单独 API/桌面 build、Tauri build、`npm run dev`、`npm run start:dev -w @efgachahelper/api` 会在启动前生成各自产物。
- 开发服务器已在运行时修改元数据，需要重新运行 `npm run pools:generate`；API 的 Node watch 会跟随 TypeScript 重新编译后的文件重启，桌面刷新页面即可重新读取新数据。
- `npm run pools:check` 只检查生成内容是否与源数据一致，不改文件。干净 checkout 尚无生成产物时先运行 `npm run pools:generate`。
- 删除卡池源文件后再次生成，会删除对应的旧桌面 JSON，不删除图片目录。

排行榜按物品 ID 匹配 UP，包含有有效 UP 资料的新角色池及武器池。未知卡池不猜测 UP；每轮刷新汇总告警并按缓存重试规则补全。生成器只处理本地兜底快照，在线资料的获取与缓存由运行时代码完成。
