import type { CloudGachaRecord } from '@efgachahelper/shared';
import { syncApi } from '../../lib/syncApi';
import {
  dbAcknowledgeUploads,
  dbGetGachaRecords,
  dbGetWeaponRecords,
  dbSaveGachaRecords,
  dbSaveWeaponRecords,
} from '../../lib/db';
import {
  dbGachaRecordToCloud,
  dbWeaponRecordToCloud,
  cloudToDBGachaRecord,
  cloudToDBWeaponRecord,
} from './converters';

type AccountSync = {
  uid: string;
  cloudUid: string;
  region: string;
  hgUid?: string;
  cloudUser: string;
  accessToken: string;
  serverCursor: string | undefined;
  forceFullDownload: boolean;
  legacyCutoff: number;
};

export async function syncAccountRecords({
  uid,
  cloudUid,
  region,
  hgUid,
  cloudUser,
  accessToken,
  serverCursor,
  forceFullDownload,
  legacyCutoff,
}: AccountSync) {
  const uploaded = { characters: 0, weapons: 0 };
  const downloadedCounts = { characters: 0, weapons: 0 };
  const [localGachaRecords, localWeaponRecords] = await Promise.all([
    dbGetGachaRecords(uid),
    dbGetWeaponRecords(uid),
  ]);
  const localRecordsEmpty = localGachaRecords.length === 0 && localWeaponRecords.length === 0;

  const acknowledged = `cloud:${cloudUser}`;
  const shouldForceFullDownload = localRecordsEmpty || forceFullDownload;
  // Old installations have no upload receipts. Reconcile their identities once,
  // including older imports that the previous timestamp filter already skipped.
  const hasLegacy =
    localGachaRecords.some((r) => r.upload_state == null) ||
    localWeaponRecords.some((r) => r.upload_state == null);
  const legacySnapshot = hasLegacy
    ? await syncApi.downloadRecords(accessToken, { uid: cloudUid, region })
    : null;
  const remoteKeys = new Set(legacySnapshot?.records.map((r) => `${r.category}:${r.seqId}`));
  const needsUpload = (
    row: { upload_state?: string | null; seq_id: string; fetched_at: number },
    category: string,
  ) =>
    row.upload_state == null
      ? !remoteKeys.has(`${category}:${row.seq_id}`) || row.fetched_at > legacyCutoff
      : row.upload_state !== acknowledged;
  const characters = localGachaRecords.filter((r) => needsUpload(r, 'character'));
  const weapons = localWeaponRecords.filter((r) => needsUpload(r, 'weapon'));
  const uploadedKeys = legacySnapshot ? new Set<string>() : null;

  // Keep large first-time reconciliations below the server transaction limit.
  for (const [category, rows] of [
    ['character', characters],
    ['weapon', weapons],
  ] as const) {
    for (let offset = 0; offset < rows.length; offset += 200) {
      const batch = rows.slice(offset, offset + 200);
      const records: CloudGachaRecord[] = batch.map((row) =>
        'char_id' in row ? dbGachaRecordToCloud(row) : dbWeaponRecordToCloud(row),
      );
      const upload = await syncApi.uploadRecords(accessToken, {
        uid: cloudUid,
        region,
        ...(hgUid ? { hgUid } : {}),
        records,
      });
      await dbAcknowledgeUploads(uid, cloudUser, category, batch);
      if (uploadedKeys)
        for (const record of records) uploadedKeys.add(`${category}:${record.seqId}`);

      uploaded.characters += upload.uploadedByCategory.character;
      uploaded.weapons += upload.uploadedByCategory.weapon;
    }
  }
  const downloadResult =
    legacySnapshot ??
    (await syncApi.downloadRecords(accessToken, {
      uid: cloudUid,
      region,
      ...(serverCursor && !shouldForceFullDownload ? { since: serverCursor } : {}),
    }));
  // A migration snapshot predates our uploads; it must not undo those writes.
  const downloaded = uploadedKeys
    ? downloadResult.records.filter((r) => !uploadedKeys.has(`${r.category}:${r.seqId}`))
    : downloadResult.records;

  // 分离角色和武器记录
  const downloadedCharRecords = downloaded
    .filter((r) => r.category === 'character')
    .map((r) => cloudToDBGachaRecord(r, uid));
  const downloadedWeaponRecords = downloaded
    .filter((r) => r.category === 'weapon')
    .map((r) => cloudToDBWeaponRecord(r, uid));

  // 幂等合并新增和修正；写入失败时保留原下载游标以便重试。
  if (downloadedCharRecords.length > 0) {
    const added = await dbSaveGachaRecords(downloadedCharRecords, cloudUser);
    downloadedCounts.characters += added;
  }
  if (downloadedWeaponRecords.length > 0) {
    const added = await dbSaveWeaponRecords(downloadedWeaponRecords, cloudUser);
    downloadedCounts.weapons += added;
  }

  if (legacySnapshot) {
    // Identical downloaded rows are a no-op in SQLite and also need a receipt.
    await dbAcknowledgeUploads(
      uid,
      cloudUser,
      'character',
      localGachaRecords.filter((row) => row.upload_state == null && !needsUpload(row, 'character')),
    );
    await dbAcknowledgeUploads(
      uid,
      cloudUser,
      'weapon',
      localWeaponRecords.filter((row) => row.upload_state == null && !needsUpload(row, 'weapon')),
    );
  }
  return { uploaded, downloaded: downloadedCounts, serverCursor: downloadResult.lastSyncAt };
}
