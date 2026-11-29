import { Body, Controller, Get, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AdminAuthService } from './admin-auth.service';
import { AdminGuard, type AdminRequest } from './admin.guard';
import { AdminLoginDto } from './dto/admin.dto';

@ApiExcludeController()
@Controller('admin/auth')
export class AdminAuthController {
  constructor(private readonly auth: AdminAuthService) {}
  @Post('login')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  login(
    @Body() dto: AdminLoginDto,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return this.auth.login(dto.username, dto.password, req, reply);
  }
  @Get('session')
  @UseGuards(AdminGuard)
  session(@Req() req: AdminRequest) {
    return req.admin;
  }
  @Post('logout')
  @UseGuards(AdminGuard)
  logout(@Req() req: AdminRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    return this.auth.logout(req, reply);
  }
}
