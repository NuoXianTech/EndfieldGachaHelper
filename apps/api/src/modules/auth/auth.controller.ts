import { Body, Controller, Delete, Get, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { FastifyRequest } from 'fastify';

import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import {
  CheckEmailDto,
  LoginDto,
  RefreshDto,
  RegisterDto,
  ResetPasswordDto,
  SendCodeDto,
} from './dto/auth.dto';
import type { AuthenticatedRequest } from './auth.types';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
@ApiTags('auth')
@Controller()
@UseGuards(ThrottlerGuard)
export class AuthController {
  constructor(private readonly auth: AuthService) {}
  @Post('auth/send-code')
  @ApiOperation({ summary: '发送验证码' })
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  sendCode(@Body() dto: SendCodeDto) {
    return this.auth.sendVerificationCode(dto.email, dto.type);
  }
  @Post('auth/check-email')
  @ApiOperation({ summary: '检查邮箱是否已注册' })
  checkEmail(@Body() dto: CheckEmailDto) {
    return this.auth.checkEmail(dto.email);
  }
  @Post('auth/register')
  @ApiOperation({ summary: '注册（需验证码）' })
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto.email, dto.password, dto.code);
  }
  @Post('auth/login')
  @ApiOperation({ summary: '登录' })
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto.email, dto.password);
  }
  @Post('auth/reset-password')
  @ApiOperation({ summary: '重置密码（需验证码）' })
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.auth.resetPassword(dto.email, dto.code, dto.newPassword);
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
