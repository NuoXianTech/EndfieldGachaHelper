import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearDownloadCursors,
  downloadCursorKey,
  getDownloadCursor,
  saveDownloadCursors,
} from './downloadCursor';

beforeEach(() => localStorage.clear());

describe('cloud download cursors', () => {
  it('isolates users and game accounts and preserves other cursors on save', () => {
    const first = downloadCursorKey('user-A', 'game-A');
    const second = downloadCursorKey('user-B', 'game-A');
    const third = downloadCursorKey('user-A', 'game-B');
    saveDownloadCursors({ [first]: '2026-11-29T10:00:00.000Z' });
    expect(getDownloadCursor(second)).toBeUndefined();
    expect(getDownloadCursor(third)).toBeUndefined();
    saveDownloadCursors({ [second]: '2026-11-29T11:00:00.000Z' });
    expect(getDownloadCursor(first)).toBe('2026-11-29T10:00:00.000Z');
    expect(getDownloadCursor(second)).toBe('2026-11-29T11:00:00.000Z');
    clearDownloadCursors();
    expect(getDownloadCursor(first)).toBeUndefined();
    expect(getDownloadCursor(second)).toBeUndefined();
  });

  it.each(['null', '[]', '"string"', '{bad json', '{"account":123}', '{"account":"invalid"}'])(
    'recovers from malformed storage: %s',
    (raw) => {
      localStorage.setItem('efgh.sync.downloadCursors.v1', raw);
      expect(getDownloadCursor('account')).toBeUndefined();
      saveDownloadCursors({ account: '2026-11-29T10:00:00.000Z' });
      expect(getDownloadCursor('account')).toBe('2026-11-29T10:00:00.000Z');
    },
  );

  it('rejects invalid responses without replacing a successful cursor', () => {
    saveDownloadCursors({ account: '2026-11-29T10:00:00.000Z' });
    expect(() => saveDownloadCursors({ account: 'invalid' })).toThrow();
    expect(getDownloadCursor('account')).toBe('2026-11-29T10:00:00.000Z');
  });
});
