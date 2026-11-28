// @vitest-environment node
import { readFile, readdir } from 'node:fs/promises';
import { afterEach, expect, it, vi } from 'vitest';
import { loadPoolConfig, isUpItem } from './poolUtils';

afterEach(() => { vi.unstubAllGlobals(); });

it('loads generated pool metadata and recognizes the featured item for every pool', async () => {
  const directory = new URL('../../public/data/pools/', import.meta.url);
  const files = (await readdir(directory)).filter(file => file.endsWith('.json'));
  const fetchMock = vi.fn(async (url: string) => {
    expect(url).toMatch(/^\/data\/pools\/[a-z0-9_]+\.json$/);
    return new Response(await readFile(new URL(url.split('/').at(-1)!, directory), 'utf8'), { status: 200 });
  });
  vi.stubGlobal('fetch', fetchMock);
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) {
    const config = await loadPoolConfig(file.slice(0, -5));
    expect(config).not.toBeNull();
    const featured = config!.pool.all.find(item => item.name === config!.pool.up6_name);
    expect(featured?.rarity).toBe(6);
    expect(isUpItem(featured!.name, config)).toBe(true);
    expect(isUpItem('not-the-featured-item', config)).toBe(false);
    expect(await loadPoolConfig(file.slice(0, -5))).toBe(config);
  }
  expect(fetchMock).toHaveBeenCalledTimes(files.length);
});

it('keeps unknown pool metadata unavailable instead of making up UP information', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 404 })));
  const config = await loadPoolConfig('special_unknown_999');
  expect(config).toBeNull();
  expect(isUpItem('any-item', config)).toBe(false);
});
