import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseBoolPipe,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { Auth } from '../auth/roles.decorator';
import {
  CancelClassSessionDto,
  CreateClassSessionDto,
  CreateClassTypeDto,
  MarkAttendanceDto,
  UpdateClassSessionDto,
  UpdateClassTypeDto,
} from './dto/class.dto';
import { ClassesService } from './classes.service';

@Controller('classes')
export class ClassesController {
  constructor(private classes: ClassesService) {}

  // ---------- Class types (static routes first) ----------

  @Auth()
  @Get('types')
  listTypes() {
    return this.classes.listActiveTypes();
  }

  @Auth(Role.INSTRUCTOR, Role.ADMIN, Role.MANAGER)
  @Get('types/all')
  listAllTypes() {
    return this.classes.listAllTypes();
  }

  @Auth(Role.MANAGER, Role.ADMIN)
  @Post('types')
  createType(@Body() dto: CreateClassTypeDto) {
    return this.classes.createType(dto);
  }

  @Auth(Role.MANAGER, Role.ADMIN)
  @Patch('types/:id')
  updateType(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateClassTypeDto) {
    return this.classes.updateType(id, dto);
  }

  // ---------- Sessions ----------

  @Auth()
  @Get('sessions')
  listSessions(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('classTypeId', new ParseIntPipe({ optional: true })) classTypeId?: number,
    @Query('instructorId', new ParseIntPipe({ optional: true })) instructorId?: number,
    @Query('includeCanceled', new ParseBoolPipe({ optional: true })) includeCanceled?: boolean,
  ) {
    return this.classes.listSessions({ from, to, classTypeId, instructorId, includeCanceled });
  }

  @Auth(Role.INSTRUCTOR, Role.MANAGER, Role.ADMIN)
  @Get('sessions/mine')
  mine(@Req() req: any) {
    return this.classes.listMine(req.user.userId);
  }

  @Auth(Role.MANAGER, Role.ADMIN)
  @Get('instructors')
  instructors() {
    return this.classes.listInstructors();
  }

  @Auth()
  @Get('sessions/:id')
  findSession(@Param('id', ParseIntPipe) id: number) {
    return this.classes.findSession(id);
  }

  @Auth(Role.INSTRUCTOR, Role.MANAGER, Role.ADMIN)
  @Post('sessions')
  createSession(@Req() req: any, @Body() dto: CreateClassSessionDto) {
    return this.classes.createSession(req.user, dto);
  }

  @Auth(Role.INSTRUCTOR, Role.MANAGER, Role.ADMIN)
  @Patch('sessions/:id')
  updateSession(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateClassSessionDto,
  ) {
    return this.classes.updateSession(req.user, id, dto);
  }

  @Auth(Role.INSTRUCTOR, Role.MANAGER, Role.ADMIN)
  @Post('sessions/:id/cancel')
  cancelSession(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto?: CancelClassSessionDto,
  ) {
    return this.classes.cancelSession(req.user, id, dto);
  }

  @Auth(Role.MANAGER, Role.ADMIN)
  @Delete('sessions/:id')
  deleteSession(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.classes.deleteSession(req.user, id);
  }

  // ---------- Bookings & waiting list (SCRUM-25 / SCRUM-26) ----------

  @Auth(Role.MEMBER)
  @Get('bookings/mine')
  myBookings(
    @Req() req: any,
    @Query('upcoming', new ParseBoolPipe({ optional: true })) upcoming?: boolean,
  ) {
    return this.classes.listMyBookings(req.user.userId, upcoming);
  }

  @Auth(Role.MEMBER)
  @Post('bookings/:id/cancel')
  cancelBooking(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.classes.cancelBooking(req.user.userId, id);
  }

  @Auth(Role.MEMBER)
  @Post('sessions/:id/book')
  bookSession(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.classes.bookSession(req.user.userId, id);
  }

  @Auth(Role.MEMBER)
  @Post('sessions/:id/waitlist')
  joinWaitlist(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.classes.joinWaitlist(req.user.userId, id);
  }

  @Auth(Role.INSTRUCTOR, Role.MANAGER, Role.ADMIN)
  @Get('sessions/:id/bookings')
  sessionBookings(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.classes.listSessionBookings(req.user, id);
  }

  @Auth(Role.INSTRUCTOR, Role.MANAGER, Role.ADMIN)
  @Get('sessions/:id/waitlist')
  sessionWaitlist(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.classes.listSessionWaitlist(req.user, id);
  }

  @Auth(Role.INSTRUCTOR, Role.MANAGER, Role.ADMIN)
  @Patch('sessions/:sessionId/bookings/:bookingId/attendance')
  markAttendance(
    @Req() req: any,
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @Param('bookingId', ParseIntPipe) bookingId: number,
    @Body() dto: MarkAttendanceDto,
  ) {
    return this.classes.markAttendance(req.user, sessionId, bookingId, dto.attended);
  }
}
