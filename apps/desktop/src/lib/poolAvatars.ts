import type { PoolConfig } from './poolUtils';

import { poolAvatarIds } from '../generated/pool-avatars';

export function getPoolAvatarIds(poolId: string, category: 'character' | 'weapon', config: PoolConfig | null): readonly string[] {
  const expectedType = category === 'character' ? 'char' : 'weapon';
  const prefix = category === 'character' ? 'chr_' : 'wpn_';
  if (config?.pool.pool_gacha_type === expectedType && config.pool.up6_ids.length) {
    return [...new Set(config.pool.up6_ids.filter(id => id.startsWith(prefix)))];
  }
  if (!Object.hasOwn(poolAvatarIds, poolId)) return [];
  return (poolAvatarIds[poolId] ?? []).filter(id => id.startsWith(prefix));
}
