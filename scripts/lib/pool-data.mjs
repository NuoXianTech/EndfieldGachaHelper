import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import poolData from '@efgachahelper/pool-data';

export const poolDirectory = 'apps/desktop/public/data/pools';

const displayFields = {
  featuredImage: 'up6_image', fiveStarName: 'up5_name', fiveStarImage: 'up5_image',
  featuredBanner: 'up6_banner',
  featuredAvatar: 'up6_avatar',
  featuredTokenName: 'up6_item_name', rotationImage: 'rotate_image', ticketName: 'ticket_name',
  tenPullTicketName: 'ticket_ten_name', rotation: 'rotate_list',
  linkedCharacterPoolName: 'link_char_pool_name', giftWeaponName: 'gift_weapon_name',
  giftBoxName: 'gift_weapon_box_name', giftRewardName: 'gift_weapon_reward_name', gifts: 'gift_content',
  onceRewardName: 'once_reward_name', rotationRewardName: 'rotate_reward_name',
  hardGuaranteeCharacters: 'hard_guarantee_char_list',
};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function object(value, label) {
  assert(value !== null && typeof value === 'object' && !Array.isArray(value), `${label}: expected an object`);
}

function text(value, label) {
  assert(typeof value === 'string' && value.trim().length > 0, `${label}: expected a non-empty string`);
}

function knownKeys(value, allowed, label) {
  for (const key of Object.keys(value)) assert(allowed.includes(key), `${label}: unknown field ${key}`);
}

export function getFeaturedItemIds(pool) {
  return pool.featuredItemIds ?? (pool.featuredItemId === null ? [] : [pool.featuredItemId]);
}

export function validatePoolCatalog(pools) {
  assert(Array.isArray(pools) && pools.length > 0, 'Pool catalog must not be empty');
  const ids = new Set();
  for (const pool of pools) {
    object(pool, 'pool');
    const label = `Pool ${String(pool.id)}`;
    knownKeys(pool, ['schemaVersion', 'id', 'category', 'poolType', 'name', 'featuredItemId', 'featuredItemIds', 'versionNum', 'timezone', 'display', 'items'], label);
    assert(pool.schemaVersion === 1, `${label}: unsupported schemaVersion`);
    assert(typeof pool.id === 'string' && /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/.test(pool.id), `${label}: invalid id`);
    assert(!ids.has(pool.id), `${label}: duplicate id`);
    ids.add(pool.id);
    assert(['character', 'weapon'].includes(pool.category), `${label}: invalid category`);
    const validTypes = pool.category === 'character' ? ['special', 'standard', 'beginner', 'rerun', 'extra', 'joint'] : ['weapon', 'normal', 'rerun'];
    assert(validTypes.includes(pool.poolType), `${label}: poolType does not match category`);
    text(pool.name, `${label}.name`);
    if (pool.versionNum !== undefined) assert(typeof pool.versionNum === 'string' && /^(?:\d+)?$/.test(pool.versionNum), `${label}: invalid versionNum`);
    assert(Number.isInteger(pool.timezone) && pool.timezone >= -12 && pool.timezone <= 14, `${label}: invalid timezone`);
    assert(Array.isArray(pool.items) && pool.items.length > 0, `${label}: items must not be empty`);
    const itemIds = new Set();
    for (const item of pool.items) {
      object(item, `${label}.items`);
      knownKeys(item, ['id', 'name', 'rarity', 'type'], `${label}.items`);
      text(item.id, `${label}.items.id`);
      text(item.name, `${label}.items.name`);
      assert(!itemIds.has(item.id), `${label}: duplicate item id ${item.id}`);
      itemIds.add(item.id);
      assert(Number.isInteger(item.rarity) && item.rarity >= 3 && item.rarity <= 6, `${label}: invalid item rarity`);
      if (item.type !== undefined) assert(Number.isInteger(item.type) && item.type > 0, `${label}: invalid item type`);
    }
    assert(Object.hasOwn(pool, 'featuredItemId') !== Object.hasOwn(pool, 'featuredItemIds'), `${label}: use either featuredItemId or featuredItemIds`);
    if (Object.hasOwn(pool, 'featuredItemIds')) {
      assert(Array.isArray(pool.featuredItemIds) && pool.featuredItemIds.length >= 2, `${label}: featuredItemIds must contain multiple UP items`);
      assert(pool.category === 'character' && ['extra', 'joint'].includes(pool.poolType), `${label}: multiple UP items require an extra/joint character pool`);
      assert(new Set(pool.featuredItemIds).size === pool.featuredItemIds.length, `${label}: duplicate featuredItemIds`);
    }
    const featuredIds = getFeaturedItemIds(pool);
    for (const id of featuredIds) {
      const featured = pool.items.find(item => item.id === id);
      assert(featured?.rarity === 6, `${label}: featuredItemId(s) must reference a six-star item`);
      assert(pool.items.filter(item => item.name === featured.name).length === 1, `${label}: ambiguous featured item name`);
    }
    if (!featuredIds.length) {
      assert(['standard', 'beginner'].includes(pool.poolType), `${label}: featuredItemId is required for UP pools`);
    }
    object(pool.display, `${label}.display`);
    knownKeys(pool.display, Object.keys(displayFields), `${label}.display`);
    assert(typeof pool.display.featuredImage === 'string', `${label}.display.featuredImage: expected a string`);
    for (const [key, value] of Object.entries(pool.display)) {
      if (key === 'rotation' || key === 'gifts') {
        assert(Array.isArray(value), `${label}.display.${key}: expected an array`);
        for (const item of value) {
          object(item, `${label}.display.${key}`);
          const numberKey = key === 'rotation' ? 'times' : 'type';
          knownKeys(item, key === 'rotation' ? ['name', numberKey, 'image'] : ['name', numberKey], `${label}.display.${key}`);
          text(item.name, `${label}.display.${key}.name`);
          assert(Number.isInteger(item[numberKey]) && item[numberKey] > 0, `${label}.display.${key}: invalid ${numberKey}`);
          if (item.image !== undefined) assert(typeof item.image === 'string', `${label}.display.${key}: invalid image`);
        }
      } else if (key === 'hardGuaranteeCharacters') {
        assert(Array.isArray(value) && value.every(item => typeof item === 'string'), `${label}.display.${key}: expected an array of strings`);
      } else {
        assert(typeof value === 'string', `${label}.display.${key}: expected a string`);
      }
    }
  }
  return [...pools].sort((a, b) => a.id.localeCompare(b.id, 'en'));
}

export async function readPoolCatalog(directory) {
  const files = (await readdir(directory)).filter(file => file.endsWith('.json')).sort();
  const pools = await Promise.all(files.map(async file => {
    let response;
    try { response = JSON.parse(await readFile(path.join(directory, file), 'utf8')); }
    catch (error) { throw new Error(`Cannot read pool metadata ${file}`, { cause: error }); }
    return poolContentToSource(file.slice(0, -5), response, poolData.parsePoolContent(response));
  }));
  return validatePoolCatalog(pools);
}

export function createPoolArtifacts(input) {
  const pools = validatePoolCatalog(input);
  const desktop = new Map();
  const configs = {};
  const avatars = {};
  for (const entry of pools) {
    const featuredIds = getFeaturedItemIds(entry);
    const featured = entry.items.find(item => item.id === featuredIds[0]);
    const pool = {
      pool_gacha_type: entry.category === 'character' ? 'char' : 'weapon',
      pool_name: entry.name,
      ...(entry.poolType === 'weapon' ? {} : { pool_type: entry.poolType }),
      ...(entry.versionNum === undefined ? {} : { version_num: entry.versionNum }),
      up6_name: featured?.name ?? '',
    };
    for (const [key, value] of Object.entries(entry.display)) pool[displayFields[key]] = value;
    pool.all = entry.items;
    if (featuredIds.length > 1) pool.rotate_reward_item_list = featuredIds.map(id => `${entry.items.find(item => item.id === id).name}的信物`);
    desktop.set(`${entry.id}.json`, JSON.stringify({ code: 0, data: { pool, timezone: entry.timezone }, msg: '' }, null, 2) + '\n');
    configs[entry.id] = { pool: { ...pool, up6_ids: featuredIds } };
    avatars[entry.id] = featuredIds;
  }
  const apiSource = `// Generated by scripts/generate-pool-data.mjs. Edit ${poolDirectory}/*.json instead.\n\n` +
    `import type { PoolConfig } from '@efgachahelper/pool-data';\n` +
    `const bundled: Record<string, PoolConfig> = ${JSON.stringify(configs, null, 2)};\n` +
    `export function getBundledPoolConfig(poolId: string): PoolConfig | null {\n  return Object.hasOwn(bundled, poolId) ? bundled[poolId] ?? null : null;\n}\n`;
  const avatarSource = `// Generated by scripts/generate-pool-data.mjs. Edit ${poolDirectory}/*.json instead.\n\n` +
    `export const poolAvatarIds: Readonly<Record<string, readonly string[]>> = ${JSON.stringify(avatars, null, 2)};\n`;
  return { desktop, apiSource, avatarSource };
}

/** Normalize a validated snapshot in memory for validation and derived artifacts. */
export function poolContentToSource(id, response, config) {
  assert(config, `${id}: invalid official pool content`);
  const { pool } = config;
  const display = {};
  for (const [key, field] of Object.entries(displayFields)) {
    if (pool[field] !== undefined) display[key] = pool[field];
  }
  if (display.gifts) display.gifts = display.gifts.map(({ type, name }) => ({ type, name }));
  const entry = {
    schemaVersion: 1,
    id,
    category: pool.pool_gacha_type === 'char' ? 'character' : 'weapon',
    poolType: pool.pool_type ?? (pool.pool_gacha_type === 'weapon' ? 'weapon' : undefined),
    name: pool.pool_name,
    ...(pool.up6_ids.length > 1 ? { featuredItemIds: pool.up6_ids } : { featuredItemId: pool.up6_ids[0] ?? null }),
    ...(pool.version_num === undefined ? {} : { versionNum: pool.version_num }),
    timezone: response.data.timezone,
    display,
    items: pool.all,
  };
  validatePoolCatalog([entry]);
  return entry;
}
