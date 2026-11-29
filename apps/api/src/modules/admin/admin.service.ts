import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { LeaderboardService } from '../leaderboard/leaderboard.service';
import { AdminListDto } from './dto/admin.dto';

type Actor = { username: string; ip: string };
const userSelect = {
  id: true,
  email: true,
  createdAt: true,
  disabledAt: true,
  leaderboardBlocked: true,
  leaderboardSettings: { select: { participate: true, hideUid: true } },
  _count: { select: { gameAccounts: true } },
} satisfies Prisma.UserSelect;

@Injectable()
export class AdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly leaderboard: LeaderboardService,
    private readonly config: ConfigService,
  ) {}

  private log(
    tx: Prisma.TransactionClient,
    actor: Actor,
    action: string,
    targetType: string,
    targetId: string | null,
    summary: string,
  ) {
    return tx.adminAuditLog.create({
      data: { actor: actor.username, ip: actor.ip, action, targetType, targetId, summary },
    });
  }
  private async user(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw`SELECT id FROM User WHERE id = ${id} FOR UPDATE`;
    const user = await tx.user.findUnique({ where: { id } });
    if (!user) throw new NotFoundException('用户不存在');
    return user;
  }
  private confirm(value: string, expected: string) {
    if (value !== expected) throw new BadRequestException('确认内容不匹配');
  }

  async overview() {
    const [users, disabledUsers, accounts, records, participants, latestUsers, recentActions] =
      await Promise.all([
        this.prisma.user.count(),
        this.prisma.user.count({ where: { disabledAt: { not: null } } }),
        this.prisma.gameAccount.count(),
        this.prisma.gachaRecord.count(),
        this.prisma.leaderboardSettings.count({
          where: { participate: true, user: { disabledAt: null, leaderboardBlocked: false } },
        }),
        this.prisma.user.findMany({ take: 5, orderBy: { createdAt: 'desc' }, select: userSelect }),
        this.prisma.adminAuditLog.findMany({
          take: 5,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        }),
      ]);
    return {
      users,
      disabledUsers,
      accounts,
      records,
      participants,
      latestUsers,
      recentActions,
      service: {
        database: true,
        uptimeSeconds: Math.floor(process.uptime()),
        environment: this.config.get<string>('NODE_ENV', 'development'),
        mailConfigured: ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'].every((key) =>
          Boolean(this.config.get(key)),
        ),
        now: new Date(),
      },
    };
  }

  async users(query: AdminListDto) {
    const where: Prisma.UserWhereInput = {
      ...(query.search
        ? { OR: [{ email: { contains: query.search } }, { id: query.search }] }
        : {}),
      ...(query.status === 'disabled'
        ? { disabledAt: { not: null } }
        : query.status === 'active'
          ? { disabledAt: null }
          : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: userSelect,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.user.count({ where }),
    ]);
    return { items, total, page: query.page, pageSize: query.pageSize };
  }
  async userDetails(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id }, select: userSelect });
    if (!user) throw new NotFoundException('用户不存在');
    const [records, sessions] = await Promise.all([
      this.prisma.gachaRecord.count({ where: { gameAccount: { userId: id } } }),
      this.prisma.refreshToken.count({
        where: { userId: id, revokedAt: null, expiresAt: { gt: new Date() } },
      }),
    ]);
    return { ...user, records, sessions };
  }
  async setDisabled(id: string, disabled: boolean, actor: Actor) {
    return this.prisma.$transaction(async (tx) => {
      await this.user(tx, id);
      await tx.user.update({
        where: { id },
        data: { disabledAt: disabled ? new Date() : null, authVersion: { increment: 1 } },
      });
      await tx.refreshToken.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (disabled) await tx.leaderboardCache.deleteMany({ where: { userId: id } });
      await this.log(
        tx,
        actor,
        disabled ? 'user.disable' : 'user.enable',
        'user',
        id,
        disabled ? '禁用用户并撤销登录会话' : '启用用户',
      );
      return { ok: true };
    });
  }
  async revoke(id: string, actor: Actor) {
    return this.prisma.$transaction(async (tx) => {
      await this.user(tx, id);
      await tx.user.update({ where: { id }, data: { authVersion: { increment: 1 } } });
      await tx.refreshToken.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await this.log(tx, actor, 'user.revoke', 'user', id, '撤销用户全部登录会话');
      return { ok: true };
    });
  }
  async setRanking(id: string, blocked: boolean, actor: Actor) {
    return this.prisma.$transaction(async (tx) => {
      await this.user(tx, id);
      await tx.user.update({ where: { id }, data: { leaderboardBlocked: blocked } });
      if (blocked) await tx.leaderboardCache.deleteMany({ where: { userId: id } });
      await this.log(
        tx,
        actor,
        blocked ? 'ranking.block' : 'ranking.allow',
        'user',
        id,
        blocked ? '禁止参与排行榜' : '恢复排行榜资格',
      );
      return { ok: true };
    });
  }
  async deleteUser(id: string, confirmation: string, actor: Actor) {
    return this.prisma.$transaction(async (tx) => {
      const user = await this.user(tx, id);
      this.confirm(confirmation, user.email);
      await tx.leaderboardCache.deleteMany({ where: { userId: id } });
      await tx.verificationCode.deleteMany({ where: { email: user.email } });
      await tx.user.delete({ where: { id } });
      await this.log(tx, actor, 'user.delete', 'user', id, '删除用户及其全部云端数据');
      return { ok: true };
    });
  }
  async accounts(query: AdminListDto) {
    const where: Prisma.GameAccountWhereInput = {
      ...(query.userId ? { userId: query.userId } : {}),
      ...(query.search
        ? {
            OR: [
              { uid: { contains: query.search } },
              { user: { email: { contains: query.search } } },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.gameAccount.findMany({
        where,
        select: {
          id: true,
          uid: true,
          region: true,
          createdAt: true,
          user: { select: { id: true, email: true } },
          _count: { select: { gachaRecords: true } },
        },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.gameAccount.count({ where }),
    ]);
    return { items, total, page: query.page, pageSize: query.pageSize };
  }
  async records(query: AdminListDto) {
    if (!query.accountId) throw new BadRequestException('请选择游戏账号');
    const where: Prisma.GachaRecordWhereInput = {
      gameAccountId: query.accountId,
      ...(query.category ? { category: query.category } : {}),
      ...(query.search
        ? {
            OR: [
              { itemName: { contains: query.search } },
              { poolName: { contains: query.search } },
              { seqId: query.search },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.gachaRecord.findMany({
        where,
        select: {
          id: true,
          category: true,
          poolName: true,
          itemName: true,
          rarity: true,
          seqId: true,
          gachaTs: true,
          isFree: true,
        },
        orderBy: [{ gachaTs: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.gachaRecord.count({ where }),
    ]);
    return { items, total, page: query.page, pageSize: query.pageSize };
  }
  async deleteAccount(id: string, confirmation: string, actor: Actor) {
    return this.prisma.$transaction(async (tx) => {
      const account = await tx.gameAccount.findUnique({ where: { id } });
      if (!account) throw new NotFoundException('游戏账号不存在');
      this.confirm(confirmation, account.uid);
      await tx.leaderboardCache.deleteMany({ where: { gameAccountId: id } });
      await tx.gameAccount.delete({ where: { id } });
      await this.log(tx, actor, 'account.delete', 'gameAccount', id, '删除游戏账号及其云端记录');
      return { ok: true };
    });
  }
  async deleteRecord(id: string, confirmation: string, actor: Actor) {
    return this.prisma.$transaction(async (tx) => {
      const record = await tx.gachaRecord.findUnique({ where: { id } });
      if (!record) throw new NotFoundException('记录不存在');
      this.confirm(confirmation, record.seqId);
      await tx.gachaRecord.delete({ where: { id } });
      await tx.leaderboardCache.deleteMany({ where: { gameAccountId: record.gameAccountId } });
      await this.log(tx, actor, 'record.delete', 'record', id, '删除一条云端寻访记录');
      return { ok: true };
    });
  }
  async logs(query: AdminListDto) {
    const where: Prisma.AdminAuditLogWhereInput = query.search
      ? {
          OR: [
            { actor: { contains: query.search } },
            { action: { contains: query.search } },
            { summary: { contains: query.search } },
            { targetId: query.search },
          ],
        }
      : {};
    const [items, total] = await this.prisma.$transaction([
      this.prisma.adminAuditLog.findMany({
        where,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
      this.prisma.adminAuditLog.count({ where }),
    ]);
    return { items, total, page: query.page, pageSize: query.pageSize };
  }
  async refreshRanking(actor: Actor) {
    try {
      await this.leaderboard.forceRefresh();
      await this.log(this.prisma, actor, 'ranking.refresh', 'ranking', null, '手动刷新排行榜');
      return { ok: true };
    } catch {
      await this.log(
        this.prisma,
        actor,
        'ranking.refresh_failed',
        'ranking',
        null,
        '排行榜刷新失败',
      );
      throw new ServiceUnavailableException('排行榜刷新失败，请检查服务日志');
    }
  }
}
