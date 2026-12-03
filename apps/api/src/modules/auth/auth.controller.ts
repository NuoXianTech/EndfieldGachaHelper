import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { randomBytes } from 'node:crypto';
import { RegistrationService } from '../registration/registration.service';
import { turnstilePage } from '../registration/turnstile-page';

import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import {
  CheckEmailDto,
  LoginDto,
  RefreshDto,
  RegisterDto,
  ResetPasswordDto,
  SendCodeDto,
  TurnstilePageDto,
} from './dto/auth.dto';
import type { AuthenticatedRequest } from './auth.types';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
@ApiTags('auth')
@Controller()
@UseGuards(ThrottlerGuard)
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly registration: RegistrationService,
  ) {}
  @Get('auth/config')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: '获取公开认证策略' })
  config() {
    return this.registration.policy();
  }
  @Get('auth/turnstile')
  @ApiOperation({ summary: '注册、登录或找回密码的人机验证页面' })
  async turnstile(@Query() query: TurnstilePageDto, @Res() reply: FastifyReply) {
    const siteKey = await this.registration.challengeSiteKey(query.action);
    const nonce = randomBytes(18).toString('base64');
    return reply
      .type('text/html; charset=utf-8')
      .header('Cache-Control', 'no-store')
      .header('X-Content-Type-Options', 'nosniff')
      .header('Referrer-Policy', 'no-referrer')
      .header(
        'Content-Security-Policy',
        `default-src 'none'; script-src 'nonce-${nonce}' https://challenges.cloudflare.com; style-src 'nonce-${nonce}'; frame-src https://challenges.cloudflare.com; connect-src https://challenges.cloudflare.com; base-uri 'none'; form-action 'none'`,
      )
      .send(turnstilePage(siteKey, nonce, query.action));
  }
  @Post('auth/send-code')
  @ApiOperation({ summary: '发送验证码' })
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  sendCode(@Body() dto: SendCodeDto, @Req() req: FastifyRequest) {
    return this.auth.sendVerificationCode(dto.email, dto.type, dto.turnstileToken, req.ip);
  }
  @Post('auth/check-email')
  @ApiOperation({ summary: '检查邮箱是否已注册' })
  checkEmail(@Body() dto: CheckEmailDto) {
    return this.auth.checkEmail(dto.email);
  }
  @Post('auth/register')
  @ApiOperation({ summary: '注册（需验证码）' })
  register(@Body() dto: RegisterDto, @Req() req: FastifyRequest) {
    return this.auth.register(dto.email, dto.password, dto.code, dto.turnstileToken, req.ip);
  }
  @Post('auth/login')
  @ApiOperation({ summary: '登录' })
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  login(@Body() dto: LoginDto, @Req() req: FastifyRequest) {
    return this.auth.login(dto.email, dto.password, dto.turnstileToken, req.ip);
  }
  @Post('auth/reset-password')
  @ApiOperation({ summary: '重置密码（需验证码）' })
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  resetPassword(@Body() dto: ResetPasswordDto, @Req() req: FastifyRequest) {
    return this.auth.resetPassword(
      dto.email,
      dto.code,
      dto.newPassword,
      dto.turnstileToken,
      req.ip,
    );
  }
  @Post('auth/refresh')
  @ApiOperation({ summary: '刷新 Token' })
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto.refreshToken);
  }
  @Post('auth/logout')
  @ApiOperation({ summary: '登出' })
  logout(@Body() dto: RefreshDto) {
    return this.auth.logout(dto.refreshToken);
  }
  @UseGuards(AuthGuard)
  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: '获取当前用户信息' })
  me(@Req() req: FastifyRequest) {
    // JwtStrategy 里把 user 放到 req.user
    return { user: req.user };
  }
  @UseGuards(AuthGuard)
  @Delete('auth/account')
  @ApiBearerAuth()
  @ApiOperation({ summary: '注销账号（永久删除）' })
  deleteAccount(@Req() req: AuthenticatedRequest) {
    return this.auth.deleteAccount(req.user.id);
  }
}
