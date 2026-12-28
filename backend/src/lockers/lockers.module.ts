import { Module } from '@nestjs/common';
import { LockersController } from './lockers.controller';
import { LockersService } from './lockers.service';

@Module({
  providers: [LockersService],
  controllers: [LockersController],
  exports: [LockersService],
})
export class LockersModule {}
