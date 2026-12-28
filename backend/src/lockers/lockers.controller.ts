import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { Auth } from '../auth/roles.decorator';
import {
  CreateLockerDto,
  LockCommandDto,
  CreateLockersBulkDto,
  ListLockersQueryDto,
} from './dto/locker.dto';
import { LOCKER_TRANSITIONS } from './locker-state-machine';
import { LockersService } from './lockers.service';

@Controller('lockers')
export class LockersController {
  constructor(private lockers: LockersService) {}

  @Auth(Role.HELPDESK, Role.MANAGER, Role.ADMIN)
  @Get()
  list(@Query() query: ListLockersQueryDto) {
    return this.lockers.list(query.status);
  }

  // Static routes before ':id'
  @Auth()
  @Get('state-machine')
  stateMachine() {
    return LOCKER_TRANSITIONS;
  }

  @Auth(Role.ADMIN)
  @Post('bulk')
  createBulk(@Body() dto: CreateLockersBulkDto) {
    return this.lockers.createBulk(dto.count, dto.prefix);
  }

  @Auth(Role.HELPDESK, Role.MANAGER, Role.ADMIN)
  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.lockers.findOne(id);
  }

  @Auth(Role.ADMIN)
  @Post()
  create(@Body() dto: CreateLockerDto) {
    return this.lockers.create(dto.code);
  }

  // Diagnostic endpoint to exercise the (simulated) lock hardware.
  @Auth(Role.ADMIN)
  @Post(':id/lock-command')
  lockCommand(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: LockCommandDto,
  ) {
    return this.lockers.sendLockCommand(id, dto.action, dto.simulateFailure);
  }
}
