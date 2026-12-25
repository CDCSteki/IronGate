import { Module } from '@nestjs/common';
import { CheckinController } from './checkin.controller';
import { QrTokenService } from './qr-token.service';

@Module({
  providers: [QrTokenService],
  controllers: [CheckinController],
  exports: [QrTokenService],
})
export class CheckinModule {}
