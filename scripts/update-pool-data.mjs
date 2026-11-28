import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import poolData from '@efgachahelper/pool-data';
import { createPoolArtifacts, poolDirectory, readPoolCatalog, poolContentToSource } from './lib/pool-data.mjs';
import { generatePoolData } from './generate-pool-data.mjs';

const repositoryRoot = fileURLToPath(new URL('../', import.meta.url));

/** Explicit public IDs only; no login credentials, ID guessing, or deletion of old snapshots. */
export async function updatePoolData({ root = repositoryRoot, poolIds = [], fetcher = fetch } = {}) {
  for (const id of poolIds) {
    if (!/^[a-z][a-z0-9]*(?:_[a-z0-9]+)+$/.test(id) || id.length > 160) throw new Error(`Invalid pool ID: ${id}`);
  }
  const directory = path.join(root, poolDirectory);
  const existing = await readPoolCatalog(directory);
  const ids = [...new Set([...existing.map(pool => pool.id), ...poolIds])].sort();
  const result = { added: [], updated: [], unchanged: [], unavailable: [], failed: [] };
  for (const id of ids) {
    const query = new URLSearchParams({ lang: 'zh-cn', pool_id: id, server_id: '1' });
    let source;
    try {
      const response = await fetcher(`https://ef-webview.hypergryph.com/api/content?${query}`, { signal: AbortSignal.timeout(12000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const json = await response.json();
      if (json.code === 40402) { result.unavailable.push(id); continue; }
      source = poolContentToSource(id, json, poolData.parsePoolContent(json));
    } catch (error) {
      result.failed.push({ id, reason: error.message });
      continue;
    }
    const filename = path.join(directory, `${id}.json`);
    let previous;
    try { previous = await readFile(filename, 'utf8'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    const contents = createPoolArtifacts([source]).desktop.get(`${id}.json`);
    if (previous?.replace(/\r\n/g, '\n') === contents) result.unchanged.push(id);
    else {
      await writeFile(filename, contents, 'utf8');
      result[previous === undefined ? 'added' : 'updated'].push(id);
    }
  }
  await generatePoolData({ root });
  return result;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const result = await updatePoolData({ poolIds: process.argv.slice(2) });
  console.log(JSON.stringify(result, null, 2));
  if (result.failed.length) process.exitCode = 1;
}
