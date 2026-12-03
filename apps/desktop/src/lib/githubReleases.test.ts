import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { checkGitHubRelease } from './githubReleases';

const fixture = vi.hoisted(() => ({ native: false, nativeFetch: vi.fn<typeof fetch>() }));
vi.mock('@tauri-apps/api/core', () => ({ isTauri: () => fixture.native }));
vi.mock('@tauri-apps/plugin-http', () => ({ fetch: fixture.nativeFetch }));
const request = vi.fn<typeof fetch>();
const release = {
  tag_name: 'v0.6.0',
  draft: false,
  prerelease: false,
  body: 'Release notes',
  published_at: '2026-12-03T00:00:00Z',
  html_url: 'https://untrusted.example/download',
};
beforeEach(() => {
  fixture.native = false;
  request.mockReset().mockResolvedValue(Response.json(release));
  fixture.nativeFetch.mockReset().mockResolvedValue(Response.json(release));
  vi.stubGlobal('fetch', request);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('reads the latest official release and keeps its download link on the configured repository', async () => {
  expect(await checkGitHubRelease('0.5.2')).toEqual({
    version: '0.6.0',
    body: release.body,
    date: release.published_at,
    url: 'https://github.com/NuoXianTech/EndfieldGachaHelper/releases/tag/v0.6.0',
  });
  expect(request.mock.calls[0]?.[0]).toBe(
    'https://api.github.com/repos/NuoXianTech/EndfieldGachaHelper/releases/latest',
  );
});

it.each([
  ['0.5.9', 'v0.5.10', true],
  ['0.5.2', '0.5.2', false],
  ['0.6.0', 'v0.5.2', false],
  ['0.6.0-rc.1', 'v0.6.0', true],
  ['0.6.0+local', 'v0.6.0', false],
  ['0.5.2', 'v0.6.0-beta.1', false],
])('compares %s with %s using semantic version ordering', async (current, tag, available) => {
  request.mockResolvedValueOnce(Response.json({ ...release, tag_name: tag }));
  expect((await checkGitHubRelease(current)) !== null).toBe(available);
});

it.each([{ draft: true }, { prerelease: true }])(
  'ignores non-public or preview releases: %j',
  async (flags) => {
    request.mockResolvedValueOnce(Response.json({ ...release, ...flags }));
    expect(await checkGitHubRelease('0.5.2')).toBeNull();
  },
);

it.each([403, 404, 429, 500])('does not report HTTP %s as up to date', async (status) => {
  request.mockResolvedValueOnce(new Response(null, { status }));
  await expect(checkGitHubRelease('0.5.2')).rejects.toThrow(`HTTP ${status}`);
});

it.each([null, {}, { ...release, tag_name: 'release-latest' }])(
  'rejects malformed metadata: %j',
  async (data) => {
    request.mockResolvedValueOnce(Response.json(data));
    await expect(checkGitHubRelease('0.5.2')).rejects.toThrow();
  },
);

it('uses the native HTTP transport in the desktop app', async () => {
  fixture.native = true;
  expect(await checkGitHubRelease('0.5.2')).not.toBeNull();
  expect(fixture.nativeFetch).toHaveBeenCalledTimes(1);
  expect(request).not.toHaveBeenCalled();
});

it('aborts a stalled check and clears its timeout', async () => {
  vi.useFakeTimers();
  request.mockImplementationOnce(
    (_url, options) =>
      new Promise<Response>((_resolve, reject) => {
        options?.signal?.addEventListener('abort', () => reject(new Error('request aborted')), {
          once: true,
        });
      }),
  );
  const pending = expect(checkGitHubRelease('0.5.2')).rejects.toThrow('request aborted');
  await vi.advanceTimersByTimeAsync(15_000);
  await pending;
  expect(vi.getTimerCount()).toBe(0);
});

it('propagates a network failure instead of reporting no update', async () => {
  request.mockRejectedValueOnce(new TypeError('offline'));
  await expect(checkGitHubRelease('0.5.2')).rejects.toThrow('offline');
});
