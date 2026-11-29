# API 接口

所有路径以 `/api` 为前缀。此版本的服务端与桌面端配套全新部署。

| 能力           | 接口                                                                     |
| -------------- | ------------------------------------------------------------------------ |
| 验证码         | POST `/auth/send-code`，email/type，type 为 register/reset               |
| 注册/登录      | POST `/auth/register`、`/auth/login`，返回 user/accessToken/refreshToken |
| 刷新/登出      | POST `/auth/refresh`、`/auth/logout`，提交 refreshToken                  |
| 重置密码       | POST `/auth/reset-password`，email/code/newPassword                      |
| 用户           | GET `/me`、DELETE `/auth/account`                                        |
| 游戏账号       | GET/POST/DELETE `/sync/accounts`                                         |
| 上传           | POST `/sync/upload`，uid/region/hgUid?/records                           |
| 下载           | GET `/sync/download?uid=…&region=…&since=…`                              |
| 同步状态       | GET `/sync/status`                                                       |
| 删除云数据     | DELETE `/sync/all`                                                       |
| 排行榜         | GET `/leaderboard?type=total_pulls&limit=50`、`/leaderboard/all`         |
| 参与和隐私设置 | GET/PUT `/leaderboard/settings`                                          |

认证后的接口使用 Bearer access token。公开排行榜可以匿名访问；传入失效 token 返回 401。删除用户后，该用户的访问令牌和刷新令牌均不可再使用。

## 数据与同步

记录由数据库按云用户的游戏账号、category、seqId 唯一约束。游戏账号固定使用玩家角色 ID 与区服识别，不再自动迁移旧云端账号键，也不提供事后清理重复记录接口。

上传返回 uploaded、skipped、total 和 uploadedByCategory（character/weapon）。相同内容跳过，新增或修正计入准确的分类数量；整批写入发生错误时回滚，包括本批新建的账号。

下载按 updatedAt 增量返回，lastSyncAt 使用数据库时钟。边界包含相同时间的记录，客户端幂等合并。账号不存在时保持原游标，首次查询返回 Unix 起点，确保下次下载新账号的全部记录。

客户端按云用户和游戏账号保存下载游标，成功落库后才推进；每次同步发现云端新增账号。桌面记录的普通导入、官方拉取和云下载共用数据库写入接口，唯一约束直接阻止重复，写入异常向调用者传递。

删除云数据不会自动删除本地档案。排行榜每五分钟刷新；读取时使用当前参与和 UID 隐私设置，旧缓存不能覆盖新设置。
