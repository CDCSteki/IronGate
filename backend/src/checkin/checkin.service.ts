import { ForbiddenException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SubscriptionsService } from '../subscriptions/subscriptions.service';
import { QrTokenService } from './qr-token.service';

export type ScanAction = 'CHECK_IN' | 'CHECK_OUT';

@Injectable()
export class CheckinService {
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
      select: { id: true, fullName: true, role: true },
    });
    if (!member || member.role !== 'MEMBER') {
      throw new ForbiddenException('This QR code does not belong to a member');
    }

    const open = await this.prisma.visit.findFirst({ where: { userId, checkOutAt: null } });
    if (open) return this.checkOut(member, open.id, staffId);
    return this.checkIn(member, staffId);
  }

  private async checkOut(member: { id: number; fullName: string }, visitId: number, staffId: number) {
    const now = new Date();
    // Conditional update: a concurrent scan can't close the same visit twice
    const res = await this.prisma.visit.updateMany({
      where: { id: visitId, checkOutAt: null },
      data: { checkOutAt: now, checkOutById: staffId },
    });
    if (res.count === 0) {
      return this.scan2(member.id, staffId, member);
    }
    const visit = await this.prisma.visit.findUniqueOrThrow({ where: { id: visitId } });
    return { action: 'CHECK_OUT' as ScanAction, member, visit };
  }

  private async scan2(userId: number, staffId: number, member: { id: number; fullName: string }) {
    // The open visit vanished (closed concurrently): treat as already checked out.
    const last = await this.prisma.visit.findFirstOrThrow({
      where: { userId },
      orderBy: { checkInAt: 'desc' },
    });
    return { action: 'CHECK_OUT' as ScanAction, member, visit: last };
  }

  private async checkIn(member: { id: number; fullName: string }, staffId: number) {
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