import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';

export type AuthAction = 'register' | 'login' | 'reset';
type Policy = {
  registrationEnabled: boolean;
  turnstileEnabled: boolean;
  loginTurnstileEnabled: boolean;
  resetTurnstileEnabled: boolean;
};
const defaults: Policy = {
  registrationEnabled: true,
  turnstileEnabled: false,
  loginTurnstileEnabled: false,
  resetTurnstileEnabled: false,
};
const policyId = 'registration';
const challengeFlags = {
  register: 'turnstileEnabled',
  login: 'loginTurnstileEnabled',
  reset: 'resetTurnstileEnabled',
} as const;

@Injectable()
export class RegistrationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  private turnstileConfig() {
    const siteKey = this.config.get<string>('TURNSTILE_SITE_KEY', '').trim();
    const secretKey = this.config.get<string>('TURNSTILE_SECRET_KEY', '').trim();
    const hostnames = this.config
      .get<string>('TURNSTILE_HOSTNAMES', '')
      .split(',')
      .map((host) => host.trim().toLowerCase())
      .filter(Boolean);
    return {
      siteKey,
      secretKey,
      hostnames,
      configured: !!(siteKey && secretKey && hostnames.length),
    };
  }

  async policy(): Promise<Policy> {
    return {
      ...defaults,
      ...(await this.prisma.registrationPolicy.findUnique({
        where: { id: policyId },
        select: {
          registrationEnabled: true,
          turnstileEnabled: true,
          loginTurnstileEnabled: true,
          resetTurnstileEnabled: true,
        },
      })),
    };
  }

  async adminSettings() {
    return { ...(await this.policy()), turnstileConfigured: this.turnstileConfig().configured };
  }

  async update(policy: Policy, actor: { username: string; ip: string }) {
    if (
      (policy.turnstileEnabled || policy.loginTurnstileEnabled || policy.resetTurnstileEnabled) &&
      !this.turnstileConfig().configured
    )
      throw new BadRequestException(
        '请先在服务端配置 TURNSTILE_SITE_KEY、TURNSTILE_SECRET_KEY 和 TURNSTILE_HOSTNAMES，并重启服务',
      );
    // Persist the switches and audit together; reads deliberately have no process-local cache.
    await this.prisma.$transaction(async (tx) => {
      await tx.registrationPolicy.upsert({
        where: { id: policyId },
        create: { id: policyId, ...policy },
        update: policy,
      });
      await tx.adminAuditLog.create({
        data: {
          actor: actor.username,
          ip: actor.ip,
          action: 'registration.update',
          targetType: 'settings',
          targetId: policyId,
          summary: `注册${policy.registrationEnabled ? '开放' : '关闭'}；CF 注册验证${policy.turnstileEnabled ? '开启' : '关闭'}；CF 登录验证${policy.loginTurnstileEnabled ? '开启' : '关闭'}；CF 找回密码验证${policy.resetTurnstileEnabled ? '开启' : '关闭'}`,
        },
      });
    });
    return { ...policy, turnstileConfigured: this.turnstileConfig().configured };
  }

  async challengeSiteKey(action: AuthAction = 'register') {
    const policy = await this.policy();
    if (action === 'register' && !policy.registrationEnabled)
      throw new ForbiddenException('服务端已关闭注册');
    if (!policy[challengeFlags[action]])
      throw new BadRequestException('服务端未开启此操作的人机验证');
    const config = this.turnstileConfig();
    if (!config.configured)
      throw new ServiceUnavailableException('人机验证配置不可用，请联系管理员');
    return config.siteKey;
  }

  async authorize(action: AuthAction, token?: string, remoteip?: string) {
    const policy = await this.policy();
    if (action === 'register' && !policy.registrationEnabled)
      throw new ForbiddenException('服务端已关闭注册');
    if (!policy[challengeFlags[action]]) return;
    const config = this.turnstileConfig();
    if (!config.configured)
      throw new ServiceUnavailableException('人机验证配置不可用，请联系管理员');
    if (!token?.trim() || token.length > 2048) throw new BadRequestException('请先完成人机验证');
    let result: unknown;
    try {
      const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        body: new URLSearchParams({
          secret: config.secretKey,
          response: token,
          ...(remoteip ? { remoteip } : {}),
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) throw new Error('Siteverify unavailable');
      result = await response.json();
    } catch {
      throw new ServiceUnavailableException('人机验证服务暂时不可用，请稍后重新验证');
    }
    if (!result || typeof result !== 'object' || !('success' in result))
      throw new ServiceUnavailableException('人机验证服务响应异常，请稍后重试');
    if (
      result.success !== true ||
      !('action' in result) ||
      result.action !== action ||
      !('hostname' in result) ||
      typeof result.hostname !== 'string' ||
      !config.hostnames.includes(result.hostname.toLowerCase())
    )
      throw new BadRequestException('人机验证失败或已过期，请重新验证');
    // A switch changed while Siteverify was pending must still stop this request.
    if (action === 'register' && !(await this.policy()).registrationEnabled)
      throw new ForbiddenException('服务端已关闭注册');
  }
}
