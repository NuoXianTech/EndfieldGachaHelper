// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { EndfieldRiskControlError, fetchU8TokenByUid, type FetchLike } from './endfieldApi';

it('returns the official authentication error with account recovery guidance and redacts the supplied token', async () => {
  const token = 'fixture-private-token';
  const fetcher = vi.fn<FetchLike>().mockResolvedValue(Response.json({ status: 1, msg: `credential ${token} rejected`, data: {} }));
  const result = fetchU8TokenByUid('fixture-A', token, { fetcher });
  await expect(result).rejects.toThrow('官方错误码 1');
  await expect(result).rejects.toThrow('重新添加当前账号');
  await expect(result).rejects.not.toThrow(token);
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it.each([null, {}, { status: 0, data: {} }, { status: 0, data: { token: 42 } }, { status: 0, data: { token: ' ' } }])(
  'shows a useful message for a response without a valid ticket: %j', async body => {
    const fetcher = vi.fn<FetchLike>().mockResolvedValue(Response.json(body));
    await expect(fetchU8TokenByUid('fixture-A', 'fixture-token', { fetcher })).rejects.toThrow('官方未返回有效票据');
  },
);

it('rejects a failed response even if it also contains a ticket', async () => {
  const fetcher = vi.fn<FetchLike>().mockResolvedValue(Response.json({ status: 1, data: { token: 'invalid-ticket' } }));
  await expect(fetchU8TokenByUid('fixture-A', 'fixture-token', { fetcher })).rejects.toThrow('官方错误码 1');
});

it('keeps successful tickets and risk-control detection unchanged', async () => {
  const fetcher = vi.fn<FetchLike>()
    .mockResolvedValueOnce(Response.json({ status: 0, data: { token: 'fixture-u8' } }))
    .mockResolvedValueOnce(new Response('404 page not found', { status: 200 }));
  expect(await fetchU8TokenByUid('fixture-A', 'fixture-token', { fetcher })).toBe('fixture-u8');
  await expect(fetchU8TokenByUid('fixture-A', 'fixture-token', { fetcher })).rejects.toBeInstanceOf(EndfieldRiskControlError);
});
