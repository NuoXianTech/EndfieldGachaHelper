export type Session = { username: string; csrfToken: string; expiresAt: string };
export type Page<T> = { items: T[]; total: number; page: number; pageSize: number };
export type User = {
  id: string;
  email: string;
  createdAt: string;
  disabledAt: string | null;
  leaderboardBlocked: boolean;
  leaderboardSettings: { participate: boolean; hideUid: boolean } | null;
  _count: { gameAccounts: number };
  records?: number;
  sessions?: number;
};
export type Account = {
  id: string;
  uid: string;
  region: string;
  createdAt: string;
  user: { id: string; email: string };
  _count: { gachaRecords: number };
};
export type RecordItem = {
  id: string;
  category: string;
  poolName: string;
  itemName: string;
  rarity: number;
  seqId: string;
  gachaTs: string;
  isFree: boolean | null;
};
export type Audit = {
  id: string;
  actor: string;
  action: string;
  targetType: string;
  targetId: string | null;
  summary: string;
  ip: string | null;
  createdAt: string;
};
export type Overview = {
  users: number;
  disabledUsers: number;
  accounts: number;
  records: number;
  participants: number;
  latestUsers: User[];
  recentActions: Audit[];
  service: {
    database: boolean;
    uptimeSeconds: number;
    environment: string;
    mailConfigured: boolean;
    now: string;
  };
};
export type Board = {
  type: string;
  entries: {
    rank: number;
    displayUid: string;
    region: string;
    value: number;
    uidHidden: boolean;
  }[];
  updatedAt: string | null;
  totalCount: number;
};
export type Boards = { totalPulls: Board; sixStarCount: Board; offBannerCount: Board };
export type Action = {
  title: string;
  description: string;
  endpoint: string;
  method: 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  confirmation?: string;
  danger?: boolean;
};
