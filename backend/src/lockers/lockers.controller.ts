import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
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
  ForceOpenDto,
  ListLockerAuditQueryDto,
  StaffLockerActionDto,
  UpdateLockerDto,
  UpdateLockerLayoutDto,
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

  // Grid for any authenticated user (SCRUM-23): code + status only, no personal data.
  @Auth()
  @Get('grid')
  grid() {
    return this.lockers.listGrid();
  }

  @Auth()
  @Get('state-machine')
  stateMachine() {
    return LOCKER_TRANSITIONS;
  }

  @Auth(Role.HELPDESK, Role.MANAGER, Role.ADMIN)
  @Get('audit-log')
  auditLog(@Query() query: ListLockerAuditQueryDto) {
    return this.lockers.listAuditLog({
      lockerId:
        query.lockerId !== undefined ? Number(query.lockerId) : undefined,
      action: query.action,
      limit: query.limit !== undefined ? Number(query.limit) : undefined,
    });
  }

  @Auth(Role.ADMIN)
  @Post('bulk')
  createBulk(@Body() dto: CreateLockersBulkDto) {
    return this.lockers.createBulk(dto.count, dto.prefix);
  }

  @Auth(Role.ADMIN)
  @Patch('layout')
  updateLayout(@Body() dto: UpdateLockerLayoutDto) {
    return this.lockers.updateLayout(dto.items);
  }

  @Auth(Role.HELPDESK, Role.MANAGER, Role.ADMIN)
  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.lockers.findOne(id);
  }

  @Auth(Role.ADMIN)
  @Post()
  create(@Body() dto: CreateLockerDto) {
    return this.lockers.create(dto.code, dto.row, dto.col);
  }

  @Auth(Role.ADMIN)
  @Patch(':id')
  rename(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateLockerDto,
  ) {
    return this.lockers.rename(id, dto.code);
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

  // Staff actions (SCRUM-22); every one is recorded in the audit log.
  // Manual trigger of the closing-time release (static route, before ':id').
  @Auth(Role.HELPDESK, Role.ADMIN)
  @Post('auto-release')
  async autoRelease() {
    return { released: await this.lockers.autoReleaseAll() };
  }

  @Auth(Role.HELPDESK, Role.ADMIN)
  @Post(':id/force-open')
  forceOpen(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: any,
    @Body() dto: ForceOpenDto,
  ) {
    return this.lockers.forceOpen(
      req.user.userId,
      id,
      dto.reason,
      dto.simulateFailure,
    );
  }

  @Auth(Role.HELPDESK, Role.ADMIN)
  @Post(':id/force-release')
  forceRelease(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: any,
    @Body() dto: StaffLockerActionDto,
  ) {
    return this.lockers.forceRelease(req.user.userId, id, dto.reason);
  }

  @Auth(Role.HELPDESK, Role.ADMIN)
  @Post(':id/mark-faulty')
  markFaulty(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: any,
    @Body() dto: StaffLockerActionDto,
  ) {
    return this.lockers.markFaulty(req.user.userId, id, dto.reason);
  }

  @Auth(Role.HELPDESK, Role.ADMIN)
  @Post(':id/mark-repaired')
  markRepaired(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: any,
    @Body() dto: StaffLockerActionDto,
  ) {
    return this.lockers.markRepaired(req.user.userId, id, dto.reason);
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
