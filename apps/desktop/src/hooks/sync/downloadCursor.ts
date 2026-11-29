const KEY = 'efgh.sync.downloadCursors.v1';
type CursorMap = Record<string, string>;
function read(): CursorMap {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(
        (entry): entry is [string, string] =>
          typeof entry[1] === 'string' && Number.isFinite(Date.parse(entry[1])),
      ),
    );
  } catch {
    return {};
  }
}
export function downloadCursorKey(userId: string, accountUid: string): string {
  return JSON.stringify([userId, accountUid]);
}
export function getDownloadCursor(key: string): string | undefined {
  const value = read()[key];
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : undefined;
}
export function saveDownloadCursors(values: CursorMap): void {
  if (Object.values(values).some((value) => !Number.isFinite(Date.parse(value)))) {
    throw new Error('Invalid cloud download cursor');
  }
  localStorage.setItem(KEY, JSON.stringify({ ...read(), ...values }));
}
export function clearDownloadCursors(): void {
  localStorage.removeItem(KEY);
}
