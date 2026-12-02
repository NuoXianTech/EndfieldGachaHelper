import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SyncProgress } from '../../hooks/useEndfield';
import { SyncPage } from './SyncPage';
import '../../i18n';

const fixture = vi.hoisted(() => {
  const progress: SyncProgress = { status: 'idle' };
  return { progress, sync: vi.fn(), reset: vi.fn() };
});
vi.mock('../../hooks/useEndfield', () => ({
  useGachaSync: () => ({
    progress: fixture.progress,
    syncRecords: fixture.sync,
    reset: fixture.reset,
  }),
  useAccounts: () => ({
    activeUid: 'test-account',
    activeAccount: {
      uid: 'test-account',
      channelName: '测试服',
      roles: [{ nickName: '测试账号', roleId: '123' }],
    },
  }),
  useGachaRecordsData: () => ({ gachaRecords: [], weaponRecords: [], loading: false }),
}));

beforeEach(() => {
  fixture.progress = { status: 'idle' };
  fixture.sync.mockResolvedValue(0);
});
afterEach(cleanup);
const openPage = () =>
  render(
    <MemoryRouter>
      <SyncPage />
    </MemoryRouter>,
  );

it('retries the failed sync for the active account and dismisses separately', () => {
  fixture.progress = { status: 'error', error: '网络连接失败，请检查网络设置' };
  openPage();
  expect(screen.getByRole('alert').textContent).toContain(fixture.progress.error);
  fireEvent.click(screen.getByRole('button', { name: '重试' }));
  expect(fixture.sync).toHaveBeenCalledWith('test-account');
  expect(fixture.reset).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '关闭' }));
  expect(fixture.reset).toHaveBeenCalledTimes(1);
});

it('keeps partial failures visible alongside saved counts and provides retry', () => {
  fixture.progress = {
    status: 'done',
    recordsFetched: 8,
    charRecordsFetched: 6,
    weaponRecordsFetched: 2,
    failedPools: ['E_CharacterGachaPoolType_Standard'],
  };
  openPage();
  expect(screen.getByRole('status').textContent).toContain('部分卡池同步未完成');
  expect(screen.getByText('干员常驻池')).toBeTruthy();
  expect(screen.getByText('成功获取 8 条新记录')).toBeTruthy();
  expect(screen.getByText('6')).toBeTruthy();
  expect(screen.getByText('2')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '重试' }));
  expect(fixture.sync).toHaveBeenCalledWith('test-account');
});

it('does not claim percentage progress during authentication', () => {
  fixture.progress = { status: 'authenticating' };
  const view = openPage();
  expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBeNull();
  fixture.progress = {
    status: 'fetching_records',
    poolIndex: 2,
    totalPools: 4,
    recordsFetched: 12,
  };
  view.rerender(
    <MemoryRouter>
      <SyncPage />
    </MemoryRouter>,
  );
  expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('50');
  expect(screen.getByText('12')).toBeTruthy();
});

it('shows readable weapon pool names during sync and in the failed pool list', () => {
  fixture.progress = {
    status: 'fetching_records', category: 'weapon', poolType: 'weponbox_1_5_1',
    poolNames: { weponbox_1_5_1: '幽寒申领', rerun_wpn_fixture: '重构测试池' },
  };
  const view = openPage();
  expect(screen.getByText('幽寒申领')).toBeTruthy();
  expect(screen.queryByText('weponbox_1_5_1')).toBeNull();

  fixture.progress = { ...fixture.progress, poolType: 'E_WeaponGachaPoolType_Rerun' };
  view.rerender(<MemoryRouter><SyncPage /></MemoryRouter>);
  expect(screen.getByText('重构申领')).toBeTruthy();

  fixture.progress = { ...fixture.progress, status: 'done', failedPools: ['weponbox_1_5_1,rerun_wpn_fixture'] };
  view.rerender(<MemoryRouter><SyncPage /></MemoryRouter>);
  expect(screen.getByText('幽寒申领、重构测试池')).toBeTruthy();
});

it('distinguishes unavailable rerun counts from saved gacha records', () => {
  fixture.progress = { status: 'done', recordsFetched: 5, failedPools: [], missingRerunCounts: ['weapon'] };
  openPage();
  expect(screen.getByText('成功获取 5 条新记录')).toBeTruthy();
  expect(screen.getByText('武器的重构累计次数未更新，可稍后重试。')).toBeTruthy();
  expect(screen.queryByText('部分卡池同步未完成，请重试')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '重试' }));
  expect(fixture.sync).toHaveBeenCalledWith('test-account');
});


it('shows partial coverage with retry when discovery falls back successfully', () => {
  fixture.progress = { status: 'done', recordsFetched: 0, failedPools: [], unconfirmedCategories: ['weapon'] };
  openPage();
  expect(screen.getByText('部分卡池同步未完成，请重试')).toBeTruthy();
  expect(screen.getByText(/无法确认武器的完整卡池列表/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '重试' }));
  expect(fixture.sync).toHaveBeenCalledWith('test-account');
});
