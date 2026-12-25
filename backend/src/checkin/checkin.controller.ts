import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Auth } from '../auth/roles.decorator';
import { CheckinService } from './checkin.service';
import { ManualOverrideDto, ScanDto } from './dto/checkin.dto';
import { QrTokenService } from './qr-token.service';

@Controller('checkin')
export class CheckinController {
  constructor(
    private qr: QrTokenService,
    private checkin: CheckinService,
  ) {}

  @Auth(Role.MEMBER)
  @Get('qr-token')
  getQrToken(@Req() req: any) {
    return this.qr.issue(req.user.userId);
  }

  // Entrance terminal: list members currently inside the gym
  @Auth(Role.HELPDESK, Role.ADMIN)
  @Get('open')
  listOpenVisits() {
    return this.checkin.listOpenVisits();
  }

  // Entrance terminal: recent check-in / check-out log
  @Auth(Role.HELPDESK, Role.ADMIN)
  @Get('visits')
  listRecentVisits() {
    return this.checkin.listRecentVisits();
  }

  // Entrance terminal: staff scans the member's QR
  @Auth(Role.HELPDESK, Role.ADMIN)
  @Post('scan')
  scan(@Req() req: any, @Body() dto: ScanDto) {
    return this.checkin.scan(dto.token, req.user.userId);
  }

  // Entrance terminal: manual check-in/out override with a reason
  @Auth(Role.HELPDESK, Role.ADMIN)
  @Post('override')
  manualOverride(@Req() req: any, @Body() dto: ManualOverrideDto) {
    return this.checkin.manualOverride(dto.email, dto.reason, req.user.userId, dto.action);
  }

  // Entrance terminal: manual trigger for closing-time automatic check-out
  @Auth(Role.HELPDESK, Role.ADMIN)
  @Post('auto-checkout')
  async autoCheckOut() {
    const checkedOutCount = await this.checkin.autoCheckOutAll();
    return { checkedOutCount };
  }
}
