import type {
  EndFieldCharInfo,
  EndFieldCharGachaResponse,
  EndFieldCharPoolType,
  EndFieldWeaponInfo,
  EndFieldWeaponGachaResponse,
  EndFieldWeaponPoolType,
  EndFieldGiftInfo,
  UserBindingsResponse,
  GachaCategory,
} from '@efgachahelper/shared';
import { 
  END_FIELD_CHAR_POOL_TYPES,
} from '@efgachahelper/shared';

// 兼容旧代码
export type { EndFieldCharPoolType as EndFieldPoolType } from '@efgachahelper/shared';
export { END_FIELD_CHAR_POOL_TYPES as END_FIELD_POOL_TYPES } from '@efgachahelper/shared';

export type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export type EndfieldProvider = 'hypergryph' | 'gryphline';

export class HttpError extends Error {
  readonly status: number;
  readonly url: string;
  constructor(
    message: string,
    status: number,
    url: string,
  ) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.url = url;
  }
}

/**
 * 官方接口触发风控/请求超限时的特征错误。
 *
 * 备注：`binding-api-account-prod.hypergryph.com/account/binding/v1/u8_token_by_uid`
 * 在请求超限/风控场景下可能返回 `404 page not found`（有时甚至会以 200 + 文本形式返回）。
 * 为了给 UI 提供更准确的提示，这里将其提升为明确的错误类型。
 */
export class EndfieldRiskControlError extends Error {
  readonly status: number;
  readonly url: string;
  readonly responseText: string | undefined;
  constructor(message: string, status: number, url: string, responseText?: string) {
    super(message);
    this.name = 'EndfieldRiskControlError';
    this.status = status;
    this.url = url;
    this.responseText = responseText;
  }
}

export type EndfieldClientOptions = {
  /** Default: 'zh-cn' */
  lang?: string;
  /** Default: '1' (官方接口目前示例代码固定为 1) */
  serverId?: string;
  /** Default: 'hypergryph' */
  provider?: EndfieldProvider;
  /** Default: common desktop UA */
  userAgent?: string;
  /**
   * For Tauri, you may want to inject a custom fetch (e.g. via plugin-http).
   * Default: global fetch
   */
  fetcher?: FetchLike;
  /**
   * Optional AbortSignal to cancel/stop long sync.
   * Note: some custom fetchers may ignore the signal; we still use it to stop pagination and delays.
   */
  signal?: AbortSignal;
};

const DEFAULT_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.6422.112 Safari/537.36';

function providerToDomain(provider: EndfieldProvider): string {
  return provider === 'gryphline' ? 'gryphline.com' : 'hypergryph.com';
}

function providerToGrantAppCode(provider: EndfieldProvider): string {
  // 国服/鹰角：原 appCode（保持不变）
  // 国际服/Gryphline：用户提供的 appCode
  return provider === 'gryphline' ? '3dacefa138426cfe' : 'be36d44aa36bfb5b';
}

function pickOptions(options?: EndfieldClientOptions) {
  return {
    lang: options?.lang ?? 'zh-cn',
    serverId: options?.serverId ?? '1',
    provider: options?.provider ?? 'hypergryph',
    userAgent: options?.userAgent ?? DEFAULT_UA,
    fetcher: options?.fetcher ?? fetch,
    signal: options?.signal,
  };
}

function makeAbortError(): Error {
  try {
    return new DOMException('Aborted', 'AbortError');
  } catch {
    const err = new Error('Aborted');
    (err as Error & { name?: string }).name = 'AbortError';
    return err;
  }
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw makeAbortError();
}

function is404PageNotFound(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  // 常见：纯文本 "404 page not found"，也可能在 HTML/错误页中出现
  return normalized === '404 page not found' || normalized.includes('404 page not found');
}

/**
 * token（从 hg 账户接口拿到的 token）→ app_token（短期票据）
 * 对应 apidemo: `https://as.hypergryph.com/user/oauth2/v2/grant`
 */
export async function grantAppToken(
  token: string,
  options?: EndfieldClientOptions,
): Promise<string> {
  const { userAgent, fetcher, provider, signal } = pickOptions(options);

  const domain = providerToDomain(provider);
  const url = `https://as.${domain}/user/oauth2/v2/grant`;
  throwIfAborted(signal);
  const res = await fetcher(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': userAgent,
    },
    ...(signal !== undefined && { signal }),
    body: JSON.stringify({
      type: 1,
      appCode: providerToGrantAppCode(provider),
      token,
    }),
  });

  throwIfAborted(signal);
  if (!res.ok) throw new HttpError('grantAppToken failed', res.status, url);
  const json = (await res.json()) as { data?: { token?: string } };
  const appToken = json?.data?.token;
  if (!appToken) throw new Error('grantAppToken: missing app token in response');
  return appToken;
}

/**
 * app_token → 绑定列表（含 UID + 角色信息）
 * 对应 apidemo: `https://binding-api-account-prod.hypergryph.com/account/binding/v1/binding_list`
 */
export async function fetchBindingList(
  appToken: string,
  options?: EndfieldClientOptions,
): Promise<UserBindingsResponse> {
  const { userAgent, fetcher, provider, signal } = pickOptions(options);
  const domain = providerToDomain(provider);
  const base = `https://binding-api-account-prod.${domain}/account/binding/v1/binding_list`;
  const url = `${base}?${new URLSearchParams({ token: appToken, appCode: 'endfield' }).toString()}`;

  throwIfAborted(signal);
  const res = await fetcher(url, {
    method: 'GET',
    headers: {
      'User-Agent': userAgent,
    },
    ...(signal !== undefined && { signal }),
  });
  throwIfAborted(signal);
  if (!res.ok) throw new HttpError('fetchBindingList failed', res.status, url);
  return (await res.json()) as UserBindingsResponse;
}

/**
 * uid + app_token → u8_token（用于抽卡记录接口）
 * 对应 apidemo: `https://binding-api-account-prod.hypergryph.com/account/binding/v1/u8_token_by_uid`
 */
export async function fetchU8TokenByUid(
  uid: string,
  appToken: string,
  options?: EndfieldClientOptions,
): Promise<string> {
  const { userAgent, fetcher, provider, signal } = pickOptions(options);
  const domain = providerToDomain(provider);
  const url = `https://binding-api-account-prod.${domain}/account/binding/v1/u8_token_by_uid`;

  throwIfAborted(signal);
  const res = await fetcher(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': userAgent,
    },
    ...(signal !== undefined && { signal }),
    body: JSON.stringify({ uid, token: appToken }),
  });

  throwIfAborted(signal);
  // 注意：这里不要直接 res.json()，因为风控/超限时可能返回非 JSON 文本（例如：404 page not found）
  const text = await res.text();

  // 1) 非 2xx：先判断风控/超限特征，再抛出通用 HTTP 错误
  if (!res.ok) {
    if (res.status === 404 && is404PageNotFound(text)) {
      throw new EndfieldRiskControlError('fetchU8TokenByUid: risk control / rate limited', res.status, url, text);
    }
    throw new HttpError('fetchU8TokenByUid failed', res.status, url);
  }

  // 2) 2xx 但返回了错误文本：同样按风控/超限处理
  if (is404PageNotFound(text)) {
    throw new EndfieldRiskControlError('fetchU8TokenByUid: risk control / rate limited', res.status, url, text);
  }

  // 3) 正常 JSON
  let json: { status?: number; msg?: unknown; data?: { token?: unknown } } | null;
  try {
    json = JSON.parse(text) as typeof json;
  } catch {
    throw new Error('fetchU8TokenByUid: invalid JSON response');
  }

  const u8 = json?.data?.token;
  if ((json?.status !== undefined && json.status !== 0) || typeof u8 !== 'string' || !u8.trim()) {
    const code = typeof json?.status === 'number' && json.status !== 0 ? `（官方错误码 ${json.status}）` : '';
    const rawMessage = typeof json?.msg === 'string' ? json.msg.trim() : '';
    const detail = appToken ? rawMessage.split(appToken).join('[已隐藏]') : rawMessage;
    throw new Error(`获取同步凭证失败${code}${detail && detail !== 'OK' ? `：${detail}` : '，官方未返回有效票据'}。请在账号管理中重新添加当前账号的 Token 后再同步`);
  }
  return u8;
}

// ============== 角色池 API ==============

export type FetchCharPoolRecordsInput = {
  u8Token: string;
  poolType: EndFieldCharPoolType;
  /**
   * Optional pagination cursor (seq_id). When not provided, starts from newest.
   * The API returns descending records; you can persist seqId as cursor.
   */
  seqId?: string;
};

export type FetchCharPoolRecordsResult = {
  list: EndFieldCharInfo[];
  hasMore: boolean;
  nextSeqId?: string | undefined;
};

function validateRecordPage(data: unknown): void {
  if (!data || typeof data !== 'object' || !('list' in data) || !Array.isArray(data.list) ||
    !('hasMore' in data) || typeof data.hasMore !== 'boolean') throw new Error('Invalid record page');
  if (data.hasMore && data.list.length === 0) throw new Error('Invalid pagination: empty page with hasMore');
  for (const record of data.list as unknown[]) {
    if (!record || typeof record !== 'object' || !('seqId' in record) || typeof record.seqId !== 'string' || !record.seqId.trim() ||
      !('poolId' in record) || typeof record.poolId !== 'string' || !record.poolId.trim()) throw new Error('Invalid record page identifiers');
  }
}

function isItemReward(record: { kind?: string }): record is EndFieldGiftInfo {
  return record.kind === 'gift_intel_book' || record.kind === 'gift_operator_token' || record.kind === 'gift_weapon_box';
}

/**
 * 拉取角色池的一页数据
 * API: `https://ef-webview.hypergryph.com/api/record/char`
 */
export async function fetchCharPoolRecords(
  input: FetchCharPoolRecordsInput,
  options?: EndfieldClientOptions,
): Promise<FetchCharPoolRecordsResult> {
  const { lang, serverId, userAgent, fetcher, provider, signal } = pickOptions(options);
  const domain = providerToDomain(provider);
  const base = `https://ef-webview.${domain}/api/record/char`;

  const query = new URLSearchParams({
    lang,
    token: input.u8Token,
    server_id: serverId,
    pool_type: input.poolType,
  });
  if (input.seqId) query.set('seq_id', input.seqId);

  const url = `${base}?${query.toString()}`;
  throwIfAborted(signal);
  const res = await fetcher(url, {
    method: 'GET',
    headers: { 'User-Agent': userAgent },
    ...(signal !== undefined && { signal }),
  });
  throwIfAborted(signal);
  if (!res.ok) throw new HttpError('fetchCharPoolRecords failed', res.status, url);

  const json = (await res.json()) as EndFieldCharGachaResponse;
  if (json.code !== 0) throw new Error(`fetchCharPoolRecords: api error code=${json.code} msg=${json.msg}`);
  validateRecordPage(json.data);

  const rawList = json.data.list;
  const list = rawList.filter((record): record is EndFieldCharInfo => !isItemReward(record))
    .map(record => ({ ...record, isFree: record.isFree || record.kind?.startsWith('gift') === true }));
  const hasMore = json.data.hasMore;
  // 道具奖励也占用官方分页游标，不能使用过滤后的最后一条记录。
  const last = rawList.at(-1);

  return {
    list,
    hasMore,
    nextSeqId: last?.seqId,
  };
}

// ============== 武器池 API ==============

export type FetchWeaponPoolRecordsInput = {
  u8Token: string;
  poolId?: string;
  poolIds?: string[];
  /** @deprecated 武器池不再区分类型 */
  poolType?: EndFieldWeaponPoolType;
  seqId?: string;
};

export type FetchWeaponPoolRecordsResult = {
  list: EndFieldWeaponInfo[];
  hasMore: boolean;
  nextSeqId?: string | undefined;
};

/**
 * 拉取武器池的一页数据
 * API: `https://ef-webview.hypergryph.com/api/record/weapon`
 * 注意：武器池不区分类型，统一请求
 */
export async function fetchWeaponPoolRecords(
  input: FetchWeaponPoolRecordsInput,
  options?: EndfieldClientOptions,
): Promise<FetchWeaponPoolRecordsResult> {
  const { lang, serverId, userAgent, fetcher, provider, signal } = pickOptions(options);
  const domain = providerToDomain(provider);
  const base = `https://ef-webview.${domain}/api/record/weapon`;

  // 官方列表发现的普通池单独请求；重构池使用 pool_ids 合并请求。
  const query = new URLSearchParams({
    lang,
    token: input.u8Token,
    server_id: serverId,
  });
  if (input.seqId) query.set('seq_id', input.seqId);

  if (input.poolIds?.length) query.set('pool_ids', input.poolIds.join(','));
  else if (input.poolId) query.set('pool_id', input.poolId);

  const url = `${base}?${query.toString()}`;
  throwIfAborted(signal);
  const res = await fetcher(url, {
    method: 'GET',
    headers: { 'User-Agent': userAgent },
    ...(signal !== undefined && { signal }),
  });
  throwIfAborted(signal);
  if (!res.ok) throw new HttpError('fetchWeaponPoolRecords failed', res.status, url);

  const json = (await res.json()) as EndFieldWeaponGachaResponse;
  if (json.code !== 0) throw new Error(`fetchWeaponPoolRecords: api error code=${json.code} msg=${json.msg}`);
  validateRecordPage(json.data);

  const rawList = json.data.list;
  const list = rawList.filter((record): record is EndFieldWeaponInfo => !isItemReward(record));
  const hasMore = json.data.hasMore;
  const last = rawList.at(-1);

  return {
    list,
    hasMore,
    nextSeqId: last?.seqId,
  };
}

// ============== 兼容旧代码 ==============

/** @deprecated Use fetchCharPoolRecords instead */
export type FetchPoolRecordsInput = FetchCharPoolRecordsInput;
/** @deprecated Use fetchCharPoolRecords instead */
export type FetchPoolRecordsResult = FetchCharPoolRecordsResult;
/** @deprecated Use fetchCharPoolRecords instead */
export const fetchPoolRecords = fetchCharPoolRecords;

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

async function sleepAbortable(ms: number, signal?: AbortSignal) {
  throwIfAborted(signal);
  if (!signal) {
    await sleep(ms);
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(id);
      reject(makeAbortError());
    };
    const id = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function randomInt(min: number, max: number) {
  return Math.floor(Math.random() * (max - min + 1) + min);
}

/**
 * 智能延迟函数，用于防止触发 API 风控
 * 在请求之间添加随机延迟
 */
export async function smartDelay(minMs: number = 800, maxMs: number = 1500): Promise<void> {
  const delayMs = randomInt(minMs, maxMs);
  await sleep(delayMs);
}

export type FetchAllPoolRecordsOptions = EndfieldClientOptions & {
  onUnconfirmedDiscovery?: () => void;
  onPoolFailure?: (poolId: string, error: unknown) => void;
  onPoolNames?: (names: Record<string, string>) => void;
  weaponPoolId?: string;
  weaponPoolIds?: string[];
  /** 分页请求之间的最小延迟 (ms)，默认 800 */
  minDelayMs?: number;
  /** 分页请求之间的最大延迟 (ms)，默认 1500 */
  maxDelayMs?: number;
  /** 已存在的记录的 seqId 集合，用于增量同步。当遇到已存在的记录时停止拉取 */
  existingSeqIds?: Set<string>;
  /** 同步进度回调 */
  onProgress?: (fetched: number, isIncremental: boolean) => void;
};

// 每页最多请求 3 次（首次请求 + 2 次重试）。
const MAX_PAGE_ATTEMPTS = 3;

async function fetchRecordPageWithRetry<T>(
  fetchPage: () => Promise<T>,
  options?: FetchAllPoolRecordsOptions,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    throwIfAborted(options?.signal);
    try {
      return await fetchPage();
    } catch (error) {
      throwIfAborted(options?.signal);
      const cancelled = error instanceof Error && error.name === 'AbortError';
      const clientError = error instanceof HttpError && error.status >= 400 && error.status < 500
        && error.status !== 408 && error.status !== 429;
      if (cancelled || clientError || error instanceof EndfieldRiskControlError || attempt >= MAX_PAGE_ATTEMPTS) throw error;

      // 仅重试当前页；成功后才更新记录和游标，避免重复或跳过记录。
      const delay = randomInt(options?.minDelayMs ?? 800, options?.maxDelayMs ?? 1500) * attempt;
      await sleepAbortable(delay, options?.signal);
    }
  }
}

/**
 * 拉取单个角色卡池的全部记录（直到 hasMore=false 或遇到已存在的记录）
 * 支持增量同步：当检测到已存在的记录时提前停止，避免重复拉取
 */
export async function fetchAllCharPoolRecords(
  u8Token: string,
  poolType: EndFieldCharPoolType,
  options?: FetchAllPoolRecordsOptions,
): Promise<EndFieldCharInfo[]> {
  const minDelayMs = options?.minDelayMs ?? 800;
  const maxDelayMs = options?.maxDelayMs ?? 1500;
  const existingSeqIds = options?.existingSeqIds;
  const onProgress = options?.onProgress;

  const all: EndFieldCharInfo[] = [];
  const cursors = new Set<string>();
  let seqId: string | undefined;
  let stoppedEarly = false;

  for (;;) {
    throwIfAborted(options?.signal);
    const page = await fetchRecordPageWithRetry(
      () => fetchCharPoolRecords(seqId ? { u8Token, poolType, seqId } : { u8Token, poolType }, options),
      options,
    );

    if (existingSeqIds && existingSeqIds.size > 0) {
      const newRecords: EndFieldCharInfo[] = [];
      for (const record of page.list) {
        if (existingSeqIds.has(record.seqId)) {
          stoppedEarly = true;
          break;
        }
        newRecords.push(record);
      }
      all.push(...newRecords);
      
      if (stoppedEarly) {
        onProgress?.(all.length, true);
        break;
      }
    } else {
      all.push(...page.list);
    }

    onProgress?.(all.length, false);

    if (!page.hasMore) break;
    if (!page.nextSeqId || cursors.has(page.nextSeqId)) throw new Error('Invalid pagination: repeated character cursor');
    cursors.add(page.nextSeqId);
    seqId = page.nextSeqId;

    await sleepAbortable(randomInt(minDelayMs, maxDelayMs), options?.signal);
  }

  return all;
}

/**
 * 拉取全部武器记录（直到 hasMore=false 或遇到已存在的记录）
 * 武器池不区分类型，统一请求
 * 支持增量同步：当检测到已存在的记录时提前停止，避免重复拉取
 */
export async function fetchAllWeaponPoolRecords(
  u8Token: string,
  _poolType?: EndFieldWeaponPoolType, // 保留参数兼容旧调用，但不使用
  options?: FetchAllPoolRecordsOptions,
): Promise<EndFieldWeaponInfo[]> {
  const minDelayMs = options?.minDelayMs ?? 800;
  const maxDelayMs = options?.maxDelayMs ?? 1500;
  const existingSeqIds = options?.existingSeqIds;
  const onProgress = options?.onProgress;

  const all: EndFieldWeaponInfo[] = [];
  const cursors = new Set<string>();
  let seqId: string | undefined;
  let stoppedEarly = false;

  for (;;) {
    throwIfAborted(options?.signal);
    const page = await fetchRecordPageWithRetry(
      () => fetchWeaponPoolRecords(
        { u8Token, ...(seqId ? { seqId } : {}), ...(options?.weaponPoolIds ? { poolIds: options.weaponPoolIds } : {}), ...(options?.weaponPoolId ? { poolId: options.weaponPoolId } : {}) },
        options,
      ),
      options,
    );

    if (existingSeqIds && existingSeqIds.size > 0) {
      const newRecords: EndFieldWeaponInfo[] = [];
      for (const record of page.list) {
        if (existingSeqIds.has(record.seqId)) {
          stoppedEarly = true;
          break;
        }
        newRecords.push(record);
      }
      all.push(...newRecords);
      
      if (stoppedEarly) {
        onProgress?.(all.length, true);
        break;
      }
    } else {
      all.push(...page.list);
    }

    onProgress?.(all.length, false);

    if (!page.hasMore) break;
    if (!page.nextSeqId || cursors.has(page.nextSeqId)) throw new Error('Invalid pagination: repeated weapon cursor');
    cursors.add(page.nextSeqId);
    seqId = page.nextSeqId;

    await sleepAbortable(randomInt(minDelayMs, maxDelayMs), options?.signal);
  }

  return all;
}

/** @deprecated Use fetchAllCharPoolRecords instead */
export const fetchAllPoolRecords = fetchAllCharPoolRecords;

// ============== 角色池批量拉取 ==============

async function fetchRecordData(path: 'char/meta' | 'weapon/pool' | 'char/rerun-counts' | 'weapon/rerun-counts', token: string, options?: EndfieldClientOptions): Promise<unknown> {
  const { provider, serverId, lang, userAgent, fetcher, signal } = pickOptions(options);
  const query = new URLSearchParams({ lang, token, server_id: serverId });
  throwIfAborted(signal);
  const response = await fetcher(`https://ef-webview.${providerToDomain(provider)}/api/record/${path}?${query}`, {
    headers: { 'User-Agent': userAgent },
    ...(signal ? { signal } : {}),
  });
  throwIfAborted(signal);
  if (!response.ok) throw new Error(`Record API HTTP ${response.status}`);
  const json = await response.json() as { code?: number; data?: unknown };
  if (json.code !== 0 || !json.data) throw new Error('Invalid record API response');
  return json.data;
}

export async function discoverCharPoolTypes(token: string, options?: EndfieldClientOptions, onUnconfirmed?: () => void): Promise<EndFieldCharPoolType[]> {
  try {
    const data = await fetchRecordData('char/meta', token, options) as { tabs?: unknown };
    if (!Array.isArray(data.tabs)) throw new Error('Missing character pool tabs');
    const types = data.tabs.flatMap((tab: unknown) => {
      const value = tab && typeof tab === 'object' && 'poolType' in tab ? tab.poolType : null;
      return typeof value === 'string' && /^E_CharacterGachaPoolType_[A-Za-z]+$/.test(value) ? [value] : [];
    });
    if (!types.length) throw new Error('Empty character pool tabs');
    if (types.length !== data.tabs.length) onUnconfirmed?.();
    return [...new Set(types)] as EndFieldCharPoolType[];
  } catch (error) {
    throwIfAborted(options?.signal);
    onUnconfirmed?.();
    console.warn('[endfield] 卡池类型获取失败，使用内置类型', error);
    return [...END_FIELD_CHAR_POOL_TYPES];
  }
}

export async function discoverWeaponPools(token: string, options?: EndfieldClientOptions): Promise<Array<{ poolId: string; poolType: string; poolName: string }> | null> {
  try {
    const data = await fetchRecordData('weapon/pool', token, options);
    if (!Array.isArray(data)) throw new Error('Missing weapon pool list');
    const pools = new Map<string, { poolId: string; poolType: string; poolName: string }>();
    for (const value of data as unknown[]) {
      if (!value || typeof value !== 'object' || !('poolId' in value) || typeof value.poolId !== 'string' || !/^[a-z][a-z0-9_]+$/.test(value.poolId)) throw new Error('Invalid weapon pool ID');
      pools.set(value.poolId, {
        poolId: value.poolId,
        poolType: 'poolType' in value && typeof value.poolType === 'string' ? value.poolType : '',
        poolName: 'poolName' in value && typeof value.poolName === 'string' ? value.poolName.trim() : '',
      });
    }
    return [...pools.values()];
  } catch (error) {
    throwIfAborted(options?.signal);
    console.warn('[endfield] 武器池列表获取失败，尝试兼容接口', error);
    return null;
  }
}

export type FetchAllCharPoolsOptions = FetchAllPoolRecordsOptions & {
  /** 卡池切换之间的最小延迟 (ms)，默认 1500 */
  poolSwitchMinDelayMs?: number;
  /** 卡池切换之间的最大延迟 (ms)，默认 2500 */
  poolSwitchMaxDelayMs?: number;
  /** 按卡池类型提供的已存在记录 seqId 集合，用于增量同步 */
  existingSeqIdsByPool?: Partial<Record<EndFieldCharPoolType, Set<string>>>;
  /** 卡池同步进度回调 */
  onPoolProgress?: (poolType: string, poolIndex: number, totalPools: number, recordsFetched: number) => void;
};

/**
 * 拉取全部角色卡池的数据
 */
export async function fetchAllCharPools(
  u8Token: string,
  options?: FetchAllCharPoolsOptions,
): Promise<Record<EndFieldCharPoolType, EndFieldCharInfo[]>> {
  const poolSwitchMinDelayMs = options?.poolSwitchMinDelayMs ?? 1500;
  const poolSwitchMaxDelayMs = options?.poolSwitchMaxDelayMs ?? 2500;
  const existingSeqIdsByPool = options?.existingSeqIdsByPool;
  const onPoolProgress = options?.onPoolProgress;

  const result = {} as Record<EndFieldCharPoolType, EndFieldCharInfo[]>;
  const poolTypes = await discoverCharPoolTypes(u8Token, options, options?.onUnconfirmedDiscovery);
  
  for (let i = 0; i < poolTypes.length; i++) {
    throwIfAborted(options?.signal);
    const poolType = poolTypes[i];
    if (!poolType) continue;
    
    const existingSeqIds = existingSeqIdsByPool?.[poolType];
    
    const fetchOptions: FetchAllPoolRecordsOptions = {
      ...options,
      onProgress: (fetched) => {
        onPoolProgress?.(poolType, i + 1, poolTypes.length, Object.values(result).reduce((sum, records) => sum + records.length, 0) + fetched);
      },
    };
    if (existingSeqIds) {
      fetchOptions.existingSeqIds = existingSeqIds;
    }
    onPoolProgress?.(poolType, i + 1, poolTypes.length, Object.values(result).reduce((sum, records) => sum + records.length, 0));
    
    try {
      result[poolType] = await fetchAllCharPoolRecords(u8Token, poolType, fetchOptions);
    } catch (error) {
      throwIfAborted(options?.signal);
      if (!options?.onPoolFailure) throw error;
      options.onPoolFailure(poolType, error);
    }
    onPoolProgress?.(poolType, i + 1, poolTypes.length, Object.values(result).reduce((sum, records) => sum + records.length, 0));
    
    if (i < poolTypes.length - 1) {
      await sleepAbortable(randomInt(poolSwitchMinDelayMs, poolSwitchMaxDelayMs), options?.signal);
    }
  }
  
  return result;
}

// ============== 武器池批量拉取 ==============

export type FetchAllWeaponPoolsOptions = FetchAllPoolRecordsOptions & {
  onDiscovered?: (poolIds: string[]) => void;
  poolSwitchMinDelayMs?: number;
  poolSwitchMaxDelayMs?: number;
  existingSeqIdsByPool?: Partial<Record<EndFieldWeaponPoolType, Set<string>>>;
  onPoolProgress?: (poolType: string, poolIndex: number, totalPools: number, recordsFetched: number) => void;
};

/**
 * 拉取全部武器记录
 * 按官方列表拉取各武器池，保持原有统一返回格式。
 */
export async function fetchAllWeaponPools(
  u8Token: string,
  options?: FetchAllWeaponPoolsOptions,
): Promise<Record<EndFieldWeaponPoolType, EndFieldWeaponInfo[]>> {
  const existingSeqIdsByPool = options?.existingSeqIdsByPool;
  const onPoolProgress = options?.onPoolProgress;

  // 武器池只有一种类型
  const poolType: EndFieldWeaponPoolType = 'E_WeaponGachaPoolType_All';
  
  // 合并所有已存在的 seqId（兼容旧数据）
  const existingSeqIds = new Set<string>();
  if (existingSeqIdsByPool) {
    for (const seqIdSet of Object.values(existingSeqIdsByPool)) {
      if (seqIdSet) {
        for (const seqId of seqIdSet) {
          existingSeqIds.add(seqId);
        }
      }
    }
  }
  
  const pools = await discoverWeaponPools(u8Token, options);
  if (pools === null) options?.onUnconfirmedDiscovery?.();
  options?.onDiscovered?.(pools?.map(pool => pool.poolId) ?? []);
  options?.onPoolNames?.(Object.fromEntries((pools ?? []).filter(pool => pool.poolName).map(pool => [pool.poolId, pool.poolName])));
  const rerun = pools?.filter(pool => pool.poolType === 'rerun' || pool.poolId.startsWith('rerun_')).map(pool => pool.poolId) ?? [];
  const requests: Array<string[] | undefined> = pools === null ? [undefined] : pools.filter(pool => !rerun.includes(pool.poolId)).map(pool => [pool.poolId]);
  if (rerun.length) requests.push(rerun);
  const records: EndFieldWeaponInfo[] = [];
  for (const [index, ids] of requests.entries()) {
    const progressPool = ids === rerun ? 'E_WeaponGachaPoolType_Rerun' : ids?.[0] ?? poolType;
    onPoolProgress?.(progressPool, index + 1, requests.length, records.length);
    try {
      const fetched = await fetchAllWeaponPoolRecords(u8Token, undefined, {
        ...options,
        ...(ids === rerun ? { weaponPoolIds: ids } : ids?.[0] ? { weaponPoolId: ids[0] } : {}),
        ...(existingSeqIds.size ? { existingSeqIds } : {}),
        onProgress: count => onPoolProgress?.(progressPool, index + 1, requests.length, records.length + count),
      });
      records.push(...fetched);
    } catch (error) {
      throwIfAborted(options?.signal);
      if (!options?.onPoolFailure) throw error;
      options.onPoolFailure(ids?.join(',') ?? poolType, error);
    }
    onPoolProgress?.(progressPool, index + 1, requests.length, records.length);
    if (index < requests.length - 1) await sleepAbortable(randomInt(options?.poolSwitchMinDelayMs ?? 1500, options?.poolSwitchMaxDelayMs ?? 2500), options?.signal);
  }
  
  return { [poolType]: records };
}

// ============== 全量同步（角色 + 武器） ==============

export type RerunCount = { poolId: string; poolName: string; totalPullCount: number };

function parseRerunCounts(data: unknown): RerunCount[] | null {
  if (!Array.isArray(data)) return null;
  const counts = new Map<string, RerunCount>();
  for (const item of data as unknown[]) {
    if (!item || typeof item !== 'object') return null;
    const { poolId, poolName, totalPullCount } = item as Partial<Record<keyof RerunCount, unknown>>;
    if (typeof poolId !== 'string' || !poolId.trim() || typeof poolName !== 'string' || !poolName.trim()) return null;
    const count = typeof totalPullCount === 'string' && /^\d+$/.test(totalPullCount)
      ? Number(totalPullCount) : totalPullCount;
    if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) return null;
    const id = poolId.trim();
    const previous = counts.get(id);
    if (!previous || count > previous.totalPullCount) {
      counts.set(id, { poolId: id, poolName: poolName.trim(), totalPullCount: count });
    }
  }
  return [...counts.values()];
}

/** null means this category could not be refreshed; an empty successful list is distinct. */
async function fetchRerunCounts(
  category: 'char' | 'weapon', token: string, options: EndfieldClientOptions,
): Promise<RerunCount[] | null> {
  const timeout = AbortSignal.timeout(8000);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  try {
    const data = await fetchRecordData(`${category}/rerun-counts`, token, { ...options, signal });
    return parseRerunCounts(data);
  } catch {
    throwIfAborted(options.signal);
    return null;
  }
}

export type AllGachaRecords = {
  unconfirmedCategories: GachaCategory[];
  rerunCounts: Record<GachaCategory, RerunCount[] | null>;
  failedPools: string[];
  poolIds: string[];
  character: Record<EndFieldCharPoolType, EndFieldCharInfo[]>;
  weapon: Record<EndFieldWeaponPoolType, EndFieldWeaponInfo[]>;
};

export type FetchAllGachaOptions = Omit<FetchAllPoolRecordsOptions, 'onProgress' | 'existingSeqIds' | 'onUnconfirmedDiscovery'> & {
  poolSwitchMinDelayMs?: number;
  poolSwitchMaxDelayMs?: number;
  /** 类别切换之间的延迟 (ms)，默认 2000 */
  categorySwitchDelayMs?: number;
  existingCharSeqIdsByPool?: Partial<Record<EndFieldCharPoolType, Set<string>>>;
  existingWeaponSeqIdsByPool?: Partial<Record<EndFieldWeaponPoolType, Set<string>>>;
  /** 同步进度回调 */
  onProgress?: (category: GachaCategory, poolType: string, poolIndex: number, totalPools: number, recordsFetched: number) => void;
};

/**
 * 拉取所有抽卡记录（角色 + 武器）
 */
export async function fetchAllGachaRecords(
  u8Token: string,
  options?: FetchAllGachaOptions,
): Promise<AllGachaRecords> {
  const categorySwitchDelayMs = options?.categorySwitchDelayMs ?? 2000;
  const failedPools: string[] = [];
  const unconfirmedCategories: GachaCategory[] = [];
  const onPoolFailure = (poolId: string, error: unknown) => {
    failedPools.push(poolId);
    options?.onPoolFailure?.(poolId, error);
  };
  
  // 提取基础选项（使用条件展开避免 exactOptionalPropertyTypes 问题）
  const baseOptions: EndfieldClientOptions = {
    ...(options?.lang !== undefined && { lang: options.lang }),
    ...(options?.serverId !== undefined && { serverId: options.serverId }),
    ...(options?.provider !== undefined && { provider: options.provider }),
    ...(options?.userAgent !== undefined && { userAgent: options.userAgent }),
    ...(options?.fetcher !== undefined && { fetcher: options.fetcher }),
    ...(options?.signal !== undefined && { signal: options.signal }),
  };
  
  // 1. 拉取角色池
  const charPoolOptions: FetchAllCharPoolsOptions = {
    onUnconfirmedDiscovery: () => unconfirmedCategories.push('character'),
    ...baseOptions,
    onPoolFailure,
    ...(options?.minDelayMs !== undefined && { minDelayMs: options.minDelayMs }),
    ...(options?.maxDelayMs !== undefined && { maxDelayMs: options.maxDelayMs }),
    ...(options?.poolSwitchMinDelayMs !== undefined && { poolSwitchMinDelayMs: options.poolSwitchMinDelayMs }),
    ...(options?.poolSwitchMaxDelayMs !== undefined && { poolSwitchMaxDelayMs: options.poolSwitchMaxDelayMs }),
    ...(options?.existingCharSeqIdsByPool !== undefined && { existingSeqIdsByPool: options.existingCharSeqIdsByPool }),
    onPoolProgress: (poolType, poolIndex, totalPools, recordsFetched) => {
      options?.onProgress?.('character', poolType, poolIndex, totalPools, recordsFetched);
    },
  };
  const charRecords = await fetchAllCharPools(u8Token, charPoolOptions);
  const characterCounts = await fetchRerunCounts('char', u8Token, baseOptions);
  let weaponPoolIds: string[] = [];

  // 类别切换延迟
  await sleepAbortable(categorySwitchDelayMs, options?.signal);

  // 2. 拉取武器池
  const weaponPoolOptions: FetchAllWeaponPoolsOptions = {
    onUnconfirmedDiscovery: () => unconfirmedCategories.push('weapon'),
    ...baseOptions,
    onPoolFailure,
    ...(options?.onPoolNames !== undefined && { onPoolNames: options.onPoolNames }),
    onDiscovered: ids => { weaponPoolIds = ids; },
    ...(options?.minDelayMs !== undefined && { minDelayMs: options.minDelayMs }),
    ...(options?.maxDelayMs !== undefined && { maxDelayMs: options.maxDelayMs }),
    ...(options?.poolSwitchMinDelayMs !== undefined && { poolSwitchMinDelayMs: options.poolSwitchMinDelayMs }),
    ...(options?.poolSwitchMaxDelayMs !== undefined && { poolSwitchMaxDelayMs: options.poolSwitchMaxDelayMs }),
    ...(options?.existingWeaponSeqIdsByPool !== undefined && { existingSeqIdsByPool: options.existingWeaponSeqIdsByPool }),
    onPoolProgress: (poolType, poolIndex, totalPools, recordsFetched) => {
      options?.onProgress?.('weapon', poolType, poolIndex, totalPools, recordsFetched);
    },
  };
  const weaponRecords = await fetchAllWeaponPools(u8Token, weaponPoolOptions);

  const weaponCounts = await fetchRerunCounts('weapon', u8Token, baseOptions);
  throwIfAborted(options?.signal);
  return {
    unconfirmedCategories,
    rerunCounts: { character: characterCounts, weapon: weaponCounts },
    failedPools,
    poolIds: [...new Set([...weaponPoolIds, ...Object.values(charRecords).flat().map(record => record.poolId)])],
    character: charRecords,
    weapon: weaponRecords,
  };
}

/** @deprecated Use fetchAllCharPools instead */
export type FetchAllPoolsOptions = FetchAllCharPoolsOptions;
/** @deprecated Use fetchAllCharPools instead */
export const fetchAllPools = fetchAllCharPools;

