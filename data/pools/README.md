# 卡池元数据

这里是卡池数据的唯一维护位置，每个卡池一个 `<poolId>.json`。桌面端和 API 的数据由同一份源文件生成，不再分别维护 UP 名称。

## 新增或修改卡池

1. 复制同类卡池的 JSON，文件名必须与 `id` 一致。保留官方 ID 的原始拼写，例如 `weponbox_1_0_1`，不要改为 `weaponbox_1_0_1`。
2. 填写名称、分类、物品列表和展示信息。`featuredItemId` 必须引用 `items` 中的六星物品；UP 名称由该物品的 `name` 自动生成，不再单独填一份。
3. 新增图片时放在 `apps/desktop/public/content/<poolId>/up6_image.png`，沿用现有图片路径。图片是桌面素材，不是 API 运行依赖。
4. 在仓库根目录执行：

   ```sh
   npm run pools:generate
   npm run pools:check
   npm run test:pools
   npm run test -w @efgachahelper/api
   npm run test -w @efgachahelper/desktop
   ```

提交 `data/pools` 中的源文件和新增图片即可。生成文件被 Git 忽略，不能在生成文件中直接维护数据。

## 字段

| 字段 | 说明 |
| --- | --- |
| `schemaVersion` | 当前为 `1` |
| `id` | 官方卡池 ID，与文件名一致，仅允许小写字母、数字、下划线分段 |
| `category` | `character` 或 `weapon` |
| `poolType` | 角色为 `special`、`standard`、`beginner`；武器为 `weapon` |
| `name` | 卡池名称 |
| `featuredItemId` | UP 六星物品 ID；仅没有 UP 的角色常驻/新手池允许 `null` |
| `timezone` | 原始卡池资料使用的整数时区偏移 |
| `items` | 物品列表：`id`、`name`、`rarity`；武器可带 `type` |
| `display` | 展示信息，见下表 |

| `display` 字段 | 说明 |
| --- | --- |
| `featuredImage` | 原始 UP 图片地址，可为空字符串；桌面卡片仍使用已有本地图片 |
| `fiveStarName` / `fiveStarImage` | 可选五星展示信息 |
| `featuredTokenName` | 可选角色信物名称 |
| `rotationImage` / `rotation` | 可选轮换图和 `{ name, times }` 列表 |
| `ticketName` / `tenPullTicketName` | 可选寻访凭证名称 |
| `linkedCharacterPoolName` | 可选关联角色池名称 |
| `giftWeaponName` / `giftBoxName` / `giftRewardName` | 可选武器赠礼名称 |
| `gifts` | 可选 `{ type, name }` 礼物列表 |

生成器检查字段、重复 ID、分类对应关系、物品唯一性、UP 引用及展示结构。无效数据会阻止生成和构建，避免只更新一端或静默使用拼错的字段。

## 生成产物和开发流程

- 桌面：`apps/desktop/public/data/pools/<poolId>.json`，保持原有 `{ code, data: { pool, timezone }, msg }` 数据形状，通过 `/data/pools/<poolId>.json` 按需加载。已有 `/content/<poolId>/up6_image.png` 图片路径不变。
- API：`apps/api/src/generated/pool-catalog.ts`，编译进入 `apps/api/dist/generated/pool-catalog.js`。生产运行无需仓库的 `data` 目录或桌面 `public` 目录，只需正常 API 构建产物及其依赖。
- `npm run build`、单独 API/桌面 build、Tauri build、`npm run dev`、`npm run start:dev -w @efgachahelper/api` 会在启动前生成各自产物。
- 开发服务器已在运行时修改元数据，需要重新运行 `npm run pools:generate`；API 的 Node watch 会跟随 TypeScript 重新编译后的文件重启，桌面刷新页面即可重新读取新数据。
- `npm run pools:check` 只检查生成内容是否与源数据一致，不改文件。干净 checkout 尚无生成产物时先运行 `npm run pools:generate`。
- 删除卡池源文件后再次生成，会删除对应的旧桌面 JSON，不删除图片目录。

排行榜继续按原有名称匹配口径统计：角色限定池及所有武器池中，非 UP 六星计入“歪数”。未知卡池不猜测 UP；每轮刷新会汇总告警，提醒更新源数据并重新构建 API。生成器不联网更新游戏资料，新卡池仍需维护者核实后加入。
