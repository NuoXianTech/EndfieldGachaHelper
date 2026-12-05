import { access, copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const apiRoot = fileURLToPath(new URL('../', import.meta.url));
async function copyTree(source, destination, extensions) {
  await mkdir(destination, { recursive: true });
  for (const entry of await readdir(source, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || ['node_modules', 'userdata', 'releases'].includes(entry.name))
      continue;
    if (entry.isSymbolicLink()) throw new Error(`Refusing symlink: ${entry.name}`);
    const from = path.join(source, entry.name),
      to = path.join(destination, entry.name);
    if (entry.isDirectory()) await copyTree(from, to, extensions);
    else if (extensions.some((extension) => entry.name.endsWith(extension)))
      await copyFile(from, to);
  }
}
export async function stageServer({ root = apiRoot, output }) {
  for (const file of ['dist/main.js', 'console-dist/index.html', 'package-lock.json'])
    await access(path.join(root, file));
  await mkdir(path.dirname(output), { recursive: true });
  await mkdir(output); // Never overwrite .env or userdata in an existing deployment.
  for (const [directory, extensions] of Object.entries({
    src: ['.ts'],
    dist: ['.js', '.d.ts', '.html', '.css', '.svg'],
    'console-dist': ['.js', '.html', '.css', '.svg'],
    admin: ['.ts', '.tsx', '.mts', '.json', '.html', '.css', '.svg'],
    prisma: ['.prisma', '.sql', '.toml'],
    vendor: ['.tgz'],
    scripts: ['.mjs'],
    test: ['.cjs'],
  })) {
    await copyTree(path.join(root, directory), path.join(output, directory), extensions);
  }
  for (const file of [
    'vendor/pools.gz',
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    'nest-cli.json',
    'eslint.config.mjs',
    '.env.example',
    '.gitignore',
    'README.md',
    'LICENSE',
  ]) {
    await copyFile(path.join(root, file), path.join(output, file));
  }
  await verifyStandalone(output);
}
export async function verifyStandalone(directory) {
  await access(path.join(directory, 'vendor/pools.gz'));
  const manifest = JSON.parse(await readFile(path.join(directory, 'package.json'), 'utf8'));
  const lock = JSON.parse(await readFile(path.join(directory, 'package-lock.json'), 'utf8'));
  if (manifest.workspaces) throw new Error('Server must not declare workspaces');
  for (const [name, value] of Object.entries(lock.packages)) {
    if (
      value.link ||
      name.startsWith('apps/') ||
      name.startsWith('packages/') ||
      value.resolved?.includes('../')
    )
      throw new Error(`External workspace dependency: ${name}`);
  }
  async function inspect(folder) {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      if (
        /^(node_modules|userdata|\.env|\.git|\.cache)$|\.(key|pem|password|exe|png|jpg|db)$/i.test(
          entry.name,
        ) ||
        entry.isSymbolicLink()
      )
        throw new Error(`Unexpected deployment content: ${entry.name}`);
      if (entry.isDirectory()) await inspect(path.join(folder, entry.name));
    }
  }
  await inspect(directory);
}
async function main() {
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d+Z$/, 'Z');
  const directory = path.join(apiRoot, 'releases', stamp);
  await stageServer({ output: path.join(directory, 'server') });
  const { version } = JSON.parse(
    await readFile(path.join(directory, 'server', 'package.json'), 'utf8'),
  );
  const archive = path.join(directory, `EndfieldGachaHelper-server_${version}.tar.gz`);
  const result = spawnSync('tar', ['-czf', archive, '-C', directory, 'server'], {
    stdio: 'inherit',
  });
  if (result.status !== 0) throw new Error('tar failed');
  const hash = createHash('sha256')
    .update(await readFile(archive))
    .digest('hex');
  await writeFile(`${archive}.sha256`, `${hash}  ${path.basename(archive)}\n`);
  console.log(`Upload only: ${archive}`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href)
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
