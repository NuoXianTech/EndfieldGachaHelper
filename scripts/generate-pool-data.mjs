import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createPoolArtifacts, readPoolCatalog } from './lib/pool-data.mjs';

const repositoryRoot = fileURLToPath(new URL('../', import.meta.url));

async function readIfPresent(file) {
  try { return await readFile(file, 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

export async function generatePoolData({ root = repositoryRoot, target = 'all', check = false } = {}) {
  if (!['all', 'api', 'desktop'].includes(target)) throw new Error(`Unknown generation target: ${target}`);
  const catalog = await readPoolCatalog(path.join(root, 'data/pools'));
  const { desktop, apiSource, avatarSource } = createPoolArtifacts(catalog);
  const expected = new Map();
  const stale = [];
  if (target !== 'desktop') expected.set(path.join(root, 'apps/api/src/generated/pool-catalog.ts'), apiSource);
  if (target !== 'api') {
    expected.set(path.join(root, 'apps/desktop/src/generated/pool-avatars.ts'), avatarSource);
    const outputDirectory = path.join(root, 'apps/desktop/public/data/pools');
    for (const [name, contents] of desktop) expected.set(path.join(outputDirectory, name), contents);
    let files = [];
    try { files = await readdir(outputDirectory, { withFileTypes: true }); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    for (const file of files) {
      if (file.isFile() && file.name.endsWith('.json') && !desktop.has(file.name)) stale.push(path.join(outputDirectory, file.name));
    }
  }
  const updates = [];
  for (const [file, contents] of expected) if (await readIfPresent(file) !== contents) updates.push([file, contents]);
  if (check && (updates.length || stale.length)) {
    throw new Error(`Generated pool data is missing or stale. Run npm run pools:generate.\n${[...updates.map(([file]) => file), ...stale].map(file => path.relative(root, file)).join('\n')}`);
  }
  if (!check) {
    for (const [file, contents] of updates) {
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, contents, 'utf8');
    }
    // This directory contains only generated metadata. Never remove the image directories.
    for (const file of stale) await unlink(file);
  }
  return { pools: catalog.length, updated: updates.length, removed: stale.length };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const argumentsList = process.argv.slice(2);
  if (argumentsList.some(value => value !== '--check' && !value.startsWith('--target='))) throw new Error('Usage: node scripts/generate-pool-data.mjs [--check] [--target=all|api|desktop]');
  const target = argumentsList.find(value => value.startsWith('--target='))?.slice('--target='.length) ?? 'all';
  const result = await generatePoolData({ target, check: argumentsList.includes('--check') });
  console.log(`Pool data ${argumentsList.includes('--check') ? 'verified' : 'generated'}: ${result.pools} pools, ${result.updated} updated, ${result.removed} obsolete files removed.`);
}
