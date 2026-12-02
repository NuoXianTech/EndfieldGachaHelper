import { fetchBindingList, type EndfieldClientOptions, type EndfieldProvider } from './endfieldApi';
import { getAccountAppToken, getAppToken, saveAccountAppToken } from '../../lib/storage/preferences';

const MISSING_ACCOUNT_CREDENTIAL = '当前账号没有可用的登录凭证，请在账号管理中重新添加该账号的 Token 后再同步';

/** 从账号专属票据读取；仅在官方确认归属后迁移旧版平台票据。 */
export async function resolveAccountAppToken(
  provider: EndfieldProvider,
  hgUid: string,
  options?: EndfieldClientOptions,
): Promise<string> {
  options?.signal?.throwIfAborted();
  const stored = getAccountAppToken(provider, hgUid);
  if (stored) return stored;

  const legacy = getAppToken(provider);
  if (!legacy) throw new Error(MISSING_ACCOUNT_CREDENTIAL);

  const response = await fetchBindingList(legacy, { ...options, provider });
  options?.signal?.throwIfAborted();
  if (response.status !== 0) {
    throw new Error('旧版登录凭证验证失败，请在账号管理中重新添加当前账号的 Token 后再同步');
  }
  const bindings = response.data?.list?.find(app => app.appCode === 'endfield')?.bindingList ?? [];
  if (!bindings.some(binding => binding.uid === hgUid)) throw new Error(MISSING_ACCOUNT_CREDENTIAL);

  for (const binding of bindings) {
    if (binding.uid && !getAccountAppToken(provider, binding.uid)) {
      saveAccountAppToken(provider, binding.uid, legacy);
    }
  }
  return getAccountAppToken(provider, hgUid) ?? legacy;
}
