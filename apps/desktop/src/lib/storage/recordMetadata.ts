/** Optional source fields needed when exchanging records with endfield-gacha. */
export type RecordMetadata = {
  groupKey?: string;
  kind?: string;
  poolType?: string;
  poolVersion?: number | null;
  nameText?: string;
};

export function readRecordMetadata(json?: string | null): RecordMetadata | undefined {
  if (!json) return undefined;
  let value: unknown;
  try { value = JSON.parse(json); }
  catch { return undefined; }
  // Optional transfer details must not hide otherwise valid draw records.
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const result: RecordMetadata = {};
  for (const key of ['groupKey', 'kind', 'poolType', 'nameText'] as const) {
    if (typeof raw[key] === 'string') result[key] = raw[key];
  }
  if (raw.poolVersion === null || (typeof raw.poolVersion === 'number' && Number.isSafeInteger(raw.poolVersion) && raw.poolVersion >= 0)) {
    result.poolVersion = raw.poolVersion;
  }
  return result;
}
