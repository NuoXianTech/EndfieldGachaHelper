import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { isFeaturedItem } from '@efgachahelper/pool-data';
import { PoolCatalogService } from './pool-catalog.service';
import {
  LeaderboardType,
  UpdateLeaderboardSettingsDto,
  LeaderboardResponse,
  LeaderboardSettingsResponse,
} from './dto/leaderboard.dto';

// 常量定义
const MAX_LEADERBOARD_SIZE = 100;

@Injectable()
export class LeaderboardService implements OnModuleInit {
  private readonly logger = new Logger(LeaderboardService.name);

  /**
   * 存储每种排行榜类型的真实更新时间
   * 用于在没有数据时也能返回正确的更新时间
   */
  private lastUpdatedAt: Map<string, Date> = new Map();
  private refreshing: Promise<void> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly pools: PoolCatalogService,
  ) {}

  /**
   * 模块初始化时从数据库加载排行榜的最后更新时间
   */
  async onModuleInit() {
    await this.loadLastUpdatedAt();
  }

  /**
   * 从数据库中恢复每种排行榜的最后更新时间
   */
  private async loadLastUpdatedAt() {
    const types = [
      LeaderboardType.TOTAL_PULLS,
      LeaderboardType.SIX_STAR_COUNT,
      LeaderboardType.OFF_BANNER_COUNT,
    ];

    for (const type of types) {
      const latest = await this.prisma.leaderboardCache.findFirst({
        where: { type },
        orderBy: { cachedAt: 'desc' },
        select: { cachedAt: true },
      });

      if (latest) {
        this.lastUpdatedAt.set(type, latest.cachedAt);
        this.logger.log(`已加载 ${type} 排行榜最后更新时间: ${latest.cachedAt.toISOString()}`);
      }
    }
  }

  // ============== 用户设置管理 ==============

  /**
   * 获取用户的排行榜设置
   */
  async getSettings(userId: string): Promise<LeaderboardSettingsResponse> {
    const settings = await this.prisma.leaderboardSettings.findUnique({
      where: { userId },
    });

    return {
      participate: settings?.participate ?? false,
      hideUid: settings?.hideUid ?? false,
    };
  }

  /**
   * 更新用户的排行榜设置
   */
  async updateSettings(
    userId: string,
    dto: UpdateLeaderboardSettingsDto,
  ): Promise<LeaderboardSettingsResponse> {
    const settings = await this.prisma.$transaction(async (tx) => {
      const saved = await tx.leaderboardSettings.upsert({
        where: { userId },
        create: {
          userId,
          participate: dto.participate ?? false,
          hideUid: dto.hideUid ?? false,
        },
        update: {
          ...(dto.participate !== undefined && { participate: dto.participate }),
          ...(dto.hideUid !== undefined && { hideUid: dto.hideUid }),
        },
      });

      if (!saved.participate) await tx.leaderboardCache.deleteMany({ where: { userId } });
      return saved;
    });

    return {
      participate: settings.participate,
      hideUid: settings.hideUid,
    };
  }

  // ============== 排行榜数据查询 ==============

  /**
   * 获取排行榜数据
   */
  async getLeaderboard(
    type: LeaderboardType,
    limit: number = 50,
    userId?: string,
  ): Promise<LeaderboardResponse> {
    // Read current privacy preferences together with cached results. Stale rebuilds cannot
    // re-expose an opted-out user or an unmasked UID after settings have changed.
    return this.prisma.$transaction(async (tx) => {
      const cached = await tx.leaderboardCache.findMany({
        where: { type },
        orderBy: { rank: 'asc' },
      });
      const accounts = await tx.gameAccount.findMany({
        where: {
          id: { in: cached.map((entry) => entry.gameAccountId) },
          user: {
            disabledAt: null,
            leaderboardBlocked: false,
            leaderboardSettings: { is: { participate: true } },
          },
        },
        select: {
          id: true,
          userId: true,
          uid: true,
          region: true,
          user: { select: { leaderboardSettings: { select: { hideUid: true } } } },
        },
      });
      const byId = new Map(accounts.map((account) => [account.id, account]));
      const visible = cached.flatMap((entry) => {
        const account = byId.get(entry.gameAccountId);
        return account && account.userId === entry.userId ? [{ entry, account }] : [];
      });
      const result: LeaderboardResponse = {
        type,
        entries: visible
          .slice(0, Math.min(limit, MAX_LEADERBOARD_SIZE))
          .map(({ entry, account }, index) => ({
            rank: index + 1,
            displayUid: account.user.leaderboardSettings?.hideUid
              ? this.maskUid(account.uid)
              : account.uid,
            region: this.formatRegion(account.region),
            value: entry.value,
            uidHidden: account.user.leaderboardSettings?.hideUid ?? false,
          })),
        totalCount: visible.length,
        updatedAt: this.lastUpdatedAt.get(type)?.toISOString() ?? null,
      };
      const myIndex = userId ? visible.findIndex(({ entry }) => entry.userId === userId) : -1;
      if (myIndex >= 0) {
        result.myRank = myIndex + 1;
        result.myValue = visible[myIndex]!.entry.value;
      }
      return result;
    });
  }

  // ============== 定时任务：更新排行榜 ==============

  /**
   * 每 5 分钟更新一次排行榜
   */
  @Cron(CronExpression.EVERY_5_MINUTES)
  async refreshLeaderboard() {
    try {
      await this.forceRefresh();
    } catch (error) {
      this.logger.error('排行榜数据更新失败:', error);
    }
  }

  forceRefresh(): Promise<void> {
    if (!this.refreshing) {
      this.refreshing = this.rebuild().finally(() => {
        this.refreshing = null;
      });
    }
    return this.refreshing;
  }

  private async rebuild() {
    this.logger.log('开始更新排行榜数据...');
    const results = await Promise.allSettled([
      this.refreshTotalPullsLeaderboard(),
      this.refreshSixStarCountLeaderboard(),
      this.refreshOffBannerCountLeaderboard(),
    ]);
    const failed = results.find((result) => result.status === 'rejected');
    if (failed?.status === 'rejected') throw failed.reason;
    this.logger.log('排行榜数据更新完成');
  }

  /**
   * 刷新累计抽数排行榜
   */
  private async refreshTotalPullsLeaderboard() {
    // 获取所有参与排行的用户
    const participatingUsers = await this.prisma.leaderboardSettings.findMany({
      where: { participate: true, user: { disabledAt: null, leaderboardBlocked: false } },
      select: { userId: true, hideUid: true },
    });

    if (participatingUsers.length === 0) {
      await this.clearLeaderboard(LeaderboardType.TOTAL_PULLS);
      return;
    }

    const userIds = participatingUsers.map((u) => u.userId);
    const hideUidMap = new Map(participatingUsers.map((u) => [u.userId, u.hideUid]));

    // 统计每个游戏账号的抽卡总数
    const stats = await this.prisma.gameAccount.findMany({
      where: { userId: { in: userIds } },
      select: {
        id: true,
        userId: true,
        uid: true,
        region: true,
        _count: {
          select: { gachaRecords: true },
        },
      },
    });

    // 按抽数排序
    const sorted = stats
      .filter((s) => s._count.gachaRecords > 0)
      .sort((a, b) => b._count.gachaRecords - a._count.gachaRecords)
      .slice(0, MAX_LEADERBOARD_SIZE);

    await this.saveLeaderboard(
      LeaderboardType.TOTAL_PULLS,
      sorted.map((s, i) => ({
        rank: i + 1,
        gameAccountId: s.id,
        userId: s.userId,
        uid: s.uid,
        region: s.region,
        value: s._count.gachaRecords,
        hideUid: hideUidMap.get(s.userId) ?? false,
      })),
    );
  }

  /**
   * 刷新六星数排行榜
   */
  private async refreshSixStarCountLeaderboard() {
    const participatingUsers = await this.prisma.leaderboardSettings.findMany({
      where: { participate: true, user: { disabledAt: null, leaderboardBlocked: false } },
      select: { userId: true, hideUid: true },
    });

    if (participatingUsers.length === 0) {
      await this.clearLeaderboard(LeaderboardType.SIX_STAR_COUNT);
      return;
    }

    const userIds = participatingUsers.map((u) => u.userId);
    const hideUidMap = new Map(participatingUsers.map((u) => [u.userId, u.hideUid]));

    // 获取所有参与用户的游戏账号
    const accounts = await this.prisma.gameAccount.findMany({
      where: { userId: { in: userIds } },
      select: {
        id: true,
        userId: true,
        uid: true,
        region: true,
      },
    });

    // 统计每个账号的六星数量
    const accountIds = accounts.map((a) => a.id);
    const sixStarCounts = await this.prisma.gachaRecord.groupBy({
      by: ['gameAccountId'],
      where: {
        gameAccountId: { in: accountIds },
        rarity: 6,
      },
      _count: {
        id: true,
      },
    });

    const countMap = new Map(sixStarCounts.map((c) => [c.gameAccountId, c._count.id]));

    // 合并数据并排序
    const sorted = accounts
      .map((a) => ({
        ...a,
        count: countMap.get(a.id) ?? 0,
      }))
      .filter((a) => a.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, MAX_LEADERBOARD_SIZE);

    await this.saveLeaderboard(
      LeaderboardType.SIX_STAR_COUNT,
      sorted.map((s, i) => ({
        rank: i + 1,
        gameAccountId: s.id,
        userId: s.userId,
        uid: s.uid,
        region: s.region,
        value: s.count,
        hideUid: hideUidMap.get(s.userId) ?? false,
      })),
    );
  }

  /**
   * 刷新歪数排行榜
   * "歪" 定义：在限定池（角色限定池或武器池）中抽到非UP的六星
   */
  private async refreshOffBannerCountLeaderboard() {
    const participatingUsers = await this.prisma.leaderboardSettings.findMany({
      where: { participate: true, user: { disabledAt: null, leaderboardBlocked: false } },
      select: { userId: true, hideUid: true },
    });

    if (participatingUsers.length === 0) {
      await this.clearLeaderboard(LeaderboardType.OFF_BANNER_COUNT);
      return;
    }

    const userIds = participatingUsers.map((u) => u.userId);
    const hideUidMap = new Map(participatingUsers.map((u) => [u.userId, u.hideUid]));

    // 获取所有参与用户的游戏账号
    const accounts = await this.prisma.gameAccount.findMany({
      where: { userId: { in: userIds } },
      select: {
        id: true,
        userId: true,
        uid: true,
        region: true,
      },
    });

    const accountIds = accounts.map((a) => a.id);

    // 获取所有六星记录（角色池和武器池都统计）
    const sixStarRecords = await this.prisma.gachaRecord.findMany({
      where: {
        gameAccountId: { in: accountIds },
        rarity: 6,
        category: { in: ['character', 'weapon'] },
      },
      select: {
        gameAccountId: true,
        category: true,
        poolId: true,
        itemId: true,
        itemName: true,
      },
    });

    // 统计每个账号的歪数
    const offBannerCounts = new Map<string, number>();
    const unknownPools = new Set<string>();
    const regions = new Map(accounts.map((account) => [account.id, account.region]));
    const metadata = new Map<string, Awaited<ReturnType<PoolCatalogService['resolve']>>>();
    // Resolve once per pool/region, outside the per-record counting loop.
    const lookups = new Map<string, { poolId: string; region: string }>();
    for (const record of sixStarRecords) {
      const region = regions.get(record.gameAccountId) ?? '1';
      const key = JSON.stringify([region, record.poolId]);
      if (!/^(standard|beginner)(_|$)/.test(record.poolId))
        lookups.set(key, { poolId: record.poolId, region });
    }
    await Promise.all(
      [...lookups].map(async ([key, { poolId, region }]) => {
        metadata.set(key, await this.pools.resolve(poolId, region));
      }),
    );

    for (const record of sixStarRecords) {
      const pool = metadata.get(
        JSON.stringify([regions.get(record.gameAccountId) ?? '1', record.poolId]),
      );
      if (!pool || pool.pool.up6_ids.length === 0) {
        if (!/^(standard|beginner)(_|$)/.test(record.poolId)) unknownPools.add(record.poolId);
        continue;
      }
      const category = pool.pool.pool_gacha_type === 'char' ? 'character' : 'weapon';
      if (
        record.category !== category ||
        (category === 'character' && ['standard', 'beginner'].includes(pool.pool.pool_type ?? ''))
      )
        continue;

      const isOffBanner = !isFeaturedItem(pool, { id: record.itemId, name: record.itemName });

      if (isOffBanner) {
        const current = offBannerCounts.get(record.gameAccountId) ?? 0;
        offBannerCounts.set(record.gameAccountId, current + 1);
      }
    }

    if (unknownPools.size > 0) {
      this.logger.warn(
        `缺少卡池元数据，未计入歪数统计: ${[...unknownPools].sort().join(', ')}。下次刷新会重试官方资料接口。`,
      );
    }

    // 合并数据并排序
    const sorted = accounts
      .map((a) => ({
        ...a,
        count: offBannerCounts.get(a.id) ?? 0,
      }))
      .filter((a) => a.count > 0)
      .sort((a, b) => b.count - a.count)
      .slice(0, MAX_LEADERBOARD_SIZE);

    await this.saveLeaderboard(
      LeaderboardType.OFF_BANNER_COUNT,
      sorted.map((s, i) => ({
        rank: i + 1,
        gameAccountId: s.id,
        userId: s.userId,
        uid: s.uid,
        region: s.region,
        value: s.count,
        hideUid: hideUidMap.get(s.userId) ?? false,
      })),
    );
  }

  /**
   * 保存排行榜数据到缓存表
   *
   * 使用事务保证"删除旧数据 + 插入新数据"的原子性，
   * 避免并发读取在两步之间看到空数据。
   */
  private async saveLeaderboard(
    type: LeaderboardType,
    entries: Array<{
      rank: number;
      gameAccountId: string;
      userId: string;
      uid: string;
      region: string;
      value: number;
      hideUid: boolean;
    }>,
  ) {
    const now = new Date();

    // 更新内存中的最后更新时间
    // 在事务中执行删除+插入，确保外部读取不会看到中间的空状态
    await this.prisma.$transaction(async (tx) => {
      // 清除旧数据
      await tx.leaderboardCache.deleteMany({
        where: { type },
      });

      // 插入新数据
      if (entries.length > 0) {
        await tx.leaderboardCache.createMany({
          data: entries.map((e) => ({
            type,
            rank: e.rank,
            gameAccountId: e.gameAccountId,
            userId: e.userId,
            displayUid: e.hideUid ? this.maskUid(e.uid) : e.uid,
            region: this.formatRegion(e.region),
            value: e.value,
            uidHidden: e.hideUid,
            cachedAt: now,
          })),
        });
      }
    });
    this.lastUpdatedAt.set(type, now);
  }

  /**
   * 清空指定类型的排行榜
   */
  private async clearLeaderboard(type: LeaderboardType) {
    const now = new Date();

    // 更新内存中的最后更新时间（即使清空也记录时间）
    await this.prisma.leaderboardCache.deleteMany({ where: { type } });
    this.lastUpdatedAt.set(type, now);
  }

  /**
   * 隐藏 UID：只显示后四位
   */
  private maskUid(uid: string): string {
    if (uid.length <= 4) {
      return '****' + uid;
    }
    return '*'.repeat(uid.length - 4) + uid.slice(-4);
  }

  /**
   * 格式化区服显示
   *
   * region 字段的可能格式：
   * - 国服：serverId（如 "1"）
   * - 国际服：serverId（如 "2", "3"）或 "gryphline@{serverId}"（如 "gryphline@2"）
   *
   * 客户端为避免国服/国际服 serverId 冲突，会将国际服编码为 "gryphline@{serverId}" 格式
   */
  private formatRegion(region: string): string {
    const value = region.trim();

    // 国际服：gryphline@{serverId} 格式（客户端为区分国服/国际服而编码）
    if (value.startsWith('gryphline@')) {
      return '国际服';
    }

    // 国服：serverId = 1
    if (value === '1') {
      return '国服';
    }

    // 国际服：serverId = 2 或 3
    if (value === '2' || value === '3') {
      return '国际服';
    }

    // 兼容旧数据格式（可能包含文字描述）
    const regionLower = value.toLowerCase();
    if (
      regionLower.includes('cn') ||
      regionLower.includes('bili') ||
      regionLower.includes('官服')
    ) {
      return '国服';
    }
    if (
      regionLower.includes('global') ||
      regionLower.includes('en') ||
      regionLower.includes('jp') ||
      regionLower.includes('kr')
    ) {
      return '国际服';
    }

    return value || '未知';
  }
}
