import { beforeEach, expect, it, vi } from 'vitest';
import { resolveAccountAppToken } from './endfieldCredentials';
import { clearAppToken, getAccountAppToken, saveAccountAppToken, saveAppToken } from '../../lib/storage/preferences';

const mocks = vi.hoisted(() => ({ bindings: vi.fn() }));
vi.mock('./endfieldApi', () => ({ fetchBindingList: mocks.bindings }));
const response = (...uids: string[]) => ({
  status: 0, data: { list: [{ appCode: 'endfield', bindingList: uids.map(uid => ({ uid })) }] },
});

beforeEach(() => {
  localStorage.clear();
  mocks.bindings.mockResolvedValue(response('A'));
});

it('migrates only a verified legacy credential and preserves newer per-account credentials', async () => {
  saveAppToken('hypergryph', 'legacy-A');
  saveAccountAppToken('hypergryph', 'B', 'new-B');
  mocks.bindings.mockResolvedValue(response('A', 'B'));
  expect(await resolveAccountAppToken('hypergryph', 'A')).toBe('legacy-A');
  expect(getAccountAppToken('hypergryph', 'A')).toBe('legacy-A');
  expect(getAccountAppToken('hypergryph', 'B')).toBe('new-B');
  expect(await resolveAccountAppToken('hypergryph', 'A')).toBe('legacy-A');
  expect(mocks.bindings).toHaveBeenCalledTimes(1);
  expect(mocks.bindings).toHaveBeenCalledWith('legacy-A', expect.objectContaining({ provider: 'hypergryph' }));
});

it('never assigns another account legacy credential to the selected account', async () => {
  saveAppToken('hypergryph', 'legacy-B');
  mocks.bindings.mockResolvedValue(response('B'));
  await expect(resolveAccountAppToken('hypergryph', 'A')).rejects.toThrow('重新添加该账号');
  expect(getAccountAppToken('hypergryph', 'A')).toBeNull();
  expect(await resolveAccountAppToken('hypergryph', 'B')).toBe('legacy-B');
});

it('does not accept binding data from a failed official response', async () => {
  saveAppToken('hypergryph', 'expired');
  mocks.bindings.mockResolvedValue({ ...response('A'), status: 1 });
  await expect(resolveAccountAppToken('hypergryph', 'A')).rejects.toThrow('验证失败');
  expect(getAccountAppToken('hypergryph', 'A')).toBeNull();
});

it('does not fall back to a token from another platform or migrate after cancellation', async () => {
  saveAppToken('hypergryph', 'legacy-cn');
  await expect(resolveAccountAppToken('gryphline', 'A')).rejects.toThrow('没有可用');
  expect(mocks.bindings).not.toHaveBeenCalled();
  const controller = new AbortController();
  mocks.bindings.mockImplementation(() => {
    controller.abort();
    return Promise.resolve(response('A'));
  });
  await expect(resolveAccountAppToken('hypergryph', 'A', { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
  expect(getAccountAppToken('hypergryph', 'A')).toBeNull();
});

it('clears credentials for the requested platform and supports clearing all platforms', () => {
  saveAccountAppToken('hypergryph', 'A', 'cn-A');
  saveAccountAppToken('hypergryph', 'B', 'cn-B');
  saveAccountAppToken('gryphline', 'A', 'global-A');
  clearAppToken('hypergryph');
  expect(getAccountAppToken('hypergryph', 'A')).toBeNull();
  expect(getAccountAppToken('hypergryph', 'B')).toBeNull();
  expect(getAccountAppToken('gryphline', 'A')).toBe('global-A');
  clearAppToken();
  expect(getAccountAppToken('gryphline', 'A')).toBeNull();
});
