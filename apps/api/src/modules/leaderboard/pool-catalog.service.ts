import { Injectable, Logger } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { readFile, mkdir, rename, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import { createPoolResolver, type CachedPool, type PoolConfig, type PoolContext } from '@efgachahelper/pool-data';

let bundled: Record<string, PoolConfig> | undefined;

export function getBundledPoolConfig(poolId: string): PoolConfig | null {
  if (!bundled) {
    const file = path.resolve(__dirname, '../../../vendor/pools.gz');
    bundled = JSON.parse(gunzipSync(readFileSync(file)).toString('utf8')) as Record<string, PoolConfig>;
  }
  return Object.hasOwn(bundled, poolId) ? bundled[poolId] ?? null : null;
}

@Injectable()
export class PoolCatalogService {
  private readonly logger = new Logger(PoolCatalogService.name);
  private readonly filename = path.resolve(process.env.POOL_CACHE_PATH || '.cache/pools.json');
  private readonly entries = new Map<string, unknown>();
  private loaded: Promise<void> | undefined;
  private writes: Promise<void> = Promise.resolve();
  private readonly catalog = createPoolResolver({
    fetcher: (url, init) => fetch(url, init),
    read: async key => { await this.load(); return this.entries.get(key); },
    write: async (key, value) => this.save(key, value),
    fallback: poolId => Promise.resolve(getBundledPoolConfig(poolId)),
    onError: (poolId, error) => this.logger.warn(`卡池 ${poolId} 在线资料或缓存不可用，尝试旧资料: ${String(error)}`),
  });

  private load(): Promise<void> {
    this.loaded ??= readFile(this.filename, 'utf8').then(text => {
      const data: unknown = JSON.parse(text);
      if (data && typeof data === 'object' && !Array.isArray(data)) {
        for (const [key, value] of Object.entries(data)) this.entries.set(key, value);
      }
    }).catch((error: unknown) => {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') this.logger.warn(`读取卡池缓存失败: ${String(error)}`);
    });
    return this.loaded;
  }

  private async save(key: string, value: CachedPool): Promise<void> {
    await this.load();
    this.entries.set(key, value);
    const task = this.writes.catch(() => {}).then(async () => {
      await mkdir(path.dirname(this.filename), { recursive: true });
      const temporary = `${this.filename}.${process.pid}.tmp`;
      await writeFile(temporary, JSON.stringify(Object.fromEntries(this.entries)), 'utf8');
      await rename(temporary, this.filename);
    });
    this.writes = task;
    await task;
  }

  resolve(poolId: string, region: string) {
    const international = region.startsWith('gryphline@');
    const context: PoolContext = {
      provider: international ? 'gryphline' : 'hypergryph',
      serverId: international ? region.slice('gryphline@'.length) : region === 'default' ? '1' : region,
      lang: 'zh-cn',
    };
    return this.catalog.resolve(poolId, context);
  }
}
