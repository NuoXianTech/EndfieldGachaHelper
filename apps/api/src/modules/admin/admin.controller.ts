import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { AdminGuard, type AdminRequest } from './admin.guard';
import { AdminService } from './admin.service';
import {
  AdminConfirmDto,
  AdminListDto,
  AdminRankingDto,
  AdminStateDto,
  AdminRegistrationDto,
} from './dto/admin.dto';
import { RegistrationService } from '../registration/registration.service';
import { LeaderboardService } from '../leaderboard/leaderboard.service';
import { LeaderboardType } from '../leaderboard/dto/leaderboard.dto';

@ApiExcludeController()
@Controller('admin')
@UseGuards(AdminGuard)
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly leaderboard: LeaderboardService,
    private readonly registration: RegistrationService,
  ) {}
  private actor(req: AdminRequest) {
    return { username: req.admin.username, ip: req.ip };
  }
  @Get('overview') overview() {
    return this.admin.overview();
  }
  @Get('settings/registration') registrationSettings() {
    return this.registration.adminSettings();
  }
  @Put('settings/registration') updateRegistration(
    @Body() dto: AdminRegistrationDto,
    @Req() req: AdminRequest,
  ) {
    return this.registration.update(dto, this.actor(req));
  }
  @Get('users') users(@Query() query: AdminListDto) {
    return this.admin.users(query);
  }
  @Get('users/:id') user(@Param('id') id: string) {
    return this.admin.userDetails(id);
  }
  @Put('users/:id/state') state(
    @Param('id') id: string,
    @Body() dto: AdminStateDto,
    @Req() req: AdminRequest,
  ) {
    return this.admin.setDisabled(id, dto.disabled, this.actor(req));
  }
  @Post('users/:id/revoke') revoke(@Param('id') id: string, @Req() req: AdminRequest) {
    return this.admin.revoke(id, this.actor(req));
  }
  @Put('users/:id/ranking') ranking(
    @Param('id') id: string,
    @Body() dto: AdminRankingDto,
    @Req() req: AdminRequest,
  ) {
    return this.admin.setRanking(id, dto.blocked, this.actor(req));
  }
  @Delete('users/:id') deleteUser(
    @Param('id') id: string,
    @Body() dto: AdminConfirmDto,
    @Req() req: AdminRequest,
  ) {
    return this.admin.deleteUser(id, dto.confirmation, this.actor(req));
  }
  @Get('accounts') accounts(@Query() query: AdminListDto) {
    return this.admin.accounts(query);
  }
  @Delete('accounts/:id') deleteAccount(
    @Param('id') id: string,
    @Body() dto: AdminConfirmDto,
    @Req() req: AdminRequest,
  ) {
    return this.admin.deleteAccount(id, dto.confirmation, this.actor(req));
  }
  @Get('records') records(@Query() query: AdminListDto) {
    return this.admin.records(query);
  }
  @Delete('records/:id') deleteRecord(
    @Param('id') id: string,
    @Body() dto: AdminConfirmDto,
    @Req() req: AdminRequest,
  ) {
    return this.admin.deleteRecord(id, dto.confirmation, this.actor(req));
  }
  @Get('logs') logs(@Query() query: AdminListDto) {
    return this.admin.logs(query);
  }
  @Get('leaderboards') async leaderboards() {
    const [totalPulls, sixStarCount, offBannerCount] = await Promise.all(
      Object.values(LeaderboardType).map((type) => this.leaderboard.getLeaderboard(type, 100)),
    );
    return { totalPulls, sixStarCount, offBannerCount };
  }
  @Post('leaderboards/refresh') refresh(@Req() req: AdminRequest) {
    return this.admin.refreshRanking(this.actor(req));
  }
}
