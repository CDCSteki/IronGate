import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { QrTokenService } from './qr-token.service';

export type ScanAction = 'CHECK_IN' | 'CHECK_OUT';

// Gym closing time: 23:00 daily (server local time)
const CLOSING_TIME_CRON = '0 23 * * *';

@Injectable()
export class CheckinService {
  private readonly logger = new Logger(CheckinService.name);

  constructor(
    private prisma: PrismaService,
    private qr: QrTokenService,
    private subscriptions: SubscriptionsService,
  ) {}

  /**
   * Validates the rotating token, then decides automatically:
   * open visit -> check-out (always allowed); otherwise check-in (needs an active subscription).
   */
  async scan(token: string, staffId: number) {
    const userId = this.qr.verify(token);
    const member = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, fullName: true, email: true, role: true, avatarUrl: true },
    });
    if (!member || member.role !== 'MEMBER') {
      throw new ForbiddenException('This QR code does not belong to a member');
    }

    const open = await this.prisma.visit.findFirst({ where: { userId, checkOutAt: null } });
    if (open) return this.checkOut(member, open.id, staffId);
    return this.checkIn(member, staffId);
  }

  /**
   * Staff manual override with a mandatory reason.
   * Bypasses QR verification and subscription check so help desk can handle edge cases
   * (dead phone, guest exception, forgotten check-out).
   */
  async manualOverride(
    email: string,
    reason: string,
    staffId: number,
    requestedAction?: ScanAction,
  ) {
    const trimmedReason = reason.trim();
    if (trimmedReason.length < 3) {
      throw new BadRequestException('Override reason must be at least 3 characters');
    }

    const member = await this.prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
      select: { id: true, fullName: true, email: true, role: true, avatarUrl: true },
    });
    if (!member) {
      throw new NotFoundException('No user found with that email');
    }
    if (member.role !== 'MEMBER') {
      throw new ForbiddenException('Only members can be checked in or out');
    }

    const open = await this.prisma.visit.findFirst({
      where: { userId: member.id, checkOutAt: null },
    });

    if (requestedAction === 'CHECK_IN' && open) {
      throw new ConflictException(`${member.fullName} is already checked in`);
    }
    if (requestedAction === 'CHECK_OUT' && !open) {
      throw new ConflictException(`${member.fullName} is not currently checked in`);
    }

    const action: ScanAction = requestedAction ?? (open ? 'CHECK_OUT' : 'CHECK_IN');
    if (action === 'CHECK_OUT' && open) {
      const combinedReason = open.overrideReason
        ? `${open.overrideReason} | Check-out: ${trimmedReason}`
        : trimmedReason;
      const now = new Date();
      const res = await this.prisma.visit.updateMany({
        where: { id: open.id, checkOutAt: null },
        data: { checkOutAt: now, checkOutById: staffId, overrideReason: combinedReason },
      });
      if (res.count === 0) {
        throw new ConflictException(`${member.fullName} was already checked out`);
      }
      const visit = await this.prisma.visit.findUniqueOrThrow({ where: { id: open.id } });
      return { action: 'CHECK_OUT' as ScanAction, member, visit, override: true };
    }

    try {
      const visit = await this.prisma.visit.create({
        data: { userId: member.id, checkInById: staffId, overrideReason: trimmedReason },
      });
      return { action: 'CHECK_IN' as ScanAction, member, visit, override: true };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException(`${member.fullName} is already checked in`);
      }
      throw e;
    }
  }

  listOpenVisits() {
    return this.prisma.visit.findMany({
      where: { checkOutAt: null },
      include: { user: { select: { id: true, fullName: true, email: true, avatarUrl: true } } },
      orderBy: { checkInAt: 'desc' },
    });
  }

  listRecentVisits(limit = 25) {
    return this.prisma.visit.findMany({
      include: { user: { select: { id: true, fullName: true, email: true, avatarUrl: true } } },
      orderBy: { checkInAt: 'desc' },
      take: limit,
    });
  }

  /** Closes every currently open visit, marking them as automatically checked out. */
  async autoCheckOutAll(now = new Date()): Promise<number> {
    const res = await this.prisma.visit.updateMany({
      where: { checkOutAt: null },
      data: { checkOutAt: now, autoCheckedOut: true },
    });
    return res.count;
  }

  @Cron(CLOSING_TIME_CRON)
  async handleClosingAutoCheckOut() {
    const count = await this.autoCheckOutAll();
    if (count > 0) {
      this.logger.log(`Auto checked out ${count} open visit(s) at closing time`);
    }
  }

  private async checkOut(
    member: { id: number; fullName: string; email: string; avatarUrl: string | null },
    visitId: number,
    staffId: number,
  ) {
    const now = new Date();
    // Conditional update: a concurrent scan can't close the same visit twice
    const res = await this.prisma.visit.updateMany({
      where: { id: visitId, checkOutAt: null },
      data: { checkOutAt: now, checkOutById: staffId },
    });
    if (res.count === 0) {
      return this.scan2(member.id, member);
    }
    const visit = await this.prisma.visit.findUniqueOrThrow({ where: { id: visitId } });
    return { action: 'CHECK_OUT' as ScanAction, member, visit };
  }

  private async scan2(
    userId: number,
    member: { id: number; fullName: string; email: string; avatarUrl: string | null },
  ) {
    // The open visit vanished (closed concurrently): treat as already checked out.
    const last = await this.prisma.visit.findFirstOrThrow({
      where: { userId },
      orderBy: { checkInAt: 'desc' },
    });
    return { action: 'CHECK_OUT' as ScanAction, member, visit: last };
  }

  private async checkIn(
    member: { id: number; fullName: string; email: string; avatarUrl: string | null },
    staffId: number,
  ) {
    if (!(await this.subscriptions.hasActiveSubscription(member.id))) {
      throw new ForbiddenException(`${member.fullName} has no active subscription`);
    }
    try {
      const visit = await this.prisma.visit.create({
        data: { userId: member.id, checkInById: staffId },
      });
      return { action: 'CHECK_IN' as ScanAction, member, visit };
    } catch (e) {
      // Partial unique index: another scan opened a visit at the same moment
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const visit = await this.prisma.visit.findFirstOrThrow({
          where: { userId: member.id, checkOutAt: null },
        });
        return { action: 'CHECK_IN' as ScanAction, member, visit };
      }
      throw e;
    }
  }
}
