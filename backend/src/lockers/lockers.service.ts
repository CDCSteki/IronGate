import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { LockerStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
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
}
