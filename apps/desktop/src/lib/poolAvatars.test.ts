// @vitest-environment node
import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { getPoolAvatarIds } from './poolAvatars';

it('every supported post-1.0 banner avatar points to a local PNG', async () => {
  const versions = ['1_1_1', '1_1_2', '1_2_1', '1_3_1', '1_3_2', '1_4_1', '1_4_2', '1_5_1', '1_6_1', '1_6_2'];
  const banners: Array<[string, 'character' | 'weapon']> = versions.flatMap(version => [
    [`special_${version}`, 'character'],
    [`${version.startsWith('1_6') ? 'weaponbox' : 'weponbox'}_${version}`, 'weapon'],
  ] as Array<[string, 'character' | 'weapon']>);
  banners.push(['special_1_7_1', 'character'], ['joint_1_2_2', 'character'], ['rerun_chr_tangtang', 'character'], ['rerun_chr_yvonne', 'character'], ['rerun_wpn_tangtang', 'weapon'], ['rerun_wpn_yvonne', 'weapon']);
  for (const [poolId, category] of banners) {
    const ids = getPoolAvatarIds(poolId, category, null);
    expect(ids.length, poolId).toBeGreaterThan(0);
    for (const id of ids) {
      const contents = await readFile(new URL(`../../public/${category === 'character' ? 'game/portraits/characters' : 'game/portraits/weapons'}/${id}.png`, import.meta.url));
      expect(contents.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    }
  }
  expect(getPoolAvatarIds('__proto__', 'character', null)).toEqual([]);
  expect(getPoolAvatarIds('special_1_1_1', 'weapon', null)).toEqual([]);
});
