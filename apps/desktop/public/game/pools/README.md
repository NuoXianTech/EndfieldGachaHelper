# 卡池元数据

`apps/desktop/public/game/pools` 是内置卡池资料的唯一维护位置，每个卡池一个 `<poolId>.json`，直接使用官方响应格式并提交到 Git。运行时通过官方接口获取新卡池，内置资料用于离线或官方不再提供旧池资料时兜底。桌面和 API 共用 `packages/pool-data` 的解析、UP 判断与刷新规则。

## 在线获取和缓存

- 桌面同步通过 `/api/record/char/meta` 发现角色池类型；失败时回退到内置的 Special、Rerun、Joint、Standard、Beginner。武器池通过 `/api/record/weapon/pool` 发现，普通池逐池同步，重构池通过 `pool_ids` 合并请求。
- 个别卡池同步失败不会丢弃其他已成功获取的池，完成页会列出失败项。失败池的分页结果整批不写入，避免下次增量同步因新记录已落库而跳过缺失的旧页。
- 分页结构缺失、空页却声明还有下一页、缺少记录 ID 或游标重复均视为失败；仅一个重构武器池也使用官方合并参数 `pool_ids`。
- 从角色记录与武器池列表获取真实 `poolId`，再请求 `/api/content?lang=zh-cn&pool_id=...&server_id=...`。不按游戏版本号拼接卡池 ID。新旧本地记录在同步后都会尝试补全资料，统计页也会按需补全。
- 国服使用 `ef-webview.hypergryph.com`，国际服使用 `ef-webview.gryphline.com`。缓存按平台、区服、语言和卡池 ID 隔离，24 小时后重新请求；失败保留缓存/内置资料，5 分钟后允许重试，每端最多 3 个资料请求并行。
- 桌面缓存存入现有 SQLite 的 `pool_metadata` 表。API 自行请求官方资料并写入 `POOL_CACHE_PATH`（默认 `.cache/pools.json`），不会信任客户端上传的 UP 判断，也不读取桌面目录。API 使用 `apps/api/vendor` 中固定版本的解析包；部署包已包含它，缓存目录需可写并持久化。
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

命令按国服、`zh-cn`、`server_id=1` 获取资料，校验后直接写入本目录，再生成 API 内嵌资料和桌面标题头像映射。官方返回 `40402` 时保留旧文件；网络错误或资料不完整会报告失败，不覆盖旧资料。支持重构池、多 UP 池及版本字段。此命令不使用登录凭证，也不自动枚举完整卡池列表。

1. 复制同类卡池的 JSON，文件名就是官方卡池 ID。保留官方 ID 的原始拼写，例如 `weponbox_1_0_1`，不要改为 `weaponbox_1_0_1`。
2. 保留 `{ code: 0, data: { pool, timezone }, msg: "" }` 结构，在 `data.pool` 中填写名称、分类、物品列表和展示信息。单 UP 使用 `up6_name`，联合/特殊多 UP 池使用 `rotate_reward_item_list` 中的“角色名的信物”；名称必须唯一对应 `all` 中的六星物品。程序统一解析为物品 ID，无需手工维护 `up6_ids`。
3. 角色头像放在 `apps/desktop/public/game/portraits/characters/<itemId>.png`，武器头像放在 `apps/desktop/public/game/portraits/weapons/<itemId>.png`，文件名必须与物品 ID 对应。卡池不再显示背景图，无需维护 `public/content` 素材。
4. 在仓库根目录执行：

   ```sh
   npm run pools:generate
   npm run pools:check
   npm run test:pools
   npm run test -w @efgachahelper/pool-data
   npm --prefix apps/api test
   npm run test -w @efgachahelper/desktop
   ```

提交 `apps/desktop/public/game/pools` 中的 JSON、新增图片和更新后的 `apps/api/src/generated/pool-catalog.ts`。桌面标题头像映射仍由构建生成，被 Git 忽略。共享解析器变更时提升包版本，运行 `npm run api:refresh-pools`，更新后端依赖版本并在后端目录运行 `npm install`，一并提交 vendor 归档和锁文件。

`pools:assets:check` 运行共享包的资源测试，检查卡池引用的头像是否缺失，并验证 `game/portraits/characters`、`game/portraits/weapons` 中的全部 PNG；`test:pools` 和共享包完整测试也会执行这些检查。头像库独立于内置卡池快照维护：在线同步可能返回快照尚未收录的角色，不能因当前快照未引用某个角色就删除其头像。界面从本地头像库加载图片，不加载卡池背景图。

卡池标题优先使用解析后的 `up6_ids`，直接读取本地角色/武器头像；官方完整资料不可用时，使用本目录自动生成的标题头像映射，多 UP 池显示多个头像。无需另外手工维护头像与卡池 ID 对照。

## 字段

| 字段 | 说明 |
| --- | --- |
| 文件名 | 官方卡池 ID，仅允许小写字母、数字、下划线分段 |
| `code` / `msg` | 成功响应使用 `0` / `""` |
| `data.timezone` | 原始卡池资料使用的整数时区偏移 |
| `data.pool.pool_gacha_type` | `char` 或 `weapon` |
| `data.pool.pool_type` | 角色为 `special`、`standard`、`beginner`、`rerun`、`extra`、`joint`；武器可省略，或使用 `normal`、`rerun` |
| `data.pool.pool_name` | 卡池名称 |
| `data.pool.up6_name` | UP 六星物品名称；没有 UP 的角色常驻/新手池为空字符串 |
| `data.pool.rotate_reward_item_list` | `extra` / `joint` 多 UP 池的信物名称数组，如 `["甲的信物", "乙的信物"]` |
| `data.pool.version_num` | 可选的官方卡池版本字符串，保留重构池版本 |
| `data.pool.all` | 物品列表：`id`、`name`、`rarity`；武器可带 `type` |

| `data.pool` 展示字段 | 说明 |
| --- | --- |
| `up6_image` / `up6_banner` | 官方返回的图片/横幅地址，保留数据兼容，界面不渲染 |
| `up6_avatar` | 可选官方 UP 头像地址；当前界面优先使用本地头像 |
| `up5_name` / `up5_image` | 可选五星展示信息 |
| `up6_item_name` | 可选角色信物名称 |
| `rotate_image` / `rotate_list` | 可选轮换图和 `{ name, times, image? }` 列表 |
| `once_reward_name` / `rotate_reward_name` | 可选的一次性与轮换奖励名称 |
| `hard_guarantee_char_list` | 可选的官方保证角色列表 |
| `ticket_name` / `ticket_ten_name` | 可选寻访凭证名称 |
| `link_char_pool_name` | 可选关联角色池名称 |
| `gift_weapon_name` / `gift_weapon_box_name` / `gift_weapon_reward_name` | 可选武器赠礼名称 |
| `gift_content` | 可选 `{ type, name }` 礼物列表 |

生成、更新和运行时统一使用 `packages/pool-data` 的解析器检查物品唯一性、UP 引用及展示结构。维护工具只补充文件名和快照时区的要求，不再维护另一套字段格式。无效数据会阻止生成和构建，衍生文件只在整个目录校验通过后更新。

## 生成产物和开发流程

生成和更新入口统一位于 `packages/pool-data/tools/pools.mjs`。根目录的 `pools:generate`、`pools:check`、`pools:update`、`pools:assets:check` 和 `test:pools` 命令继续可用，实际工作由共享包执行。

- 桌面直接通过 `/game/pools/<poolId>.json` 按需加载本目录的 JSON；它们是受版本控制的源文件，构建不会覆盖或清理这些文件。
- API：`apps/api/src/generated/pool-catalog.ts`，编译进入 `apps/api/dist/generated/pool-catalog.js`。生产运行无需仓库的 `data` 目录或桌面 `public` 目录，只需正常 API 构建产物及其依赖。
- 标题头像映射：`apps/desktop/src/generated/pool-avatars.ts`，由卡池 UP ID 自动生成，和其他生成产物一样不提交。
- 桌面 build、Tauri build 和 `npm run dev` 会在启动前生成桌面资料。API 使用已提交的内嵌资料，独立安装、构建和启动均不访问桌面或仓库根目录。
- 所有生成命令会先构建共享解析包，首次检出无需手工准备解析器。开发服务器已在运行时修改元数据，需要重新运行 `npm run pools:generate`；API 的 Node watch 会跟随 TypeScript 重新编译后的文件重启，桌面刷新页面即可重新读取新数据。
- `npm run pools:check` 校验本目录数据，并检查 API 内嵌资料和头像映射是否一致，不改卡池数据或衍生文件。干净 checkout 尚无衍生产物时先运行 `npm run pools:generate`。
- 删除本目录中的卡池 JSON 后再次生成，会从 API 内嵌资料和头像映射中移除对应条目，不会重新创建卡池文件或删除头像。

排行榜按物品 ID 匹配 UP，包含有有效 UP 资料的新角色池及武器池。未知卡池不猜测 UP；每轮刷新汇总告警并按缓存重试规则补全。生成器只处理本地兜底快照，在线资料的获取与缓存由运行时代码完成。

### 多 UP 刷新与重构池累计次数的复现

在仓库根运行 `npm run test:pools`。回归用例从本目录读取 `joint_1_2_2.json`，保留第一份四人名单，复制后仅删除 `data.pool.rotate_reward_item_list`，把副本作为下一次官方响应。此前缓存和维护工具都接受了只剩一个 UP 的结果。测试分别检查过期缓存、旧版留下的单人缓存，以及临时目录中的快照文件。明确给出新名单或新版本的对照用例也在同一测试中。这个场景可以离线运行，模拟的是字段缺失。

在仓库根运行 `npm exec -w @efgachahelper/desktop -- vitest run src/features/endfield/endfieldApi.test.ts src/hooks/useEndfield.test.tsx src/lib/db.test.ts src/ui/pages/StatsPage/RerunCountsPanel.test.tsx src/ui/pages/SyncPage.test.tsx`，可验证官方累计接口、当次同步、SQLite 保存和统计页显示。测试中的次数是构造值。

接口可从官方 WebView `/page/gacha_char` 和 `/page/gacha_weapon` 的脚本核对。2026-12-02 查到的国服共享脚本是 `https://web.hycdn.cn/endfield/webview/_gacha/commons.a83b1c.js`。脚本向 `/api/record/char/rerun-counts`、`/api/record/weapon/rerun-counts` 传 `lang`、`token`、`server_id`，按卡池展示 `poolName` 和 `totalPullCount`。可在已登录的官方寻访页查看“累计寻访 / 累计申领”，和同一账号、同一池的桌面统计对照；武器按照原始抽数显示。接口不可用时，桌面保留上一次成功读取的次数和时间。
