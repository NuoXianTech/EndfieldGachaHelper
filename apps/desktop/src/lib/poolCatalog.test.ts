// @vitest-environment node
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { expect, it, vi } from 'vitest';

const transport = vi.hoisted(() => ({ getDB: vi.fn(), fetcher: vi.fn() }));
vi.mock('./db', () => ({ getDB: transport.getDB }));
vi.mock('./tauriHttp', () => ({ tauriFetcher: transport.fetcher }));

it('stores official metadata in SQLite and restores it after a module restart without networking', async () => {
  const sqlite = new DatabaseSync(':memory:');
  const bind = (values: SQLInputValue[]) => Object.fromEntries(values.map((value, index) => [`$${index + 1}`, value]));
  transport.getDB.mockResolvedValue({
    execute: (sql: string, values: SQLInputValue[] = []) => Promise.resolve(values.length ? sqlite.prepare(sql).run(bind(values)) : sqlite.prepare(sql).run()),
    select: (sql: string, values: SQLInputValue[]) => Promise.resolve(sqlite.prepare(sql).all(bind(values))),
  });
  const data = { code: 0, data: { pool: { pool_gacha_type: 'weapon', pool_type: 'normal', pool_name: 'New banner', up6_name: 'Weapon', up6_image: '', all: [{ id: 'weapon_new', name: 'Weapon', rarity: 6 }] } } };
  transport.fetcher.mockResolvedValue(Response.json(data));
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 404 })));
  try {
    const first = await import('./poolCatalog');
    expect(first.getPoolContext({ uid: 'legacy', serverId: 'default', channelName: 'legacy', roles: [], addedAt: 0 }).serverId).toBe('1');
    const context = { provider: 'gryphline' as const, serverId: '2' };
    const config = await first.loadPoolConfig('weaponbox_new', context);
    expect(config?.pool.up6_ids).toEqual(['weapon_new']);
    expect(sqlite.prepare('SELECT COUNT(*) AS count FROM pool_metadata').get()?.count).toBe(1);
    vi.resetModules();
    transport.fetcher.mockRejectedValue(new Error('offline'));
    const restarted = await import('./poolCatalog');
    expect(await restarted.loadPoolConfig('weaponbox_new', context)).toEqual(config);
    expect(transport.fetcher).toHaveBeenCalledTimes(1);
  } finally {
    vi.unstubAllGlobals();
    sqlite.close();
  }
});
