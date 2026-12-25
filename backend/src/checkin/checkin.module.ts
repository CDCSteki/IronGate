import { Module } from '@nestjs/common';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { CheckinController } from './checkin.controller';
import { CheckinService } from './checkin.service';
import { QrTokenService } from './qr-token.service';

@Module({
  imports: [SubscriptionsModule],
  providers: [QrTokenService, CheckinService],
  controllers: [CheckinController],
  exports: [QrTokenService, CheckinService],
})
export class CheckinModule {}