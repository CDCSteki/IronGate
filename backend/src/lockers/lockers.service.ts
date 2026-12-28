import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { LockerStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import {
  LOCK_CONTROLLER,
  type LockController,
  LockControllerError,
} from './lock-controller';
import { canTransition, LOCKER_TRANSITIONS } from './locker-state-machine';

const WITH_ACTIVE_RESERVATION = {
  reservations: {
    where: { releasedAt: null },
    include: { user: { select: { id: true, email: true, fullName: true } } },
  },
} satisfies Prisma.LockerInclude;

@Injectable()
export class LockersService {
  constructor(
    private prisma: PrismaService,
    @Inject(LOCK_CONTROLLER) private lockController: LockController,
    private subscriptions: SubscriptionsService,
  ) {}

  list(status?: LockerStatus) {
    return this.prisma.locker.findMany({
      where: status ? { status } : undefined,
      include: WITH_ACTIVE_RESERVATION,
      orderBy: { code: 'asc' },
    });
  }

  async findOne(id: number) {
    const locker = await this.prisma.locker.findUnique({
      where: { id },
      include: WITH_ACTIVE_RESERVATION,
    });
    if (!locker) throw new NotFoundException('Locker not found');
    return locker;
  }

  async create(code: string) {
    try {
      return await this.prisma.locker.create({
        data: { code: code.toUpperCase() },
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException('A locker with this code already exists');
      }
      throw e;
    }
  }

  /** Creates `count` lockers with codes prefix + next free number (e.g. L-001). */
  async createBulk(count: number, prefix = 'L-') {
    const existing = await this.prisma.locker.findMany({
      where: { code: { startsWith: prefix } },
      select: { code: true },
    });
    const used = new Set(existing.map((l) => l.code));
    const codes: string[] = [];
    for (let n = 1; codes.length < count; n++) {
      const code = `${prefix.toUpperCase()}${String(n).padStart(3, '0')}`;
      if (!used.has(code)) codes.push(code);
    }
    await this.prisma.locker.createMany({
      data: codes.map((code) => ({ code })),
      skipDuplicates: true,
    });
    return this.prisma.locker.findMany({
      where: { code: { in: codes } },
      orderBy: { code: 'asc' },
    });
  }

  /**
   * Atomically moves a locker from `from` to `to` (conditional updateMany,
   * so two concurrent callers cannot both win). Reused by SCRUM-21/22.
   * Accepts a transaction client so callers can combine it with reservation changes.
   */
  async transition(
    id: number,
    from: LockerStatus,
    to: LockerStatus,
    db: Prisma.TransactionClient | PrismaService = this.prisma,
  ) {
    if (!canTransition(from, to)) {
      throw new BadRequestException(
        `Illegal locker transition ${from} -> ${to}. Allowed from ${from}: ${LOCKER_TRANSITIONS[from].join(', ')}`,
      );
    }
    const { count } = await db.locker.updateMany({
      where: { id, status: from },
      data: { status: to },
    });
    if (count === 0) {
      const exists = await db.locker.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!exists) throw new NotFoundException('Locker not found');
      throw new ConflictException(`Locker is no longer ${from}`);
    }
  }

  /**
   * Sends a command to the lock hardware; hardware failures become 503.
   * Does not change locker status (SCRUM-21 combines this with transitions).
   */
  async sendLockCommand(
    id: number,
    action: 'open' | 'close' | 'status',
    simulateFailure?: boolean,
  ) {
    const locker = await this.prisma.locker.findUnique({ where: { id } });
    if (!locker) throw new NotFoundException('Locker not found');
    try {
      return await this.lockController[action](locker.code, {
        simulateFailure,
      });
    } catch (e) {
      if (e instanceof LockControllerError) {
        throw new ServiceUnavailableException(e.message);
      }
      throw e;
    }
  }

  // ---------- Member flows (SCRUM-21) ----------

  /** Free lockers a member can choose from. */
  listAvailable() {
    return this.prisma.locker.findMany({
      where: { status: LockerStatus.FREE },
      select: { id: true, code: true, status: true },
      orderBy: { code: 'asc' },
    });
  }

  /** The member's current locker (or null). */
  async findMine(userId: number) {
    const reservation = await this.prisma.lockerReservation.findFirst({
      where: { userId, releasedAt: null },
      include: { locker: true },
    });
    return reservation
      ? {
          reservationId: reservation.id,
          reservedAt: reservation.reservedAt,
          locker: reservation.locker,
        }
      : null;
  }

  /**
   * Reserves a FREE locker. Rules: active subscription, one locker per member.
   * Concurrency: partial unique indexes (one active reservation per locker and
   * per user) + conditional FREE -> RESERVED transition, all in one transaction.
   */
  async reserve(userId: number, lockerId: number) {
    if (!(await this.subscriptions.hasActiveSubscription(userId))) {
      throw new ForbiddenException(
        'An active subscription is required to reserve a locker',
      );
    }
    try {
      await this.prisma.$transaction(async (tx) => {
        const mine = await tx.lockerReservation.findFirst({
          where: { userId, releasedAt: null },
        });
        if (mine) {
          throw new ConflictException('You already have a locker');
        }
        await tx.lockerReservation.create({ data: { userId, lockerId } });
        await this.transition(
          lockerId,
          LockerStatus.FREE,
          LockerStatus.RESERVED,
          tx,
        );
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        throw new ConflictException(
          'This locker was just taken or you already have a locker',
        );
      }
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2003'
      ) {
        throw new NotFoundException('Locker not found');
      }
      throw e;
    }
    return this.findMine(userId);
  }

  private async requireOwnedLocker(userId: number, lockerId: number) {
    const reservation = await this.prisma.lockerReservation.findFirst({
      where: { userId, lockerId, releasedAt: null },
      include: { locker: true },
    });
    if (!reservation) {
      throw new ForbiddenException('This is not your locker');
    }
    return reservation;
  }

  /** Opens the member's locker (RESERVED/OCCUPIED -> OPEN). Hardware failure -> 503, no state change. */
  async open(userId: number, lockerId: number, simulateFailure?: boolean) {
    const { locker } = await this.requireOwnedLocker(userId, lockerId);
    if (locker.status !== 'RESERVED' && locker.status !== 'OCCUPIED') {
      throw new BadRequestException(
        `Cannot open a locker that is ${locker.status}`,
      );
    }
    await this.sendLockCommand(lockerId, 'open', simulateFailure);
    await this.transition(lockerId, locker.status, LockerStatus.OPEN);
    return this.findMine(userId);
  }

  /** Closes the member's open locker with items inside (OPEN -> OCCUPIED). */
  async close(userId: number, lockerId: number, simulateFailure?: boolean) {
    const { locker } = await this.requireOwnedLocker(userId, lockerId);
    if (locker.status !== 'OPEN') {
      throw new BadRequestException(
        `Cannot close a locker that is ${locker.status}`,
      );
    }
    await this.sendLockCommand(lockerId, 'close', simulateFailure);
    await this.transition(lockerId, LockerStatus.OPEN, LockerStatus.OCCUPIED);
    return this.findMine(userId);
  }

  /** Releases the locker (RESERVED/OPEN -> FREE). Occupied lockers must be opened first. */
  async release(userId: number, lockerId: number) {
    const { locker, id } = await this.requireOwnedLocker(userId, lockerId);
    if (locker.status !== 'RESERVED' && locker.status !== 'OPEN') {
      throw new BadRequestException(
        locker.status === 'OCCUPIED'
          ? 'Open the locker and take your items before releasing it'
          : `Cannot release a locker that is ${locker.status}`,
      );
    }
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.lockerReservation.updateMany({
        where: { id, releasedAt: null },
        data: { releasedAt: new Date() },
      });
      if (count === 0) throw new ConflictException('Locker already released');
      await this.transition(lockerId, locker.status, LockerStatus.FREE, tx);
    });
    return { released: true };
  }
}
