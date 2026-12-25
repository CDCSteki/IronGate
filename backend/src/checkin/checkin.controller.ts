import { Controller, Get, Req } from '@nestjs/common';
import { Role } from '@prisma/client';
import { Auth } from '../auth/roles.decorator';
import { QrTokenService } from './qr-token.service';

@Controller('checkin')
export class CheckinController {
  constructor(private qr: QrTokenService) {}

  @Auth(Role.MEMBER)
  @Get('qr-token')
  getQrToken(@Req() req: any) {
    return this.qr.issue(req.user.userId);
  }
}
