import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const displayFields = {
  featuredImage: 'up6_image', fiveStarName: 'up5_name', fiveStarImage: 'up5_image',
  featuredTokenName: 'up6_item_name', rotationImage: 'rotate_image', ticketName: 'ticket_name',
  tenPullTicketName: 'ticket_ten_name', rotation: 'rotate_list',
  linkedCharacterPoolName: 'link_char_pool_name', giftWeaponName: 'gift_weapon_name',
  giftBoxName: 'gift_weapon_box_name', giftRewardName: 'gift_weapon_reward_name', gifts: 'gift_content',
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

export function validatePoolCatalog(pools) {
  assert(Array.isArray(pools) && pools.length > 0, 'Pool catalog must not be empty');
  const ids = new Set();
  for (const pool of pools) {
    object(pool, 'pool');
    const label = `Pool ${String(pool.id)}`;
    knownKeys(pool, ['schemaVersion', 'id', 'category', 'poolType', 'name', 'featuredItemId', 'timezone', 'display', 'items'], label);
    assert(pool.schemaVersion === 1, `${label}: unsupported schemaVersion`);
    assert(typeof pool.id === 'string' && /^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/.test(pool.id), `${label}: invalid id`);
    assert(!ids.has(pool.id), `${label}: duplicate id`);
    ids.add(pool.id);
    assert(['character', 'weapon'].includes(pool.category), `${label}: invalid category`);
    const validTypes = pool.category === 'character' ? ['special', 'standard', 'beginner'] : ['weapon'];
    assert(validTypes.includes(pool.poolType), `${label}: poolType does not match category`);
    text(pool.name, `${label}.name`);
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
    const featured = pool.items.find(item => item.id === pool.featuredItemId);
    if (pool.featuredItemId !== null) {
      assert(featured?.rarity === 6, `${label}: featuredItemId must reference a six-star item`);
      assert(pool.items.filter(item => item.name === featured.name).length === 1, `${label}: ambiguous featured item name`);
    } else {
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
          knownKeys(item, ['name', numberKey], `${label}.display.${key}`);
          text(item.name, `${label}.display.${key}.name`);
          assert(Number.isInteger(item[numberKey]) && item[numberKey] > 0, `${label}.display.${key}: invalid ${numberKey}`);
        }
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
    let pool;
    try { pool = JSON.parse(await readFile(path.join(directory, file), 'utf8')); }
    catch (error) { throw new Error(`Cannot read pool metadata ${file}`, { cause: error }); }
    assert(file === `${pool.id}.json`, `${file}: filename must match pool id`);
    return pool;
  }));
  return validatePoolCatalog(pools);
}

export function createPoolArtifacts(input) {
  const pools = validatePoolCatalog(input);
  const desktop = new Map();
  const api = {};
  for (const entry of pools) {
    const featured = entry.items.find(item => item.id === entry.featuredItemId);
    const pool = {
      pool_gacha_type: entry.category === 'character' ? 'char' : 'weapon',
      pool_name: entry.name,
      ...(entry.category === 'character' ? { pool_type: entry.poolType } : {}),
      up6_name: featured?.name ?? '',
    };
    for (const [key, value] of Object.entries(entry.display)) pool[displayFields[key]] = value;
    pool.all = entry.items;
    desktop.set(`${entry.id}.json`, JSON.stringify({ code: 0, data: { pool, timezone: entry.timezone }, msg: '' }, null, 2) + '\n');
    api[entry.id] = { category: entry.category, poolType: entry.poolType, featuredItemId: entry.featuredItemId, featuredItemName: featured?.name ?? null };
  }
  const apiSource = `// Generated by scripts/generate-pool-data.mjs. Edit data/pools/*.json instead.\n\n` +
    `export type PoolMetadata = {\n  category: 'character' | 'weapon';\n  poolType: 'special' | 'standard' | 'beginner' | 'weapon';\n  featuredItemId: string | null;\n  featuredItemName: string | null;\n};\n\n` +
    `const pools: Readonly<Record<string, Readonly<PoolMetadata>>> = ${JSON.stringify(api, null, 2)};\n\n` +
    `export function getPoolMetadata(poolId: string): Readonly<PoolMetadata> | null {\n  return Object.hasOwn(pools, poolId) ? pools[poolId] ?? null : null;\n}\n`;
  return { desktop, apiSource };
}
