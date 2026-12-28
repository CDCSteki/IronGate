import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { LockerAuditAction, LockerStatus, Prisma } from '@prisma/client';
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

// Same closing time as the automatic check-out (SCRUM-18): 23:00 server time.
const CLOSING_TIME_CRON = '0 23 * * *';

@Injectable()
export class LockersService {
  private readonly logger = new Logger(LockersService.name);

  constructor(
    private prisma: PrismaService,
    @Inject(LOCK_CONTROLLER) private lockController: LockController,
    private subscriptions: SubscriptionsService,
  ) {}

  list(status?: LockerStatus) {
    return this.prisma.locker.findMany({
      where: status ? { status } : undefined,
      include: WITH_ACTIVE_RESERVATION,
      orderBy: [{ row: 'asc' }, { col: 'asc' }],
    });
  }

  listGrid() {
    return this.prisma.locker.findMany({
      select: { id: true, code: true, status: true, row: true, col: true },
      orderBy: [{ row: 'asc' }, { col: 'asc' }],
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

  private nextFreeSlots(
    existing: { row: number; col: number }[],
    count: number,
  ): { row: number; col: number }[] {
    const cols = Math.max(8, ...existing.map((l) => l.col + 1));
    const occupied = new Set(existing.map((l) => `${l.row}:${l.col}`));
    const slots: { row: number; col: number }[] = [];
    for (let r = 0; slots.length < count; r++) {
      for (let c = 0; c < cols && slots.length < count; c++) {
        const key = `${r}:${c}`;
        if (!occupied.has(key)) {
          occupied.add(key);
          slots.push({ row: r, col: c });
        }
      }
    }
    return slots;
  }

  async create(code: string, row?: number, col?: number) {
    const existingPositions =
      row === undefined || col === undefined
        ? await this.prisma.locker.findMany({
            select: { row: true, col: true },
          })
        : [];
    const slot =
      row !== undefined && col !== undefined
        ? { row, col }
        : this.nextFreeSlots(existingPositions, 1)[0];

    try {
      return await this.prisma.locker.create({
        data: { code: code.trim().toUpperCase(), row: slot.row, col: slot.col },
      });
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      ) {
        const target = Array.isArray(e.meta?.target)
          ? e.meta.target.join(',')
          : String(e.meta?.target ?? '');
        if (target.includes('row') || target.includes('col')) {
          throw new ConflictException(
            'A locker is already placed at that grid position',
          );
        }
        throw new ConflictException('A locker with this code already exists');
      }
      throw e;
    }
  }

  /** Creates `count` lockers with codes prefix + next free number (e.g. L-001). */
  async createBulk(count: number, prefix = 'L-') {
    const upperPrefix = prefix.toUpperCase();
    const existing = await this.prisma.locker.findMany({
      select: { code: true, row: true, col: true },
    });
    const used = new Set(existing.map((l) => l.code));
    const codes: string[] = [];
    for (let n = 1; codes.length < count; n++) {
      const code = `${upperPrefix}${String(n).padStart(3, '0')}`;
      if (!used.has(code)) codes.push(code);
    }
    const slots = this.nextFreeSlots(existing, count);
    await this.prisma.locker.createMany({
      data: codes.map((code, idx) => ({
        code,
        row: slots[idx].row,
        col: slots[idx].col,
      })),
      skipDuplicates: true,
    });
    return this.prisma.locker.findMany({
      where: { code: { in: codes } },
      orderBy: [{ row: 'asc' }, { col: 'asc' }],
    });
  }

  async rename(id: number, code: string) {
    try {
      return await this.prisma.locker.update({
        where: { id },
        data: { code: code.trim().toUpperCase() },
        include: WITH_ACTIVE_RESERVATION,
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError) {
        if (e.code === 'P2025') {
          throw new NotFoundException('Locker not found');
        }
        if (e.code === 'P2002') {
          throw new ConflictException('A locker with this code already exists');
        }
      }
      throw e;
    }
  }

  async updateLayout(items: { id: number; row: number; col: number }[]) {
    const seenIds = new Set<number>();
    const seenPos = new Set<string>();
    for (const item of items) {
      if (seenIds.has(item.id)) {
        throw new BadRequestException('Duplicate locker id in layout update');
      }
      seenIds.add(item.id);
      const key = `${item.row}:${item.col}`;
      if (seenPos.has(key)) {
        throw new BadRequestException(
          `Multiple lockers assigned to grid position (${item.row}, ${item.col})`,
        );
      }
      seenPos.add(key);
    }

    await this.prisma.$transaction(async (tx) => {
      const all = await tx.locker.findMany({
        select: { id: true, row: true, col: true },
      });
      const existingById = new Map(all.map((l) => [l.id, l]));

      for (const item of items) {
        if (!existingById.has(item.id)) {
          throw new NotFoundException(`Locker ${item.id} not found`);
        }
      }

      // Check collisions against lockers not included in this update batch
      for (const l of all) {
        if (!seenIds.has(l.id) && seenPos.has(`${l.row}:${l.col}`)) {
          throw new ConflictException(
            `Grid position (${l.row}, ${l.col}) is already occupied by another locker`,
          );
        }
      }

      // Two-phase move using temporary negative coordinates to allow swaps safely
      for (const item of items) {
        await tx.locker.update({
          where: { id: item.id },
          data: { row: -item.id, col: -item.id },
        });
      }
      for (const item of items) {
        await tx.locker.update({
          where: { id: item.id },
          data: { row: item.row, col: item.col },
        });
      }
    });

    return this.list();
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
        await this.audit(tx, {
          lockerId,
          actorId: userId,
          targetUserId: userId,
          action: 'RESERVE',
          fromStatus: LockerStatus.FREE,
          toStatus: LockerStatus.RESERVED,
        });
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
    await this.lockCommandAudited(
      { lockerId, actorId: userId, targetUserId: userId, action: 'OPEN' },
      locker.status,
      'open',
      simulateFailure,
    );
    await this.transition(lockerId, locker.status, LockerStatus.OPEN);
    await this.audit(this.prisma, {
      lockerId,
      actorId: userId,
      targetUserId: userId,
      action: 'OPEN',
      fromStatus: locker.status,
      toStatus: LockerStatus.OPEN,
    });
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
    await this.lockCommandAudited(
      { lockerId, actorId: userId, targetUserId: userId, action: 'CLOSE' },
      locker.status,
      'close',
      simulateFailure,
    );
    await this.transition(lockerId, LockerStatus.OPEN, LockerStatus.OCCUPIED);
    await this.audit(this.prisma, {
      lockerId,
      actorId: userId,
      targetUserId: userId,
      action: 'CLOSE',
      fromStatus: LockerStatus.OPEN,
      toStatus: LockerStatus.OCCUPIED,
    });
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
      await this.audit(tx, {
        lockerId,
        actorId: userId,
        targetUserId: userId,
        action: 'RELEASE',
        fromStatus: locker.status,
        toStatus: LockerStatus.FREE,
      });
    });
    return { released: true };
  }

  // ---------- Audit log & staff actions (SCRUM-22) ----------

  private audit(
    db: Prisma.TransactionClient | PrismaService,
    entry: Prisma.LockerAuditLogUncheckedCreateInput,
  ) {
    return db.lockerAuditLog.create({ data: entry });
  }

  /** Sends a lock command; on hardware failure records a failed audit entry and rethrows 503. */
  private async lockCommandAudited(
    entry: Pick<
      Prisma.LockerAuditLogUncheckedCreateInput,
      'lockerId' | 'actorId' | 'targetUserId' | 'action' | 'reason'
    >,
    status: LockerStatus,
    command: 'open' | 'close',
    simulateFailure?: boolean,
  ) {
    try {
      await this.sendLockCommand(entry.lockerId, command, simulateFailure);
    } catch (e) {
      if (e instanceof ServiceUnavailableException) {
        await this.audit(this.prisma, {
          ...entry,
          fromStatus: status,
          toStatus: status,
          success: false,
        });
      }
      throw e;
    }
  }

  /** Audit log, newest first. */
  listAuditLog(filter: {
    lockerId?: number;
    action?: LockerAuditAction;
    limit?: number;
  }) {
    return this.prisma.lockerAuditLog.findMany({
      where: { lockerId: filter.lockerId, action: filter.action },
      include: {
        locker: { select: { id: true, code: true } },
        actor: { select: { id: true, fullName: true, email: true, role: true } },
        targetUser: { select: { id: true, fullName: true, email: true } },
      },
      orderBy: { id: 'desc' },
      take: filter.limit ?? 50,
    });
  }

  /** Active reservation of a locker (or null). */
  private activeReservation(
    db: Prisma.TransactionClient | PrismaService,
    lockerId: number,
  ) {
    return db.lockerReservation.findFirst({
      where: { lockerId, releasedAt: null },
    });
  }

  /** Staff: opens a locker regardless of owner (RESERVED/OCCUPIED/OPEN). Hardware failure -> 503, logged. */
  async forceOpen(
    staffId: number,
    lockerId: number,
    reason: string,
    simulateFailure?: boolean,
  ) {
    const locker = await this.findOne(lockerId);
    if (
      locker.status !== 'RESERVED' &&
      locker.status !== 'OCCUPIED' &&
      locker.status !== 'OPEN'
    ) {
      throw new BadRequestException(
        `Cannot force open a locker that is ${locker.status}`,
      );
    }
    const targetUserId = locker.reservations[0]?.userId;
    await this.lockCommandAudited(
      {
        lockerId,
        actorId: staffId,
        targetUserId,
        action: 'FORCE_OPEN',
        reason,
      },
      locker.status,
      'open',
      simulateFailure,
    );
    if (locker.status !== 'OPEN') {
      await this.transition(lockerId, locker.status, LockerStatus.OPEN);
    }
    await this.audit(this.prisma, {
      lockerId,
      actorId: staffId,
      targetUserId,
      action: 'FORCE_OPEN',
      fromStatus: locker.status,
      toStatus: LockerStatus.OPEN,
      reason,
    });
    return this.findOne(lockerId);
  }

  /** Staff: releases a locker from its member (RESERVED/OPEN/OCCUPIED -> FREE). */
  async forceRelease(staffId: number, lockerId: number, reason: string) {
    const locker = await this.findOne(lockerId);
    if (
      locker.status !== 'RESERVED' &&
      locker.status !== 'OCCUPIED' &&
      locker.status !== 'OPEN'
    ) {
      throw new BadRequestException(
        `Cannot force release a locker that is ${locker.status}`,
      );
    }
    await this.prisma.$transaction(async (tx) => {
      const reservation = await this.activeReservation(tx, lockerId);
      if (reservation) {
        await tx.lockerReservation.updateMany({
          where: { id: reservation.id, releasedAt: null },
          data: { releasedAt: new Date() },
        });
      }
      await this.transition(lockerId, locker.status, LockerStatus.FREE, tx);
      await this.audit(tx, {
        lockerId,
        actorId: staffId,
        targetUserId: reservation?.userId,
        action: 'FORCE_RELEASE',
        fromStatus: locker.status,
        toStatus: LockerStatus.FREE,
        reason,
      });
    });
    return this.findOne(lockerId);
  }

  /** Staff: marks a locker faulty (any other status); an active reservation is released. */
  async markFaulty(staffId: number, lockerId: number, reason: string) {
    const locker = await this.findOne(lockerId);
    if (locker.status === 'FAULTY') {
      throw new BadRequestException('Locker is already faulty');
    }
    await this.prisma.$transaction(async (tx) => {
      const reservation = await this.activeReservation(tx, lockerId);
      if (reservation) {
        await tx.lockerReservation.updateMany({
          where: { id: reservation.id, releasedAt: null },
          data: { releasedAt: new Date() },
        });
      }
      await this.transition(lockerId, locker.status, LockerStatus.FAULTY, tx);
      await this.audit(tx, {
        lockerId,
        actorId: staffId,
        targetUserId: reservation?.userId,
        action: 'MARK_FAULTY',
        fromStatus: locker.status,
        toStatus: LockerStatus.FAULTY,
        reason,
      });
    });
    return this.findOne(lockerId);
  }

  /**
   * Closing time: frees every RESERVED/OPEN/OCCUPIED locker so nothing is left
   * overnight. FAULTY lockers are untouched. Each release is audited as AUTO_RELEASE
   * (no actor). Returns the number of lockers released.
   */
  @Cron(CLOSING_TIME_CRON)
  async handleClosingAutoRelease() {
    const released = await this.autoReleaseAll();
    this.logger.log(`Auto released ${released} locker(s) at closing time`);
  }

  async autoReleaseAll() {
    const lockers = await this.prisma.locker.findMany({
      where: { status: { in: ['RESERVED', 'OPEN', 'OCCUPIED'] } },
      select: { id: true, status: true },
    });
    let released = 0;
    for (const locker of lockers) {
      try {
        await this.prisma.$transaction(async (tx) => {
          const reservation = await this.activeReservation(tx, locker.id);
          if (reservation) {
            await tx.lockerReservation.updateMany({
              where: { id: reservation.id, releasedAt: null },
              data: { releasedAt: new Date() },
            });
          }
          await this.transition(
            locker.id,
            locker.status,
            LockerStatus.FREE,
            tx,
          );
          await this.audit(tx, {
            lockerId: locker.id,
            actorId: null,
            targetUserId: reservation?.userId,
            action: 'AUTO_RELEASE',
            fromStatus: locker.status,
            toStatus: LockerStatus.FREE,
            reason: 'Closing-time automatic release',
          });
        });
        released++;
      } catch (e) {
        // Locker changed state meanwhile (409) - skip it, the next run catches it.
        this.logger.warn(
          `Skipped locker ${locker.id}: ${(e as Error).message}`,
        );
      }
    }
    return released;
  }

  /** Staff: marks a repaired locker as free again (FAULTY -> FREE). */
  async markRepaired(staffId: number, lockerId: number, reason: string) {
    await this.prisma.$transaction(async (tx) => {
      await this.transition(
        lockerId,
        LockerStatus.FAULTY,
        LockerStatus.FREE,
        tx,
      );
      await this.audit(tx, {
        lockerId,
        actorId: staffId,
        action: 'MARK_REPAIRED',
        fromStatus: LockerStatus.FAULTY,
        toStatus: LockerStatus.FREE,
        reason,
      });
    });
    return this.findOne(lockerId);
  }
}
