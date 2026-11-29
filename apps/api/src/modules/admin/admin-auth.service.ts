import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { FastifyRequest, FastifyReply } from 'fastify';
import { PrismaService } from '../prisma/prisma.service';

const COOKIE = 'efgh_admin_session';
const LIFETIME = 8 * 60 * 60;
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const equal = (left: string, right: string) =>
  timingSafeEqual(Buffer.from(digest(left)), Buffer.from(digest(right)));

@Injectable()
export class AdminAuthService {
  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  ensureEnabled() {
    if (this.config.get<string>('ADMIN_ENABLED') !== 'true') throw new NotFoundException();
  }

  private get username() {
    return this.config.getOrThrow<string>('ADMIN_USERNAME');
  }
  private credentialHash() {
    return createHmac('sha256', this.config.getOrThrow<string>('JWT_REFRESH_SECRET'))
      .update(JSON.stringify([this.username, this.config.getOrThrow<string>('ADMIN_PASSWORD')]))
      .digest('hex');
  }
  private csrf(tokenHash: string) {
    return createHmac('sha256', this.credentialHash()).update(tokenHash).digest('base64url');
  }

  requireBrowserRequest(request: FastifyRequest) {
    this.ensureEnabled();
    // A non-simple header prevents cross-site form/login submissions. Cross-origin requests
    // are rejected even when public API CORS is enabled for a separate frontend.
    if (
      request.headers['x-admin-request'] !== 'console' ||
      request.headers['sec-fetch-site'] === 'cross-site'
    )
      throw new ForbiddenException('请从管理控制台发起请求');
    const origin = request.headers.origin;
    if (origin) {
      try {
        if (new URL(origin).host !== request.host) throw new Error();
      } catch {
        throw new ForbiddenException('请求来源不匹配');
      }
    }
  }

  private options() {
    return {
      httpOnly: true,
      sameSite: 'strict' as const,
      secure: this.config.get('NODE_ENV') === 'production',
      path: '/',
    };
  }

  async login(username: string, password: string, request: FastifyRequest, reply: FastifyReply) {
    this.requireBrowserRequest(request);
    // Configured password is the literal login password. Hashing here only makes the
    // comparison constant length; administrators never generate or enter a hash.
    const userMatches = equal(username, this.username);
    const passwordMatches = equal(password, this.config.getOrThrow<string>('ADMIN_PASSWORD'));
    if (!userMatches || !passwordMatches) throw new UnauthorizedException('账号或密码错误');
    const token = randomBytes(32).toString('base64url');
    const tokenHash = digest(token);
    const expiresAt = new Date(Date.now() + LIFETIME * 1000);
    const previous = request.cookies[COOKIE];
    await this.prisma.$transaction(async (tx) => {
      await tx.adminSession.deleteMany({
        where: {
          OR: [
            { expiresAt: { lte: new Date() } },
            ...(previous ? [{ tokenHash: digest(previous) }] : []),
          ],
        },
      });
      await tx.adminSession.create({
        data: { tokenHash, credentialHash: this.credentialHash(), expiresAt },
      });
      await tx.adminAuditLog.create({
        data: {
          actor: this.username,
          action: 'admin.login',
          targetType: 'session',
          summary: '管理员登录',
          ip: request.ip,
        },
      });
    });
    reply.setCookie(COOKIE, token, { ...this.options(), maxAge: LIFETIME });
    return { username: this.username, csrfToken: this.csrf(tokenHash), expiresAt };
  }

  async authenticate(request: FastifyRequest) {
    this.ensureEnabled();
    this.requireBrowserRequest(request);
    const token = request.cookies[COOKIE];
    if (!token || token.length > 100) throw new UnauthorizedException('请登录管理控制台');
    const tokenHash = digest(token);
    const session = await this.prisma.adminSession.findUnique({ where: { tokenHash } });
    if (
      !session ||
      session.expiresAt <= new Date() ||
      !equal(session.credentialHash, this.credentialHash())
    )
      throw new UnauthorizedException('登录已过期，请重新登录');
    const csrfToken = this.csrf(tokenHash);
    if (!['GET', 'HEAD'].includes(request.method)) {
      const supplied = request.headers['x-csrf-token'];
      if (typeof supplied !== 'string' || !equal(supplied, csrfToken))
        throw new ForbiddenException('请求验证失败，请刷新页面');
    }
    return { username: this.username, csrfToken, expiresAt: session.expiresAt };
  }

  async logout(request: FastifyRequest, reply: FastifyReply) {
    const token = request.cookies[COOKIE];
    if (token)
      await this.prisma.$transaction(async (tx) => {
        await tx.adminSession.deleteMany({ where: { tokenHash: digest(token) } });
        await tx.adminAuditLog.create({
          data: {
            actor: this.username,
            action: 'admin.logout',
            targetType: 'session',
            summary: '管理员退出登录',
            ip: request.ip,
          },
        });
      });
    reply.clearCookie(COOKIE, this.options());
    return { ok: true };
  }
}
