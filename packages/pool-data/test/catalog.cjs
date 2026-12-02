const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createPoolResolver, parsePoolContent, isFeaturedItem } = require('../dist');

const context = { provider: 'hypergryph', serverId: '1' };
const response = (overrides = {}) => ({ code: 0, data: { pool: {
  pool_gacha_type: 'char', pool_name: 'Test banner', pool_type: 'special', up6_name: 'First', up6_image: '',
  all: [{ id: 'first', name: 'First', rarity: 6 }, { id: 'second', name: 'Second', rarity: 6 }], ...overrides,
} } });

test('single and multiple featured items use IDs; the rotation list is not the UP list', () => {
  const config = parsePoolContent(response({ rotate_list: [{ name: 'Second', times: 3 }] }));
  assert.equal(isFeaturedItem(config, { id: 'first', name: 'translated' }), true);
  assert.equal(isFeaturedItem(config, { id: 'second', name: 'First' }), false);
  const multi = parsePoolContent(response({ pool_type: 'extra', rotate_reward_item_list: ['First的信物', 'Second的信物'] }));
  assert.deepEqual(multi.pool.up6_ids, ['first', 'second']);
  assert.equal(isFeaturedItem(multi, { id: 'second', name: 'translated' }), true);
  assert.equal(parsePoolContent(response({ pool_type: 'extra', rotate_reward_item_list: ['First的信物', 'Missing的信物'] })), null);
  assert.equal(parsePoolContent(response({ all: [] })), null);
  assert.equal(parsePoolContent({ code: 40402, msg: 'Pool not found' }), null);
  assert.equal(parsePoolContent(response({ up6_name: '' })), null);
  assert.ok(parsePoolContent(response({ up6_name: '', pool_type: 'standard' })));
});

test('rejects incomplete multi-UP declarations and ambiguous featured names', () => {
  for (const rewards of [['First的信物', null], ['First的信物', 3], 'First的信物']) {
    assert.equal(parsePoolContent(response({ pool_type: 'extra', rotate_reward_item_list: rewards })), null);
  }
  assert.equal(parsePoolContent(response({ all: [{ id: 'first', name: 'First', rarity: 6 }, { id: 'other', name: 'First', rarity: 6 }] })), null);
});

test('runtime and maintenance share validation for malformed item, display and timezone fields', () => {
  for (const overrides of [
    { all: [{ id: 'first', name: 'First', rarity: 5 }] },
    { all: [{ id: 'first', name: 'First', rarity: 6, type: 0 }] },
    { all: [{ id: 'first', name: 'First', rarity: 6 }, { id: 'first', name: 'Duplicate', rarity: 6 }] },
    { pool_gacha_type: ['char'] },
    { up6_name: 123 }, { up6_banner: 123 }, { version_num: 'bad' },
    { rotate_list: 'bad' }, { rotate_list: [{ name: 'First', times: 0 }] },
    { rotate_list: [{ name: 'First', times: 2, image: 123 }] },
    { gift_content: 'bad' }, { gift_content: [{ name: 'Gift', type: -1 }] },
    { pool_gacha_type: 'weapon', pool_type: 'standard', up6_name: '' },
  ]) assert.equal(parsePoolContent(response(overrides)), null, JSON.stringify(overrides));
  for (const timezone of [null, '8', 15, -13, 1.5]) {
    const snapshot = response();
    snapshot.data.timezone = timezone;
    assert.equal(parsePoolContent(snapshot), null, String(timezone));
  }
  const snapshot = response({ pool_type: 'rerun', version_num: '3', rotate_list: [{ name: 'Second', times: 2, image: 'https://example.com/image.png' }] });
  snapshot.data.timezone = 8;
  assert.equal(parsePoolContent(snapshot).pool.version_num, '3');
});

function setup(overrides = {}) {
  const stored = new Map();
  const calls = [];
  let clock = 1_000_000_000;
  const options = {
    now: () => clock,
    read: async key => stored.get(key),
    write: async (key, value) => { stored.set(key, value); },
    fallback: async () => null,
    fetcher: async url => { calls.push(url); return Response.json(response()); },
    ...overrides,
  };
  return { resolver: createPoolResolver(options), options, stored, calls, advance: ms => { clock += ms; } };
}

test('deduplicates requests and persists data across resolver instances without mixing servers/providers/languages', async () => {
  const state = setup();
  const results = await Promise.all(Array.from({ length: 8 }, () => state.resolver.resolve('special_new', context)));
  assert.equal(state.calls.length, 1);
  assert.ok(results.every(config => config === results[0]));
  const restarted = createPoolResolver(state.options);
  assert.deepEqual(await restarted.resolve('special_new', context), results[0]);
  assert.equal(state.calls.length, 1);
  await restarted.resolve('special_new', { provider: 'gryphline', serverId: '2' });
  await restarted.resolve('special_new', { ...context, lang: 'en-us' });
  assert.equal(state.stored.size, 3);
  assert.equal(new URL(state.calls[1]).hostname, 'ef-webview.gryphline.com');
});

test('keeps stale authoritative metadata on failure, then retries; never permanently caches a missing pool', async () => {
  let online = true;
  let calls = 0;
  const state = setup({ fetcher: async () => { calls++; if (!online) throw new Error('offline'); return Response.json(response()); } });
  const first = await state.resolver.resolve('special_new', context);
  state.advance(86_400_001);
  online = false;
  assert.equal(await state.resolver.resolve('special_new', context), first);
  assert.equal(await state.resolver.resolve('special_new', context), first);
  assert.equal(calls, 2);
  assert.equal(await state.resolver.resolve('special_missing', context), null);
  online = true;
  state.advance(300_001);
  assert.ok(await state.resolver.resolve('special_missing', context));
});

test('uses server 1 for CN weapon details and preserves the international server', async () => {
  const state = setup();
  await state.resolver.resolve('weaponbox_new', { provider: 'hypergryph', serverId: '2' });
  await state.resolver.resolve('weaponbox_new', { provider: 'gryphline', serverId: '3' });
  assert.equal(new URL(state.calls[0]).searchParams.get('server_id'), '1');
  assert.equal(new URL(state.calls[1]).searchParams.get('server_id'), '3');
});

test('uses bundled metadata offline and does not overwrite it with malformed UP data', async () => {
  const bundled = parsePoolContent(response());
  const state = setup({ fallback: async () => bundled, fetcher: async () => Response.json(response({ up6_name: 'missing' })) });
  assert.equal(await state.resolver.resolve('special_old', context), bundled);
  assert.equal(state.stored.size, 0);
  assert.equal(await state.resolver.resolve('../escape', context), null);
});

test('corrupt or unavailable storage does not discard valid online data', async () => {
  const state = setup({ read: async () => ({ schemaVersion: 1, fetchedAt: 1_000_000_000, config: { pool: {} } }), write: async () => { throw new Error('disk full'); } });
  assert.ok(await state.resolver.resolve('special_new', context));
  assert.ok(await state.resolver.resolve('special_new', context));
  assert.equal(state.calls.length, 1);
});

test('caps simultaneous official requests and propagates cancellation without caching a failure', async () => {
  let active = 0;
  let maximum = 0;
  const state = setup({ fetcher: async () => {
    maximum = Math.max(maximum, ++active);
    await new Promise(resolve => setTimeout(resolve, 5));
    active--;
    return Response.json(response());
  } });
  await Promise.all(Array.from({ length: 10 }, (_, i) => state.resolver.resolve(`special_${i}`, context)));
  assert.equal(maximum, 3);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(state.resolver.resolve('special_cancelled', context, controller.signal), { name: 'AbortError' });
  assert.ok(await state.resolver.resolve('special_cancelled', context));
});

test('a queued cancellation settles before the occupied requests finish', async () => {
  const releases = [];
  const state = setup({ fetcher: () => new Promise(resolve => releases.push(() => resolve(Response.json(response())))) });
  const busy = Array.from({ length: 3 }, (_, i) => state.resolver.resolve(`special_busy_${i}`, context));
  while (releases.length < 3) await new Promise(resolve => setImmediate(resolve));
  const controller = new AbortController();
  const queued = state.resolver.resolve('special_queued', context, controller.signal);
  const outcome = queued.then(() => 'resolved', error => error.name);
  await new Promise(resolve => setImmediate(resolve));
  controller.abort();
  try {
    assert.equal(await Promise.race([outcome, new Promise(resolve => setTimeout(() => resolve('still waiting'), 50))]), 'AbortError');
  } finally {
    releases.forEach(release => release());
    await Promise.all(busy);
    await outcome;
  }
});

test('a transient bundled-file failure is retried instead of poisoning the fallback cache', async () => {
  let fallbackCalls = 0;
  const fallback = parsePoolContent(response());
  const state = setup({
    fetcher: async () => { throw new Error('offline'); },
    fallback: async () => { if (++fallbackCalls === 1) throw new Error('temporary read failure'); return fallback; },
  });
  assert.equal(await state.resolver.resolve('special_old', context), null);
  state.advance(300_001);
  assert.equal(await state.resolver.resolve('special_old', context), fallback);
  assert.equal(fallbackCalls, 2);
});

test('joint_1_2_2: refreshing without the reward list preserves all four featured IDs', async () => {
  const snapshot = require('../../../apps/desktop/public/data/pools/joint_1_2_2.json');
  const complete = parsePoolContent(snapshot);
  assert.equal(complete.pool.up6_ids.length, 4);
  const incoming = structuredClone(snapshot);
  const state = setup({ fetcher: async () => Response.json(incoming) });
  await state.resolver.resolve('joint_1_2_2', context);
  const persisted = [...state.stored.values()][0];
  state.advance(86_400_001);
  delete incoming.data.pool.rotate_reward_item_list;
  const restarted = createPoolResolver(state.options);
  const refreshed = await restarted.resolve('joint_1_2_2', context);
  assert.deepEqual(refreshed.pool.up6_ids, complete.pool.up6_ids);
  assert.deepEqual([...state.stored.values()][0], persisted);
  // An explicit one-item roster is an authoritative change, even for the same version.
  incoming.data.pool.rotate_reward_item_list = [snapshot.data.pool.rotate_reward_item_list[0]];
  state.advance(300_001);
  assert.equal((await restarted.resolve('joint_1_2_2', context)).pool.up6_ids.length, 1);
});

test('an older installation with four UPs already cached as one recovers from its bundled snapshot', async () => {
  const snapshot = require('../../../apps/desktop/public/data/pools/joint_1_2_2.json');
  const partial = structuredClone(snapshot);
  delete partial.data.pool.rotate_reward_item_list;
  const complete = parsePoolContent(snapshot);
  const state = setup({
    read: async () => ({ schemaVersion: 1, fetchedAt: 1_000_000_000, config: parsePoolContent(partial) }),
    fallback: async () => complete, fetcher: async () => Response.json(partial),
  });
  assert.deepEqual((await state.resolver.resolve('joint_1_2_2', context)).pool.up6_ids, complete.pool.up6_ids);
  assert.equal(state.stored.size, 0);
});

test('a version change must be explicit and newer to replace a known roster without a list', () => {
  const { canRefreshPool } = require('../dist');
  const snapshot = structuredClone(require('../../../apps/desktop/public/data/pools/joint_1_2_2.json'));
  snapshot.data.pool.version_num = '9';
  const known = parsePoolContent(snapshot);
  delete snapshot.data.pool.rotate_reward_item_list;
  for (const version of [undefined, '8', '9', '10']) {
    if (version === undefined) delete snapshot.data.pool.version_num;
    else snapshot.data.pool.version_num = version;
    assert.equal(canRefreshPool(known, parsePoolContent(snapshot)), version === '10');
  }
});
