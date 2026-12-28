import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { Auth } from '../auth/roles.decorator';
import {
  CreateLockerDto,
  LockCommandDto,
  CreateLockersBulkDto,
  ListLockersQueryDto,
  MemberLockCommandDto,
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
  @Auth(Role.MEMBER)
  @Get('available')
  available() {
    return this.lockers.listAvailable();
  }

  @Auth(Role.MEMBER)
  @Get('me')
  mine(@Req() req: any) {
    return this.lockers.findMine(req.user.userId);
  }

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

  @Auth(Role.MEMBER)
  @Post(':id/reserve')
  reserve(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
    return this.lockers.reserve(req.user.userId, id);
  }

  @Auth(Role.MEMBER)
  @Post(':id/open')
  open(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: any,
    @Body() dto: MemberLockCommandDto,
  ) {
    return this.lockers.open(req.user.userId, id, dto.simulateFailure);
  }

  @Auth(Role.MEMBER)
  @Post(':id/close')
  close(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: any,
    @Body() dto: MemberLockCommandDto,
  ) {
    return this.lockers.close(req.user.userId, id, dto.simulateFailure);
  }

  @Auth(Role.MEMBER)
  @Post(':id/release')
  release(@Param('id', ParseIntPipe) id: number, @Req() req: any) {
    return this.lockers.release(req.user.userId, id);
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
