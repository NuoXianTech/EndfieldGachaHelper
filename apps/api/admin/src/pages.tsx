import { useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  RefreshCw,
  Users,
  Database,
  Layers,
  Trophy,
  Ban,
  ShieldCheck,
  KeyRound,
  Trash2,
} from 'lucide-react';
import { date, number, recordDate, useResource } from './api';
import { Badge, Button, Empty, Loading, Pagination, SearchBar, Title } from './components';
import type {
  Account,
  Action,
  Audit,
  Board,
  Boards,
  Overview,
  Page,
  RecordItem,
  User,
} from './types';

type Props = { revision: number; refresh: () => void; act: (action: Action) => void };
export function OverviewPage({
  revision,
  refresh,
  openUser,
}: Props & { openUser: (id: string) => void }) {
  const { data, loading, error } = useResource<Overview>('overview', revision);
  return (
    <>
      <Title
        title="运行总览"
        description="账号、云端档案与服务运行情况。"
        actions={
          <Button onClick={refresh}>
            <RefreshCw size={15} />
            刷新
          </Button>
        }
      />
      {loading || !data ? (
        <Loading error={error} retry={refresh} />
      ) : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-neutral-200 bg-neutral-200 xl:grid-cols-4">
            {[
              {
                label: '同步用户',
                value: data.users,
                note: `${data.disabledUsers} 个已禁用`,
                Icon: Users,
              },
              { label: '游戏账号', value: data.accounts, note: '已建立的云端档案', Icon: Database },
              { label: '寻访记录', value: data.records, note: '干员与武器记录', Icon: Layers },
              {
                label: '参与排行',
                value: data.participants,
                note: '当前有效参与用户',
                Icon: Trophy,
              },
            ].map(({ label, value, note, Icon }) => (
              <div key={label} className="bg-white p-6">
                <div className="mb-6 flex justify-between text-sm text-neutral-500">
                  <span>{label}</span>
                  <Icon size={17} />
                </div>
                <div className="text-4xl font-semibold tracking-tight tabular-nums">
                  {number(value)}
                </div>
                <p className="mt-2 text-xs text-neutral-400">{note}</p>
              </div>
            ))}
          </div>
          <div className="mb-6 flex flex-wrap items-center gap-x-8 gap-y-3 rounded-lg bg-neutral-900 px-6 py-5 text-sm text-white">
            <span className="flex items-center gap-2 font-medium">
              <span className="size-2 rounded-full bg-lime-300" />
              数据库已连接
            </span>
            <span className="text-neutral-400">
              运行{' '}
              <strong className="font-normal text-white">
                {Math.floor(data.service.uptimeSeconds / 3600)} 小时{' '}
                {Math.floor(data.service.uptimeSeconds / 60) % 60} 分钟
              </strong>
            </span>
            <span className="text-neutral-400">
              邮件{' '}
              <strong className="font-normal text-white">
                {data.service.mailConfigured ? '已配置' : '未配置'}
              </strong>
            </span>
            <span className="ml-auto font-mono text-xs text-neutral-500">
              {data.service.environment}
            </span>
          </div>
          <div className="grid items-start gap-6 xl:grid-cols-2">
            <section className="panel">
              <h2 className="panel-title">最近注册</h2>
              {data.latestUsers.length ? (
                data.latestUsers.map((user) => (
                  <button
                    key={user.id}
                    className="flex w-full items-center justify-between border-t border-neutral-100 p-5 text-left hover:bg-neutral-50"
                    onClick={() => openUser(user.id)}
                  >
                    <div>
                      <p className="break-all text-sm font-medium">{user.email}</p>
                      <p className="mt-1 text-xs text-neutral-400">{date(user.createdAt)}</p>
                    </div>
                    <ArrowUpRight size={16} className="shrink-0 text-neutral-400" />
                  </button>
                ))
              ) : (
                <Empty>还没有注册用户</Empty>
              )}
            </section>
            <section className="panel">
              <h2 className="panel-title">最近操作</h2>
              {data.recentActions.length ? (
                data.recentActions.map((log) => (
                  <div key={log.id} className="border-t border-neutral-100 p-5">
                    <p className="text-sm">{log.summary}</p>
                    <p className="mt-1 text-xs text-neutral-400">
                      {log.actor} · {date(log.createdAt)}
                    </p>
                  </div>
                ))
              ) : (
                <Empty>暂无管理操作</Empty>
              )}
            </section>
          </div>
        </>
      )}
    </>
  );
}

export function UsersPage({
  revision,
  refresh,
  openUser,
}: Props & { openUser: (id: string) => void }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('all');
  const { data, loading, error } = useResource<Page<User>>(
    `users?${new URLSearchParams({ search, status, page: String(page) })}`,
    revision,
  );
  return (
    <>
      <Title title="用户管理" description="管理同步账号、登录会话与排行榜资格。" />
      <div className="mb-5">
        <SearchBar
          placeholder="搜索邮箱或用户 ID"
          onSearch={(value) => {
            setSearch(value);
            setPage(1);
          }}
        >
          <select
            className="field w-auto"
            aria-label="用户状态"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
          >
            <option value="all">全部状态</option>
            <option value="active">正常</option>
            <option value="disabled">已禁用</option>
          </select>
        </SearchBar>
      </div>
      {loading || !data ? (
        <Loading error={error} retry={refresh} />
      ) : (
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table>
              <thead>
                <tr>
                  <th>用户</th>
                  <th>状态</th>
                  <th>游戏账号</th>
                  <th>排行榜</th>
                  <th>注册时间</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.items.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <div className="font-medium">{user.email}</div>
                      <div className="mt-1 font-mono text-xs text-neutral-400">{user.id}</div>
                    </td>
                    <td>
                      <Badge warning={!!user.disabledAt}>
                        {user.disabledAt ? '已禁用' : '正常'}
                      </Badge>
                    </td>
                    <td>{user._count.gameAccounts}</td>
                    <td>
                      {user.leaderboardBlocked ? (
                        <Badge warning>已限制</Badge>
                      ) : user.leaderboardSettings?.participate ? (
                        '已参与'
                      ) : (
                        '未参与'
                      )}
                    </td>
                    <td className="text-xs text-neutral-500">{date(user.createdAt)}</td>
                    <td>
                      <Button onClick={() => openUser(user.id)}>
                        管理
                        <ArrowUpRight size={14} />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.total && <Empty>没有找到符合条件的用户</Empty>}
          <Pagination {...data} onChange={setPage} />
        </div>
      )}
    </>
  );
}

export function UserPage({
  id,
  back,
  revision,
  refresh,
  act,
  openAccount,
}: Props & { id: string; back: () => void; openAccount: (account: Account) => void }) {
  const { data: user, loading, error } = useResource<User>(`users/${id}`, revision);
  if (loading || !user)
    return (
      <>
        <Button onClick={back}>
          <ArrowLeft size={15} />
          返回用户
        </Button>
        <div className="mt-6">
          <Loading error={error} retry={refresh} />
        </div>
      </>
    );
  return (
    <>
      <Button className="mb-5" onClick={back}>
        <ArrowLeft size={15} />
        返回用户
      </Button>
      <Title
        title={user.email}
        description={`用户 ID · ${user.id}`}
        actions={<Badge warning={!!user.disabledAt}>{user.disabledAt ? '已禁用' : '正常'}</Badge>}
      />
      <div className="panel mb-6 p-6">
        <div className="mb-6 grid grid-cols-2 gap-5 text-sm lg:grid-cols-4">
          <div>
            <p className="text-neutral-400">注册时间</p>
            <p className="mt-2">{date(user.createdAt)}</p>
          </div>
          <div>
            <p className="text-neutral-400">云端记录</p>
            <p className="mt-2 text-xl font-semibold">{number(user.records ?? 0)}</p>
          </div>
          <div>
            <p className="text-neutral-400">有效登录会话</p>
            <p className="mt-2 text-xl font-semibold">{user.sessions}</p>
          </div>
          <div>
            <p className="text-neutral-400">排行榜资格</p>
            <p className="mt-2">{user.leaderboardBlocked ? '已限制' : '正常'}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3 border-t border-neutral-100 pt-5">
          <Button
            onClick={() =>
              act({
                title: user.disabledAt ? '启用用户' : '禁用用户',
                description: user.disabledAt
                  ? '恢复用户登录和同步权限。'
                  : '禁用后立即撤销所有登录会话，用户将无法登录或同步。云端数据保留。',
                endpoint: `users/${id}/state`,
                method: 'PUT',
                body: { disabled: !user.disabledAt },
                danger: !user.disabledAt,
              })
            }
          >
            {user.disabledAt ? <ShieldCheck size={15} /> : <Ban size={15} />}
            {user.disabledAt ? '启用用户' : '禁用用户'}
          </Button>
          <Button
            onClick={() =>
              act({
                title: '撤销登录会话',
                description: '立即使该用户全部访问令牌和刷新令牌失效。用户需要重新登录。',
                endpoint: `users/${id}/revoke`,
                method: 'POST',
              })
            }
          >
            <KeyRound size={15} />
            撤销会话
          </Button>
          <Button
            onClick={() =>
              act({
                title: user.leaderboardBlocked ? '恢复排行资格' : '限制排行资格',
                description: user.leaderboardBlocked
                  ? '恢复后，用户仍需主动参与排行榜。'
                  : '将用户从排行榜移除；用户无法自行解除此限制。',
                endpoint: `users/${id}/ranking`,
                method: 'PUT',
                body: { blocked: !user.leaderboardBlocked },
              })
            }
          >
            <Trophy size={15} />
            {user.leaderboardBlocked ? '恢复排行资格' : '限制排行资格'}
          </Button>
          <Button
            danger
            className="sm:ml-auto"
            onClick={() =>
              act({
                title: '删除用户',
                description: '永久删除此用户、所有游戏账号和云端记录。此操作不可撤销。',
                endpoint: `users/${id}`,
                method: 'DELETE',
                confirmation: user.email,
                danger: true,
              })
            }
          >
            <Trash2 size={15} />
            删除用户
          </Button>
        </div>
      </div>
      <AccountsPage
        revision={revision}
        refresh={refresh}
        act={act}
        userId={id}
        openAccount={openAccount}
        embedded
      />
    </>
  );
}

export function AccountsPage({
  revision,
  refresh,
  act,
  userId = '',
  openAccount,
  embedded = false,
}: Props & { userId?: string; openAccount: (account: Account) => void; embedded?: boolean }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const { data, loading, error } = useResource<Page<Account>>(
    `accounts?${new URLSearchParams({ search, userId, page: String(page) })}`,
    revision,
  );
  return (
    <>
      {!embedded && (
        <Title
          title="云端档案"
          description="按游戏账号查看寻访记录。删除云端数据后，客户端可能在下次同步时重新上传。"
        />
      )}
      <div className="mb-5">
        <SearchBar
          placeholder="搜索游戏 UID 或用户邮箱"
          onSearch={(value) => {
            setSearch(value);
            setPage(1);
          }}
        />
      </div>
      {loading || !data ? (
        <Loading error={error} retry={refresh} />
      ) : (
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table>
              <thead>
                <tr>
                  <th>游戏 UID</th>
                  <th>所属用户</th>
                  <th>区服</th>
                  <th>记录数</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((account) => (
                  <tr key={account.id}>
                    <td className="font-mono">{account.uid}</td>
                    <td>{account.user.email}</td>
                    <td>
                      {account.region.startsWith('gryphline@') ? '国际服' : '国服'} ·{' '}
                      {account.region}
                    </td>
                    <td>{number(account._count.gachaRecords)}</td>
                    <td>
                      <div className="flex gap-2">
                        <Button onClick={() => openAccount(account)}>查看记录</Button>
                        <Button
                          danger
                          aria-label={`删除账号 ${account.uid}`}
                          onClick={() =>
                            act({
                              title: '删除游戏账号',
                              description: '永久删除该游戏账号及全部云端记录。本地数据不受影响。',
                              endpoint: `accounts/${account.id}`,
                              method: 'DELETE',
                              confirmation: account.uid,
                              danger: true,
                            })
                          }
                        >
                          <Trash2 size={14} />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.total && <Empty>暂无游戏账号</Empty>}
          <Pagination {...data} onChange={setPage} />
        </div>
      )}
    </>
  );
}

export function RecordsPage({
  account,
  back,
  revision,
  refresh,
  act,
}: Props & { account: Account; back: () => void }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState('');
  const params = new URLSearchParams({ search, page: String(page), accountId: account.id });
  if (category) params.set('category', category);
  const { data, loading, error } = useResource<Page<RecordItem>>(`records?${params}`, revision);
  return (
    <>
      <Button className="mb-5" onClick={back}>
        <ArrowLeft size={15} />
        返回档案
      </Button>
      <Title
        title={`寻访记录 · ${account.uid}`}
        description={`${account.user.email} · ${account.region}`}
      />
      <div className="mb-5">
        <SearchBar
          placeholder="搜索物品、卡池或记录序号"
          onSearch={(value) => {
            setSearch(value);
            setPage(1);
          }}
        >
          <select
            className="field w-auto"
            aria-label="记录类型"
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
              setPage(1);
            }}
          >
            <option value="">全部类型</option>
            <option value="character">干员</option>
            <option value="weapon">武器</option>
          </select>
        </SearchBar>
      </div>
      {loading || !data ? (
        <Loading error={error} retry={refresh} />
      ) : (
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table>
              <thead>
                <tr>
                  <th>物品</th>
                  <th>卡池</th>
                  <th>序号</th>
                  <th>寻访时间</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {data.items.map((record) => (
                  <tr key={record.id}>
                    <td>
                      <p className="font-medium">{record.itemName}</p>
                      <p className="mt-1 text-xs text-neutral-500">
                        {record.rarity} 星 · {record.category === 'character' ? '干员' : '武器'}
                        {record.isFree ? ' · 免费' : ''}
                      </p>
                    </td>
                    <td>{record.poolName}</td>
                    <td className="font-mono text-xs">{record.seqId}</td>
                    <td className="text-xs text-neutral-500">{recordDate(record.gachaTs)}</td>
                    <td>
                      <Button
                        danger
                        aria-label={`删除记录 ${record.seqId}`}
                        onClick={() =>
                          act({
                            title: '删除记录',
                            description: `删除「${record.itemName}」的这条云端记录。本地记录仍可重新上传。`,
                            endpoint: `records/${record.id}`,
                            method: 'DELETE',
                            confirmation: record.seqId,
                            danger: true,
                          })
                        }
                      >
                        <Trash2 size={14} />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.total && <Empty>没有符合条件的记录</Empty>}
          <Pagination {...data} onChange={setPage} />
        </div>
      )}
    </>
  );
}

export function RankingPage({ revision, refresh, act }: Props) {
  const { data, loading, error } = useResource<Boards>('leaderboards', revision);
  const [selected, setSelected] = useState<keyof Boards>('totalPulls');
  const labels: Record<keyof Boards, string> = {
    totalPulls: '累计抽数',
    sixStarCount: '六星数量',
    offBannerCount: '歪数统计',
  };
  const board: Board | undefined = data?.[selected];
  return (
    <>
      <Title
        title="排行榜"
        description="仅展示主动参与且具备资格的用户。限制排行资格可在用户详情中设置。"
        actions={
          <Button
            onClick={() =>
              act({
                title: '刷新排行榜',
                description: '重新计算三个榜单，完成后立即更新。',
                endpoint: 'leaderboards/refresh',
                method: 'POST',
              })
            }
          >
            <RefreshCw size={15} />
            立即刷新
          </Button>
        }
      />
      <div className="mb-5 flex flex-wrap gap-2">
        {(Object.keys(labels) as (keyof Boards)[]).map((key) => (
          <Button
            key={key}
            className={selected === key ? 'bg-neutral-900! text-white! border-neutral-900!' : ''}
            onClick={() => setSelected(key)}
          >
            {labels[key]}
          </Button>
        ))}
      </div>
      {loading || !board ? (
        <Loading error={error} retry={refresh} />
      ) : (
        <div className="panel">
          <div className="flex justify-between border-b border-neutral-200 p-5 text-xs text-neutral-500">
            <span>当前 {board.totalCount} 条</span>
            <span>更新于 {date(board.updatedAt)}</span>
          </div>
          <div className="overflow-x-auto">
            <table>
              <thead>
                <tr>
                  <th>名次</th>
                  <th>游戏 UID</th>
                  <th>区服</th>
                  <th>{labels[selected]}</th>
                </tr>
              </thead>
              <tbody>
                {board.entries.map((entry) => (
                  <tr key={entry.rank}>
                    <td className="font-mono">{String(entry.rank).padStart(2, '0')}</td>
                    <td className="font-mono">
                      {entry.displayUid}
                      {entry.uidHidden && (
                        <span className="ml-2 font-sans text-xs text-neutral-400">已隐藏</span>
                      )}
                    </td>
                    <td>{entry.region}</td>
                    <td className="font-semibold">{number(entry.value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!board.entries.length && <Empty>暂无排行数据</Empty>}
        </div>
      )}
    </>
  );
}

export function LogsPage({ revision, refresh }: Props) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const { data, loading, error } = useResource<Page<Audit>>(
    `logs?${new URLSearchParams({ search, page: String(page) })}`,
    revision,
  );
  return (
    <>
      <Title
        title="操作日志"
        description="记录管理员登录及数据管理操作。日志不包含密码或登录令牌。"
      />
      <div className="mb-5">
        <SearchBar
          placeholder="搜索操作内容或目标 ID"
          onSearch={(value) => {
            setSearch(value);
            setPage(1);
          }}
        />
      </div>
      {loading || !data ? (
        <Loading error={error} retry={refresh} />
      ) : (
        <div className="panel overflow-hidden">
          <div className="overflow-x-auto">
            <table>
              <thead>
                <tr>
                  <th>操作</th>
                  <th>管理员</th>
                  <th>目标</th>
                  <th>来源 IP</th>
                  <th>时间</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((log) => (
                  <tr key={log.id}>
                    <td>
                      <div>{log.summary}</div>
                      <div className="mt-1 font-mono text-xs text-neutral-400">{log.action}</div>
                    </td>
                    <td>{log.actor}</td>
                    <td className="max-w-48 break-all font-mono text-xs text-neutral-500">
                      {log.targetId ?? '—'}
                    </td>
                    <td className="font-mono text-xs">{log.ip ?? '—'}</td>
                    <td className="whitespace-nowrap text-xs text-neutral-500">
                      {date(log.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!data.total && <Empty>暂无操作日志</Empty>}
          <Pagination {...data} onChange={setPage} />
        </div>
      )}
    </>
  );
}
