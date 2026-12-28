import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ClassBookingStatus, ClassSessionStatus, Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import {
  CreateClassSessionDto,
  CreateClassTypeDto,
  UpdateClassSessionDto,
  UpdateClassTypeDto,
} from './dto/class.dto';

export interface Actor {
  userId: number;
  role: Role;
}

const SESSION_INCLUDE = {
  classType: { select: { id: true, name: true, durationMin: true } },
  instructor: { select: { id: true, fullName: true } },
  _count: {
    select: { bookings: { where: { status: ClassBookingStatus.CONFIRMED } } },
  },
} satisfies Prisma.ClassSessionInclude;

const BOOKING_INCLUDE = {
  session: { include: SESSION_INCLUDE },
} satisfies Prisma.ClassBookingInclude;

const MAX_BOOKING_RETRIES = 3;

@Injectable()
export class ClassesService {
  constructor(
    private prisma: PrismaService,
    private subscriptions: SubscriptionsService,
  ) {}

  // ---------- Class types ----------

  listActiveTypes() {
    return this.prisma.classType.findMany({ where: { active: true }, orderBy: { name: 'asc' } });
  }

  listAllTypes() {
    return this.prisma.classType.findMany({ orderBy: { name: 'asc' } });
  }

  async createType(dto: CreateClassTypeDto) {
    try {
      return await this.prisma.classType.create({ data: dto });
    } catch (e) {
      this.rethrowType(e);
    }
  }

  async updateType(id: number, dto: UpdateClassTypeDto) {
    await this.findType(id);
    try {
      return await this.prisma.classType.update({ where: { id }, data: dto });
    } catch (e) {
      this.rethrowType(e);
    }
  }

  private async findType(id: number) {
    const type = await this.prisma.classType.findUnique({ where: { id } });
    if (!type) throw new NotFoundException('Class type not found');
    return type;
  }

  private rethrowType(e: unknown): never {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      throw new ConflictException('A class type with this name already exists');
    }
    throw e;
  }

  // ---------- Sessions ----------

  listInstructors() {
    return this.prisma.user.findMany({
      where: { role: Role.INSTRUCTOR },
      select: { id: true, fullName: true },
      orderBy: { fullName: 'asc' },
    });
  }

  listSessions(filter: {
    from?: string;
    to?: string;
    classTypeId?: number;
    instructorId?: number;
    includeCanceled?: boolean;
  }) {
    const from = this.parseDate(filter.from, 'from') ?? new Date();
    const to = this.parseDate(filter.to, 'to');
    return this.prisma.classSession.findMany({
      where: {
        startsAt: { gte: from, ...(to ? { lte: to } : {}) },
        ...(filter.classTypeId ? { classTypeId: filter.classTypeId } : {}),
        ...(filter.instructorId ? { instructorId: filter.instructorId } : {}),
        ...(filter.includeCanceled ? {} : { status: ClassSessionStatus.SCHEDULED }),
      },
      include: SESSION_INCLUDE,
      orderBy: { startsAt: 'asc' },
    });
  }

  listMine(userId: number) {
    return this.prisma.classSession.findMany({
      where: { instructorId: userId },
      include: SESSION_INCLUDE,
      orderBy: { startsAt: 'desc' },
      take: 100,
    });
  }

  async findSession(id: number) {
    const session = await this.prisma.classSession.findUnique({
      where: { id },
      include: SESSION_INCLUDE,
    });
    if (!session) throw new NotFoundException('Class session not found');
    return session;
  }

  async createSession(actor: Actor, dto: CreateClassSessionDto) {
    const type = await this.findType(dto.classTypeId);
    if (!type.active) throw new BadRequestException('This class type is inactive');

    const instructorId = await this.resolveInstructor(actor, dto.instructorId);
    const startsAt = new Date(dto.startsAt);
    const endsAt = dto.endsAt
      ? new Date(dto.endsAt)
      : new Date(startsAt.getTime() + type.durationMin * 60_000);

    if (startsAt.getTime() <= Date.now()) {
      throw new BadRequestException('A session must start in the future');
    }
    this.validateRange(startsAt, endsAt);
    await this.assertNoOverlap(instructorId, startsAt, endsAt);

    return this.prisma.classSession.create({
      data: { classTypeId: type.id, instructorId, startsAt, endsAt, capacity: dto.capacity },
      include: SESSION_INCLUDE,
    });
  }

  async updateSession(actor: Actor, id: number, dto: UpdateClassSessionDto) {
    const existing = await this.findSession(id);
    this.assertCanManage(actor, existing.instructorId);
    if (existing.status === ClassSessionStatus.CANCELED) {
      throw new BadRequestException('A canceled session cannot be edited');
    }
    if (existing.startsAt.getTime() <= Date.now()) {
      throw new BadRequestException('A session that already started cannot be edited');
    }

    if (dto.classTypeId !== undefined) {
      const type = await this.findType(dto.classTypeId);
      if (!type.active && type.id !== existing.classTypeId) {
        throw new BadRequestException('This class type is inactive');
      }
    }
    // Only managers and admins can reassign a session to another instructor
    if (dto.instructorId !== undefined && dto.instructorId !== existing.instructorId) {
      if (actor.role !== Role.ADMIN && actor.role !== Role.MANAGER) {
        throw new ForbiddenException('Only managers and admins can change the instructor');
      }
    }
    const instructorId =
      dto.instructorId !== undefined
        ? await this.resolveInstructor(actor, dto.instructorId)
        : existing.instructorId;

    const startsAt = dto.startsAt ? new Date(dto.startsAt) : existing.startsAt;
    // Moving the start without sending an end keeps the original duration
    const endsAt = dto.endsAt
      ? new Date(dto.endsAt)
      : dto.startsAt
        ? new Date(startsAt.getTime() + (existing.endsAt.getTime() - existing.startsAt.getTime()))
        : existing.endsAt;

    if (dto.startsAt && startsAt.getTime() <= Date.now()) {
      throw new BadRequestException('A session must start in the future');
    }
    this.validateRange(startsAt, endsAt);
    await this.assertNoOverlap(instructorId, startsAt, endsAt, id);

    if (dto.capacity !== undefined) {
      const booked = await this.prisma.classBooking.count({
        where: { sessionId: id, status: ClassBookingStatus.CONFIRMED },
      });
      if (dto.capacity < booked) {
        throw new BadRequestException(
          `Capacity cannot be lower than the ${booked} existing booking(s)`,
        );
      }
    }

    return this.prisma.classSession.update({
      where: { id },
      data: {
        classTypeId: dto.classTypeId,
        instructorId,
        startsAt,
        endsAt,
        capacity: dto.capacity,
      },
      include: SESSION_INCLUDE,
    });
  }

  async cancelSession(actor: Actor, id: number) {
    const existing = await this.findSession(id);
    this.assertCanManage(actor, existing.instructorId);
    if (existing.status === ClassSessionStatus.CANCELED) {
      throw new BadRequestException('This session is already canceled');
    }
    return this.prisma.classSession.update({
      where: { id },
      data: { status: ClassSessionStatus.CANCELED },
      include: SESSION_INCLUDE,
    });
  }

  async deleteSession(actor: Actor, id: number) {
    const existing = await this.findSession(id);
    this.assertCanManage(actor, existing.instructorId);
    const bookingCount = await this.prisma.classBooking.count({ where: { sessionId: id } });
    if (bookingCount > 0) {
      throw new ConflictException(
        'Cannot delete a session that has bookings. Cancel it instead',
      );
    }
    await this.prisma.classSession.delete({ where: { id } });
    return { deleted: true };
  }

  // ---------- Bookings (SCRUM-25) ----------

  /**
   * Books a spot for a member in a scheduled future session.
   * Rules: active subscription with classes included, session capacity limit,
   * no duplicate booking, and no overlapping confirmed bookings for the same member.
   * Concurrency: Serializable transaction with retry on P2034 + partial unique index.
   */
  async bookSession(userId: number, sessionId: number) {
    const activeSub = await this.subscriptions.getActiveSubscription(userId);
    if (!activeSub) {
      throw new ForbiddenException('An active subscription is required to book a class');
    }
    if (!activeSub.plan.includesClasses) {
      throw new ForbiddenException(
        'Your current subscription plan does not include group classes',
      );
    }

    for (let attempt = 0; attempt < MAX_BOOKING_RETRIES; attempt++) {
      try {
        return await this.prisma.$transaction(
          async (tx) => {
            const session = await tx.classSession.findUnique({ where: { id: sessionId } });
            if (!session) throw new NotFoundException('Class session not found');
            if (session.status !== ClassSessionStatus.SCHEDULED) {
              throw new BadRequestException('This class session has been canceled');
            }
            if (session.startsAt.getTime() <= Date.now()) {
              throw new BadRequestException('This class session has already started');
            }

            const alreadyBooked = await tx.classBooking.findFirst({
              where: { sessionId, userId, status: ClassBookingStatus.CONFIRMED },
            });
            if (alreadyBooked) {
              throw new ConflictException('You are already booked for this session');
            }

            const overlap = await tx.classBooking.findFirst({
              where: {
                userId,
                status: ClassBookingStatus.CONFIRMED,
                session: {
                  status: ClassSessionStatus.SCHEDULED,
                  startsAt: { lt: session.endsAt },
                  endsAt: { gt: session.startsAt },
                },
              },
              include: { session: { include: { classType: { select: { name: true } } } } },
            });
            if (overlap) {
              throw new ConflictException(
                `This session overlaps with your booking for ${overlap.session.classType.name}`,
              );
            }

            const confirmedCount = await tx.classBooking.count({
              where: { sessionId, status: ClassBookingStatus.CONFIRMED },
            });
            if (confirmedCount >= session.capacity) {
              throw new ConflictException('This class session is full');
            }

            return tx.classBooking.create({
              data: { sessionId, userId, status: ClassBookingStatus.CONFIRMED },
              include: BOOKING_INCLUDE,
            });
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError) {
          if (e.code === 'P2034' && attempt < MAX_BOOKING_RETRIES - 1) {
            continue;
          }
          if (e.code === 'P2034') {
            throw new ConflictException(
              'Could not complete booking due to concurrent requests. Please try again',
            );
          }
          if (e.code === 'P2002') {
            throw new ConflictException('You are already booked for this session');
          }
        }
        throw e;
      }
    }

    throw new ConflictException('Please try again');
  }

  listMyBookings(userId: number, upcomingOnly?: boolean) {
    return this.prisma.classBooking.findMany({
      where: {
        userId,
        ...(upcomingOnly
          ? {
              status: ClassBookingStatus.CONFIRMED,
              session: {
                status: ClassSessionStatus.SCHEDULED,
                endsAt: { gt: new Date() },
              },
            }
          : {}),
      },
      include: BOOKING_INCLUDE,
      orderBy: upcomingOnly ? { session: { startsAt: 'asc' } } : { createdAt: 'desc' },
    });
  }

  async listSessionBookings(actor: Actor, sessionId: number) {
    const session = await this.findSession(sessionId);
    this.assertCanManage(actor, session.instructorId);
    return this.prisma.classBooking.findMany({
      where: { sessionId, status: ClassBookingStatus.CONFIRMED },
      include: {
        user: { select: { id: true, fullName: true, email: true } },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  // ---------- helpers ----------

  private assertCanManage(actor: Actor, ownerId: number) {
    if (actor.role === Role.ADMIN || actor.role === Role.MANAGER) return;
    if (actor.role === Role.INSTRUCTOR && actor.userId === ownerId) return;
    throw new ForbiddenException('You can only manage your own sessions');
  }

  private async resolveInstructor(actor: Actor, requestedId?: number) {
    if (actor.role === Role.INSTRUCTOR) return actor.userId;
    if (requestedId === undefined) {
      throw new BadRequestException('Choose an instructor for this session');
    }
    const user = await this.prisma.user.findUnique({ where: { id: requestedId } });
    if (!user || user.role !== Role.INSTRUCTOR) {
      throw new BadRequestException('The selected user is not an instructor');
    }
    return user.id;
  }

  private validateRange(startsAt: Date, endsAt: Date) {
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
      throw new BadRequestException('Invalid date');
    }
    if (endsAt <= startsAt) throw new BadRequestException('The end must be after the start');
    if (endsAt.getTime() - startsAt.getTime() > 8 * 3_600_000) {
      throw new BadRequestException('A session cannot be longer than 8 hours');
    }
  }

  private async assertNoOverlap(
    instructorId: number,
    startsAt: Date,
    endsAt: Date,
    excludeId?: number,
  ) {
    const clash = await this.prisma.classSession.findFirst({
      where: {
        instructorId,
        status: ClassSessionStatus.SCHEDULED,
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
    });
    if (clash) throw new ConflictException('The instructor already has a session at this time');
  }

  private parseDate(value: string | undefined, name: string) {
    if (!value) return undefined;
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) throw new BadRequestException(`Invalid "${name}" date`);
    return d;
  }
}
