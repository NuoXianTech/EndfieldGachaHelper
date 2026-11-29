import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { Prisma } from '@prisma/client';
import { CloudGachaRecordDto, GachaCategory, CreateGameAccountDto } from './dto/sync.dto';

@Injectable()
export class SyncService {
  constructor(private readonly prisma: PrismaService) {}

  // ============== 游戏账号管理 ==============

  /**
   * 获取用户的所有游戏账号
   */
  async getGameAccounts(userId: string) {
    return this.prisma.gameAccount.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * 获取或创建游戏账号
   */
  async getOrCreateGameAccount(
    userId: string,
    data: CreateGameAccountDto,
    database: Prisma.TransactionClient = this.prisma,
  ) {
    await database.gameAccount.createMany({
      data: [{ userId, uid: data.uid, region: data.region, hgUid: data.hgUid ?? null }],
      skipDuplicates: true,
    });
    if (data.hgUid)
      await database.gameAccount.updateMany({
        where: { userId, uid: data.uid, region: data.region },
        data: { hgUid: data.hgUid },
      });
    return database.gameAccount.findUniqueOrThrow({
      where: { userId_uid_region: { userId, uid: data.uid, region: data.region } },
    });
  }

  /**
   * 删除游戏账号（同时删除关联的抽卡记录）
   */
  async deleteGameAccount(userId: string, uid: string, region: string) {
    const account = await this.prisma.gameAccount.findUnique({
      where: {
        userId_uid_region: {
          userId,
          uid,
          region,
        },
      },
    });

    if (!account) {
      throw new NotFoundException('游戏账号不存在');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.leaderboardCache.deleteMany({ where: { gameAccountId: account.id } });
      await tx.gameAccount.delete({ where: { id: account.id } });
    });

    return { deleted: true };
  }

  // ============== 同步数据操作 ==============

  /**
   * 上传抽卡记录（批量 upsert）
   * 使用 gameAccountId + seqId + category 作为唯一约束，确保同一条抽卡记录不会重复存储
   */
  async uploadRecords(
    userId: string,
    uid: string,
    region: string,
    hgUid: string | undefined,
    records: CloudGachaRecordDto[],
  ) {
    return this.prisma.$transaction(
      async (tx) => {
        const gameAccount = await this.getOrCreateGameAccount(
          userId,
          { uid, region, ...(hgUid ? { hgUid } : {}) },
          tx,
        );
        const changedAt = await this.lockAccount(tx, gameAccount.id);
        let uploaded = 0;
        let skipped = 0;
        const uploadedByCategory = { character: 0, weapon: 0 };
        for (const record of records) {
          const identity = {
            gameAccountId: gameAccount.id,
            seqId: record.seqId,
            category: record.category,
          };
          const existing = await tx.gachaRecord.findUnique({
            where: { unique_gacha_record: identity },
          });
          const data = {
            ...identity,
            recordUid: record.recordUid,
            poolId: record.poolId,
            poolName: record.poolName,
            itemId: record.itemId,
            itemName: record.itemName,
            rarity: record.rarity,
            isNew: record.isNew,
            gachaTs: record.gachaTs,
            fetchedAt: BigInt(record.fetchedAt),
            isFree: record.isFree ?? null,
            weaponType: record.weaponType ?? null,
          };
          if (
            existing &&
            (Object.keys(data) as Array<keyof typeof data>).every(
              (key) => existing[key] === data[key],
            )
          ) {
            skipped++;
            continue;
          }
          if (existing)
            await tx.gachaRecord.update({
              where: { id: existing.id },
              data: { ...data, updatedAt: changedAt },
            });
          else await tx.gachaRecord.create({ data: { ...data, updatedAt: changedAt } });
          uploaded++;
          uploadedByCategory[record.category]++;
        }
        return { uploaded, skipped, total: records.length, uploadedByCategory };
      },
      { maxWait: 10_000, timeout: 60_000 },
    );
  }

  /** Serialize uploads and download snapshots on the same account using the database clock. */
  private async lockAccount(tx: Prisma.TransactionClient, accountId: string): Promise<Date> {
    await tx.$queryRaw`SELECT id FROM GameAccount WHERE id = ${accountId} FOR UPDATE`;
    const [clock] = await tx.$queryRaw<Array<{ now: Date }>>`SELECT CURRENT_TIMESTAMP(3) AS now`;
    if (!clock) throw new Error('Database clock unavailable');
    return clock.now;
  }

  /**
   * 下载抽卡记录
   */
  async downloadRecords(
    userId: string,
    uid: string,
    region: string,
    category?: GachaCategory,
    since?: string,
  ) {
    // 查找游戏账号
    const gameAccount = await this.prisma.gameAccount.findUnique({
      where: {
        userId_uid_region: {
          userId,
          uid,
          region,
        },
      },
    });

    if (!gameAccount) {
      return {
        records: [],
        total: 0,
        // 不推进不存在账号的游标，避免漏掉与本次查询并发创建的账号记录。
        lastSyncAt: since ?? new Date(0).toISOString(),
      };
    }

    const accountId = gameAccount.id;
    return this.prisma.$transaction(async (tx) => {
      const cursor = await this.lockAccount(tx, accountId);
      const records = await tx.gachaRecord.findMany({
        where: {
          gameAccountId: accountId,
          ...(category ? { category } : {}),
          ...(since ? { updatedAt: { gte: new Date(since) } } : {}),
        },
        orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
      });
      return {
        records: records.map((r) => ({
          recordUid: r.recordUid,
          category: r.category as GachaCategory,
          poolId: r.poolId,
          poolName: r.poolName,
          itemId: r.itemId,
          itemName: r.itemName,
          rarity: r.rarity,
          isNew: r.isNew,
          gachaTs: r.gachaTs,
          seqId: r.seqId,
          fetchedAt: Number(r.fetchedAt),
          isFree: r.isFree ?? undefined,
          weaponType: r.weaponType ?? undefined,
        })),
        total: records.length,
        lastSyncAt: cursor.toISOString(),
      };
    });
  }

  /**
   * 获取同步状态（各账号的记录统计）
   */
  async getSyncStatus(userId: string) {
    const accounts = await this.prisma.gameAccount.findMany({
      where: { userId },
      include: {
        gachaRecords: {
          select: {
            category: true,
            gachaTs: true,
            seqId: true,
          },
        },
      },
    });

    return {
      accounts: accounts.map((account) => {
        // 唯一约束在写入时保证同一账号、类别和序号只有一条记录。
        const characterCount = account.gachaRecords.filter(
          (r) => r.category === 'character',
        ).length;
        const weaponCount = account.gachaRecords.length - characterCount;

        // 找最新的记录时间
        const allTimes = account.gachaRecords.map((r) => r.gachaTs);
        const lastRecordAt = allTimes.length > 0 ? allTimes.sort().reverse()[0] : null;

        return {
          uid: account.uid,
          region: account.region,
          characterCount,
          weaponCount,
          lastRecordAt,
        };
      }),
    };
  }

  /**
   * 删除用户的所有云端数据（包括所有游戏账号和抽卡记录）
   * 这是一个危险操作，会永久删除数据
   */
  async deleteAllUserData(userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const recordsDeleted = await tx.gachaRecord.count({ where: { gameAccount: { userId } } });
      await tx.leaderboardCache.deleteMany({ where: { userId } });
      const accounts = await tx.gameAccount.deleteMany({ where: { userId } });
      return { deleted: true, accountsDeleted: accounts.count, recordsDeleted };
    });
  }
}
