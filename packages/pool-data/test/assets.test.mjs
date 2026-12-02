import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { readPoolCatalog, repositoryRoot } from '../tools/pools.mjs';

test('bundled pools and the complete local portrait library have valid PNG assets', async context => {
  const catalog = await readPoolCatalog();
  const publicDirectory = path.join(repositoryRoot, 'apps/desktop/public');
  const files = new Set();
  for (const { pool } of catalog.values()) {
    const directory = pool.pool_gacha_type === 'char' ? 'game/portraits/characters' : 'game/portraits/weapons';
    for (const item of pool.all) {
      assert.match(item.id, /^(?:chr|wpn)_[a-z0-9_]+$/, `Invalid portrait ID: ${item.id}`);
      files.add(path.join(directory, `${item.id}.png`));
    }
  }
  // Online records may refer to items not present in any bundled pool.
  for (const directory of ['game/portraits/characters', 'game/portraits/weapons']) {
    for (const file of await readdir(path.join(publicDirectory, directory))) {
      if (file.endsWith('.png')) files.add(path.join(directory, file));
    }
  }
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  for (const file of files) {
    const data = await readFile(path.join(publicDirectory, file));
    assert.ok(data.length >= 24 && data.subarray(0, 8).equals(signature) && data.readUInt32BE(16) > 0 && data.readUInt32BE(20) > 0, `${file}: invalid PNG`);
  }
  context.diagnostic(`${catalog.size} pools, ${files.size} portraits verified`);
});
