export type PoolContext = {
  provider: 'hypergryph' | 'gryphline';
  serverId: string;
  lang?: string;
};

export type PoolItem = { id: string; name: string; rarity: number; type?: number };
const optionalTextFields = [
  'pool_type', 'version_num', 'up6_banner', 'up6_avatar', 'up5_name', 'up5_image',
  'up6_item_name', 'rotate_image', 'ticket_name', 'ticket_ten_name', 'link_char_pool_name',
  'gift_weapon_name', 'gift_weapon_box_name', 'gift_weapon_reward_name', 'once_reward_name', 'rotate_reward_name',
] as const;

type OptionalPoolText = Partial<Record<(typeof optionalTextFields)[number], string>>;

export type PoolConfig = {
  pool: OptionalPoolText & {
    pool_gacha_type: 'char' | 'weapon';
    pool_name: string;
    up6_name: string;
    up6_image: string;
    up6_ids: string[];
    rotate_list?: Array<{ name: string; times: number; image?: string }>;
    rotate_reward_item_list?: string[];
    hard_guarantee_char_list?: string[];
    gift_content?: Array<{ type: number; name: string }>;
    all: PoolItem[];
  };
};

function object(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function isNonEmptyText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

/** Both bundled snapshots and official responses enter through this validator. */
export function parsePoolContent(value: unknown): PoolConfig | null {
  const response = object(value);
  const data = object(response?.data);
  const raw = object(data?.pool);
  if (response?.code !== 0 || !raw || (raw.pool_gacha_type !== 'char' && raw.pool_gacha_type !== 'weapon')) return null;
  if (data?.timezone !== undefined && (typeof data.timezone !== 'number' || !Number.isInteger(data.timezone) || data.timezone < -12 || data.timezone > 14)) return null;
  if (!isNonEmptyText(raw.pool_name) || !Array.isArray(raw.all) || raw.all.length === 0) return null;
  const all: PoolItem[] = [];
  const ids = new Set<string>();
  for (const value of raw.all) {
    const item = object(value);
    if (!item || !isNonEmptyText(item.id) || !isNonEmptyText(item.name) ||
      typeof item.rarity !== 'number' || !Number.isInteger(item.rarity) || item.rarity < 3 || item.rarity > 6 || ids.has(item.id)) return null;
    if (item.type !== undefined && !isPositiveInteger(item.type)) return null;
    ids.add(item.id);
    all.push({ id: item.id, name: item.name, rarity: item.rarity, ...(typeof item.type === 'number' ? { type: item.type } : {}) });
  }
  const pool: PoolConfig['pool'] = {
    pool_gacha_type: raw.pool_gacha_type,
    pool_name: raw.pool_name,
    up6_name: '',
    up6_image: '',
    up6_ids: [], all,
  };
  for (const key of ['up6_name', 'up6_image', ...optionalTextFields] as const) {
    const value = raw[key];
    if (value === undefined) continue;
    if (typeof value !== 'string') return null;
    pool[key] = value;
  }
  if (pool.version_num !== undefined && !/^(?:\d+)?$/.test(pool.version_num)) return null;
  if (raw.rotate_list !== undefined) {
    if (!Array.isArray(raw.rotate_list)) return null;
    pool.rotate_list = [];
    for (const value of raw.rotate_list) {
      const item = object(value);
      if (!item || !isNonEmptyText(item.name) || !isPositiveInteger(item.times) ||
        (item.image !== undefined && typeof item.image !== 'string')) return null;
      pool.rotate_list.push({ name: item.name, times: item.times, ...(typeof item.image === 'string' ? { image: item.image } : {}) });
    }
  }
  if (raw.gift_content !== undefined) {
    if (!Array.isArray(raw.gift_content)) return null;
    pool.gift_content = [];
    for (const value of raw.gift_content) {
      const item = object(value);
      if (!item || !isNonEmptyText(item.name) || !isPositiveInteger(item.type)) return null;
      pool.gift_content.push({ name: item.name, type: item.type });
    }
  }
  // Special/joint banners may feature several operators. Never treat the ordinary
  // rotation list (which also includes off-banner operators) as the UP list.
  if (raw.rotate_reward_item_list !== undefined) {
    if (!Array.isArray(raw.rotate_reward_item_list) || !raw.rotate_reward_item_list.every(isNonEmptyText)) return null;
    pool.rotate_reward_item_list = raw.rotate_reward_item_list;
  }
  if (raw.hard_guarantee_char_list !== undefined) {
    if (!Array.isArray(raw.hard_guarantee_char_list) || !raw.hard_guarantee_char_list.every(value => typeof value === 'string')) return null;
    pool.hard_guarantee_char_list = raw.hard_guarantee_char_list;
  }
  const rewards = pool.pool_type === 'extra' || pool.pool_type === 'joint' ? pool.rotate_reward_item_list ?? [] : [];
  const names = rewards.length ? rewards.map(name => name.replace(/的信物$/, '').trim()) : [pool.up6_name.trim()].filter(Boolean);
  const matches = names.map(name => all.filter(item => item.rarity === 6 && item.name === name));
  // Partial/malformed UP information must not become an authoritative off-banner rule.
  if (matches.some(items => items.length !== 1)) return null;
  pool.up6_ids = [...new Set(matches.flatMap(items => items.map(item => item.id)))];
  if (!pool.up6_ids.length && !(pool.pool_gacha_type === 'char' && ['standard', 'beginner'].includes(pool.pool_type ?? ''))) return null;
  for (const key of ['up6_image', 'up6_banner', 'up6_avatar', 'up5_image', 'rotate_image'] as const) {
    const url = pool[key];
    if (url && !/^https:\/\//i.test(url)) pool[key] = '';
  }
  return { pool };
}

/** A missing rotation list is not evidence that a known multi-UP pool became single-UP. */
export function canRefreshPool(previous: PoolConfig | null | undefined, incoming: PoolConfig): boolean {
  if (!previous) return true;
  const before = previous.pool;
  const after = incoming.pool;
  if (before.up6_ids.length && !after.up6_ids.length) return false;
  if (before.up6_ids.length < 2 || after.up6_ids.length >= 2) return true;
  if (after.rotate_reward_item_list?.length && (after.pool_type === 'extra' || after.pool_type === 'joint')) return true;
  return !!before.version_num && !!after.version_num && BigInt(after.version_num) > BigInt(before.version_num);
}

export function isFeaturedItem(config: PoolConfig | null, item: { id?: string | undefined; name: string }): boolean {
  if (!config) return false;
  if (item.id) return config.pool.up6_ids.includes(item.id);
  return config.pool.all.some(entry => config.pool.up6_ids.includes(entry.id) && entry.name === item.name);
}

export function poolCacheKey(poolId: string, context: PoolContext): string {
  return JSON.stringify([context.provider, context.serverId, context.lang ?? 'zh-cn', poolId]);
}
