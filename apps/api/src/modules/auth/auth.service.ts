import argon2 from 'argon2';
import { createHmac, randomInt, randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { StringValue } from 'ms';

import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import { RegistrationService } from '../registration/registration.service';

type Tokens = {
  accessToken: string;
  refreshToken: string;
};

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly mail: MailService,
    private readonly registration: RegistrationService,
  ) {}

  private accessSecret() {
    return this.config.getOrThrow<string>('JWT_ACCESS_SECRET');
  }
  private refreshSecret() {
    return this.config.getOrThrow<string>('JWT_REFRESH_SECRET');
  }
  private codeHash(email: string, code: string, type: string) {
    return createHmac('sha256', this.refreshSecret())
      .update(JSON.stringify([email, type, code]))
      .digest('hex');
  }

  private accessExpiresIn() {
    return (this.config.get<string>('JWT_ACCESS_EXPIRES_IN', { infer: true }) ??
      '15m') as StringValue;
  }

  private refreshExpiresIn() {
    return (this.config.get<string>('JWT_REFRESH_EXPIRES_IN', { infer: true }) ??
      '30d') as StringValue;
  }

  private getJwtExpiresAt(token: string): Date | null {
    const decoded = this.jwt.decode<{ exp?: number }>(token);
    const exp = decoded?.exp;
    if (!exp || typeof exp !== 'number') return null;
    return new Date(exp * 1000);
  }

  private async issueTokens(
    userId: string,
    email: string,
    database: Prisma.TransactionClient = this.prisma,
  ): Promise<Tokens> {
    // Serialize token issuance with administrative revocation/disable operations.
    await database.$queryRaw`SELECT id FROM User WHERE id = ${userId} FOR UPDATE`;
    const user = await database.user.findUnique({ where: { id: userId } });
    if (!user || user.disabledAt) throw new UnauthorizedException('账号不可用');
    const accessToken = await this.jwt.signAsync(
      { sub: userId, email, version: user.authVersion },
      { secret: this.accessSecret(), expiresIn: this.accessExpiresIn() },
    );

    const tokenId = randomUUID();
    const refreshToken = await this.jwt.signAsync(
      { sub: userId, email, version: user.authVersion },
      { secret: this.refreshSecret(), expiresIn: this.refreshExpiresIn(), jwtid: tokenId },
    );

    const tokenHash = await argon2.hash(refreshToken);

    // 以 refresh JWT 自身的 exp 为准，避免配置/库解析差异导致 DB 过期时间不一致
    const expiresAt =
      this.getJwtExpiresAt(refreshToken) ?? new Date(Date.now() + 1000 * 60 * 60 * 24 * 30);

    await database.refreshToken.create({
      data: {
        id: tokenId,
        userId,
        tokenHash,
        expiresAt,
      },
    });

    return { accessToken, refreshToken };
  }

  // 生成 6 位数字验证码
  private generateCode(): string {
    return randomInt(100000, 1000000).toString();
  }

  // 发送验证码
  async sendVerificationCode(
    email: string,
    type: 'register' | 'reset',
    turnstileToken?: string,
    ip?: string,
  ) {
    await this.registration.authorize(type, turnstileToken, ip);
    email = email.trim().toLowerCase();
    // 检查用户是否存在
    const existingUser = await this.prisma.user.findUnique({ where: { email } });

    if (type === 'register' && existingUser) {
      throw new ConflictException('该邮箱已注册');
    }
    if (type === 'reset' && !existingUser) {
      throw new BadRequestException('该邮箱未注册');
    }
    if (existingUser?.disabledAt) throw new BadRequestException('账号已被禁用');

    // One challenge per email and purpose; reservation is atomic across concurrent requests.
    const now = new Date();
    const code = this.generateCode();
    const saved = await this.prisma.$transaction(async (tx) => {
      await tx.verificationCode.createMany({
        data: [{ email, type, code: '', expiresAt: new Date(0), createdAt: new Date(0) }],
        skipDuplicates: true,
      });
      const id = randomUUID();
      const reserved = await tx.verificationCode.updateMany({
        where: { email, type, createdAt: { lte: new Date(now.getTime() - 60_000) } },
        data: {
          id,
          code: this.codeHash(email, code, type),
          attempts: 0,
          usedAt: null,
          createdAt: now,
          expiresAt: new Date(now.getTime() + 600_000),
        },
      });
      if (reserved.count !== 1) throw new BadRequestException('请勿频繁发送验证码，请稍后再试');
      return id;
    });
    try {
      if (!(await this.mail.sendVerificationCode(email, code, type)))
        throw new Error('Mail unavailable');
    } catch {
      await this.prisma.verificationCode.deleteMany({ where: { id: saved } });
      throw new BadRequestException('验证码发送失败，请稍后再试');
    }
    return { ok: true, message: '验证码已发送' };
  }

  private async verifyCode(email: string, code: string, type: 'register' | 'reset') {
    const record = await this.prisma.verificationCode.findUnique({
      where: { email_type: { email, type } },
    });
    if (!record || record.usedAt || record.expiresAt <= new Date() || record.attempts >= 5)
      throw new BadRequestException('验证码无效或已过期');
    if (record.code !== this.codeHash(email, code, type)) {
      await this.prisma.verificationCode.updateMany({
        where: { id: record.id, usedAt: null, attempts: { lt: 5 } },
        data: { attempts: { increment: 1 } },
      });
      throw new BadRequestException('验证码无效或已过期');
    }
    return record.id;
  }
  private async consumeCode(tx: Prisma.TransactionClient, id: string) {
    const result = await tx.verificationCode.updateMany({
      where: { id, usedAt: null, attempts: { lt: 5 }, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    });
    if (result.count !== 1) throw new BadRequestException('验证码无效或已过期');
  }

  // 检查邮箱是否已注册
  async checkEmail(email: string) {
    email = email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    return { registered: !!user };
  }

  async register(
    email: string,
    password: string,
    code: string,
    turnstileToken?: string,
    ip?: string,
  ) {
    await this.registration.authorize('register', turnstileToken, ip);
    email = email.trim().toLowerCase();
    const codeId = await this.verifyCode(email, code, 'register');
    if (await this.prisma.user.findUnique({ where: { email } }))
      throw new ConflictException('该邮箱已注册');
    const passwordHash = await argon2.hash(password);
    return this.prisma.$transaction(async (tx) => {
      await this.consumeCode(tx, codeId);
      const user = await tx.user.create({
        data: { email, passwordHash },
        select: { id: true, email: true, createdAt: true },
      });
      return { user, ...(await this.issueTokens(user.id, user.email, tx)) };
    });
  }
  async resetPassword(
    email: string,
    code: string,
    newPassword: string,
    turnstileToken?: string,
    ip?: string,
  ) {
    await this.registration.authorize('reset', turnstileToken, ip);
    email = email.trim().toLowerCase();
    const codeId = await this.verifyCode(email, code, 'reset');
    const passwordHash = await argon2.hash(newPassword);
    await this.prisma.$transaction(async (tx) => {
      // Lock before the first read so concurrent account changes cannot leave a stale snapshot.
      await tx.$queryRaw`SELECT id FROM User WHERE email = ${email} FOR UPDATE`;
      const account = await tx.user.findUnique({ where: { email } });
      if (!account || account.disabledAt) throw new UnauthorizedException('账号不可用');
      await this.consumeCode(tx, codeId);
      const user = await tx.user.update({
        where: { email },
        data: { passwordHash, authVersion: { increment: 1 } },
      });
      await tx.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });
    return { ok: true, message: '密码重置成功' };
  }

  async login(email: string, password: string, turnstileToken?: string, ip?: string) {
    await this.registration.authorize('login', turnstileToken, ip);
    email = email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.disabledAt) throw new UnauthorizedException('邮箱或密码错误或账号不可用');

    const ok = await argon2.verify(user.passwordHash, password);
    if (!ok) throw new UnauthorizedException('邮箱或密码错误');

    const tokens = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM User WHERE id = ${user.id} FOR UPDATE`;
      const current = await tx.user.findUnique({ where: { id: user.id } });
      if (
        !current ||
        current.disabledAt ||
        current.passwordHash !== user.passwordHash ||
        current.authVersion !== user.authVersion
      )
        throw new UnauthorizedException('登录状态已变化，请重新登录');
      return this.issueTokens(user.id, user.email, tx);
    });
    return {
      user: { id: user.id, email: user.email },
      ...tokens,
    };
  }

  async refresh(refreshToken: string) {
    // 先校验 refresh token 签名
    let payload: { sub: string; email: string; jti: string; version?: number };
    try {
      payload = await this.jwt.verifyAsync(refreshToken, { secret: this.refreshSecret() });
    } catch (e) {
      // 更精确的错误信息，便于客户端区分“过期 vs 无效”
      if (
        e &&
        typeof e === 'object' &&
        'name' in e &&
        (e as { name?: string }).name === 'TokenExpiredError'
      ) {
        throw new UnauthorizedException('refresh token 已过期');
      }
      throw new UnauthorizedException('refresh token 无效');
    }

    if (typeof payload.jti !== 'string') throw new UnauthorizedException('refresh token 无效');
    const match = await this.prisma.refreshToken.findUnique({ where: { id: payload.jti } });
    if (
      !match ||
      match.userId !== payload.sub ||
      match.revokedAt ||
      match.expiresAt <= new Date() ||
      !(await argon2.verify(match.tokenHash, refreshToken))
    )
      throw new UnauthorizedException('refresh token 已失效');

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM User WHERE id = ${payload.sub} FOR UPDATE`;
      const user = await tx.user.findUnique({ where: { id: payload.sub } });
      if (!user || user.disabledAt || (payload.version ?? 0) !== user.authVersion)
        throw new UnauthorizedException('登录已失效');
      const revoked = await tx.refreshToken.updateMany({
        where: { id: match.id, revokedAt: null, expiresAt: { gt: new Date() } },
        data: { revokedAt: new Date() },
      });
      if (revoked.count !== 1) throw new UnauthorizedException('refresh token 已失效');
      return this.issueTokens(payload.sub, payload.email, tx);
    });
  }

  async logout(refreshToken: string) {
    // 不抛细节错误，尽量幂等
    try {
      const payload = await this.jwt.verifyAsync<{ sub: string; jti: string }>(refreshToken, {
        secret: this.refreshSecret(),
      });
      if (typeof payload.jti !== 'string') return { ok: true };
      const match = await this.prisma.refreshToken.findUnique({ where: { id: payload.jti } });
      if (
        !match ||
        match.userId !== payload.sub ||
        match.revokedAt ||
        !(await argon2.verify(match.tokenHash, refreshToken))
      )
        return { ok: true };
      await this.prisma.refreshToken.updateMany({
        where: { id: match.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return { ok: true };
    } catch {
      return { ok: true };
    }
  }

  /**
   * 注销账号（删除用户及其所有关联数据）
   * 危险操作：会永久删除用户账号、所有游戏账号、抽卡记录、refresh token 等
   */
  async deleteAccount(userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.findUnique({ where: { id: userId } });
      const recordsDeleted = await tx.gachaRecord.count({ where: { gameAccount: { userId } } });
      const accountsDeleted = await tx.gameAccount.count({ where: { userId } });
      await tx.leaderboardCache.deleteMany({ where: { userId } });
      if (user) await tx.verificationCode.deleteMany({ where: { email: user.email } });
      await tx.user.delete({ where: { id: userId } });
      return { deleted: true, gameAccountsDeleted: accountsDeleted, recordsDeleted };
    });
  }
}
