const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, readFile, writeFile, readdir } = require('node:fs/promises');
const path = require('node:path');
const { tmpdir } = require('node:os');
const { pathToFileURL } = require('node:url');
test('server package stands alone, excludes secrets and refuses to overwrite a deployment', async () => {
  const { stageServer, verifyStandalone } = await import(
    pathToFileURL(path.resolve(__dirname, '../scripts/package.mjs')).href
  );
  const temporary = await mkdtemp(path.join(tmpdir(), 'efgh-package-'));
  const output = path.join(temporary, 'server');
  await stageServer({ output });
  await verifyStandalone(output);
  const manifest = JSON.parse(await readFile(path.join(output, 'package.json'), 'utf8'));
  assert.equal(manifest.workspaces, undefined);
  assert.ok(manifest.dependencies['@efgachahelper/pool-data'].startsWith('file:vendor/'));
  const snapshot = 'vendor/pools.gz';
  assert.deepEqual(await readFile(path.join(output, snapshot)), await readFile(path.resolve(__dirname, '..', snapshot)));
  const files = await readdir(output, { recursive: true });
  assert.ok(files.some((name) => name.replaceAll('\\', '/') === 'console-dist/index.html'));
  assert.ok(files.some((name) => name.replaceAll('\\', '/') === 'admin/src/main.tsx'));
  assert.equal(
    files.some((name) => /node_modules|apps[\\/]desktop|userdata|\.key$/.test(name)),
    false,
  );
  await writeFile(path.join(output, '.env'), 'preserve-me');
  await assert.rejects(stageServer({ output }), { code: 'EEXIST' });
  assert.equal(await readFile(path.join(output, '.env'), 'utf8'), 'preserve-me');
  await assert.rejects(verifyStandalone(output), /Unexpected deployment content/);
});
