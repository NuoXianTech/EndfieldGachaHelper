import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { poolDirectory, readPoolCatalog } from './lib/pool-data.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const publicDirectory = path.join(root, 'apps/desktop/public');
const pools = await readPoolCatalog(path.join(root, poolDirectory));
const files = new Set();
for (const pool of pools) {
  for (const item of pool.items) files.add(path.join(pool.category === 'character' ? 'charimg' : 'wpnimg', `${item.id}.png`));
}
const referencedCharacters = [...files].filter(file => file.startsWith('charimg')).length;
// Online records may refer to operators absent from the bundled pool snapshots.
// Keep and validate the entire portrait library independently of those snapshots.
for (const directory of ['charimg', 'wpnimg']) {
  for (const filename of await readdir(path.join(publicDirectory, directory))) {
    if (filename.endsWith('.png')) files.add(path.join(directory, filename));
  }
}
const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
for (const file of files) {
  const data = await readFile(path.join(publicDirectory, file));
  if (data.length < 24 || !data.subarray(0, 8).equals(signature) || !data.readUInt32BE(16) || !data.readUInt32BE(20)) throw new Error(`${file}: invalid PNG`);
}
console.log(JSON.stringify({
  pools: pools.length,
  characterImages: [...files].filter(file => file.startsWith('charimg')).length,
  charactersReferencedBySnapshots: referencedCharacters,
  weaponImages: [...files].filter(file => file.startsWith('wpnimg')).length,
}, null, 2));
