import { Body, Controller, Get, Post, Req } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Auth } from '../auth/roles.decorator';
import { CheckinService } from './checkin.service';
import { ScanDto } from './dto/checkin.dto';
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

  // Entrance terminal: staff scans the member's QR
  @Auth(Role.HELPDESK, Role.ADMIN)
  @Post('scan')
  scan(@Req() req: any, @Body() dto: ScanDto) {
    return this.checkin.scan(dto.token, req.user.userId);
  }
}