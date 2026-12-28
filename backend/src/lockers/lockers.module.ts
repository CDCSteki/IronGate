import { Module } from '@nestjs/common';
import { LockersController } from './lockers.controller';
import { LOCK_CONTROLLER } from './lock-controller';
import { SimulatedLockController } from './simulated-lock.controller';
import { LockersService } from './lockers.service';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';

@Module({
  imports: [SubscriptionsModule],
  providers: [
    LockersService,
    { provide: LOCK_CONTROLLER, useClass: SimulatedLockController },
  ],
  controllers: [LockersController],
  exports: [LockersService, LOCK_CONTROLLER],
})
export class LockersModule {}
