import { isTauri } from '@tauri-apps/api/core';
import { fetch as tauriFetch } from '@tauri-apps/plugin-http';
import gt from 'semver/functions/gt';
import prerelease from 'semver/functions/prerelease';
import valid from 'semver/functions/valid';

export const GITHUB_RELEASES_URL = 'https://github.com/NuoXianTech/EndfieldGachaHelper/releases';
const LATEST_RELEASE_API =
  'https://api.github.com/repos/NuoXianTech/EndfieldGachaHelper/releases/latest';

export interface ReleaseInfo {
  version: string;
  url: string;
  body?: string;
  date?: string;
}

export async function checkGitHubRelease(currentVersion: string): Promise<ReleaseInfo | null> {
  const current = valid(currentVersion);
  if (!current) throw new Error('Invalid installed app version');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(new Error('GitHub request timed out')), 15_000);
  try {
    const request = isTauri() ? tauriFetch : fetch;
    const response = await request(LATEST_RELEASE_API, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });
    if (response.status === 403 || response.status === 429)
      throw new Error(
        `GitHub refused the request or rate limit was reached (HTTP ${response.status})`,
      );
    if (!response.ok) throw new Error(`GitHub release check failed (HTTP ${response.status})`);

    const data: unknown = await response.json();
    if (
      !data ||
      typeof data !== 'object' ||
      !('tag_name' in data) ||
      typeof data.tag_name !== 'string' ||
      !('draft' in data) ||
      typeof data.draft !== 'boolean' ||
      !('prerelease' in data) ||
      typeof data.prerelease !== 'boolean'
    )
      throw new Error('Invalid GitHub release response');

    const version = valid(data.tag_name.trim());
    if (!version) throw new Error('GitHub release tag is not a semantic version');
    if (data.draft || data.prerelease || prerelease(version) || !gt(version, current)) return null;

    // Keep the link on this repository even if remote metadata contains another URL.
    const release: ReleaseInfo = {
      version,
      url: `${GITHUB_RELEASES_URL}/tag/${encodeURIComponent(data.tag_name)}`,
    };
    if ('body' in data && typeof data.body === 'string') release.body = data.body;
    if ('published_at' in data && typeof data.published_at === 'string')
      release.date = data.published_at;
    return release;
  } finally {
    clearTimeout(timeout);
  }
}
