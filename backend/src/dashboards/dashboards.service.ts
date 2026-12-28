import { Injectable, NotFoundException } from '@nestjs/common';
import {
  ClassBookingStatus,
  ClassSessionStatus,
  LockerStatus,
  Role,
  SubscriptionStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class DashboardsService {
  constructor(private prisma: PrismaService) {}

  async getMemberDashboard(userId: number) {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [member, subscriptions, visits, activeReservation, upcomingBookingsRaw] =
      await Promise.all([
        this.prisma.user.findUnique({
          where: { id: userId },
          select: { id: true, fullName: true, email: true, createdAt: true },
        }),
        this.prisma.subscription.findMany({
          where: { userId },
          include: {
            plan: {
              select: {
                id: true,
                name: true,
                priceCents: true,
                currency: true,
                durationDays: true,
                includesClasses: true,
                includesLockers: true,
                recurring: true,
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 5,
        }),
        this.prisma.visit.findMany({
          where: { userId },
          orderBy: { checkInAt: 'desc' },
        }),
        this.prisma.lockerReservation.findFirst({
          where: { userId, releasedAt: null },
          include: {
            locker: { select: { id: true, code: true, status: true } },
          },
        }),
        this.prisma.classBooking.findMany({
          where: {
            userId,
            status: { in: [ClassBookingStatus.CONFIRMED, ClassBookingStatus.WAITLISTED] },
            session: {
              status: ClassSessionStatus.SCHEDULED,
              startsAt: { gte: now },
            },
          },
          include: {
            session: {
              include: {
                classType: { select: { id: true, name: true, durationMin: true } },
                instructor: { select: { id: true, fullName: true } },
              },
            },
          },
          orderBy: { session: { startsAt: 'asc' } },
          take: 10,
        }),
      ]);

    if (!member) {
      throw new NotFoundException('Member not found');
    }

    // Prefer ACTIVE, then PENDING_PAYMENT, otherwise latest subscription
    const subscription =
      subscriptions.find((s) => s.status === SubscriptionStatus.ACTIVE) ??
      subscriptions.find((s) => s.status === SubscriptionStatus.PENDING_PAYMENT) ??
      subscriptions[0] ??
      null;

    // Visit statistics
    const allDays = new Set<string>();
    const last30Days = new Set<string>();
    const completedDays = new Set<string>();
    let completedVisits = 0;
    let totalMinutes = 0;
    let longestVisitMinutes = 0;
    let visitsLast7Days = 0;
    let visitsThisMonth = 0;

    for (const v of visits) {
      const dayKey = v.checkInAt.toISOString().slice(0, 10);
      allDays.add(dayKey);
      if (v.checkInAt >= thirtyDaysAgo) last30Days.add(dayKey);
      if (v.checkInAt >= sevenDaysAgo) visitsLast7Days += 1;
      if (v.checkInAt >= monthStart) visitsThisMonth += 1;

      if (v.checkOutAt) {
        const mins = Math.max(
          0,
          Math.round((v.checkOutAt.getTime() - v.checkInAt.getTime()) / 60000),
        );
        completedVisits += 1;
        totalMinutes += mins;
        if (mins > longestVisitMinutes) longestVisitMinutes = mins;
        completedDays.add(dayKey);
      }
    }

    const openVisit = visits.find((v) => v.checkOutAt === null) ?? null;

    const visitStats = {
      totalVisits: visits.length,
      completedVisits,
      daysAttended: allDays.size,
      daysAttendedLast30Days: last30Days.size,
      visitsLast7Days,
      visitsThisMonth,
      totalMinutes,
      totalHours: Number((totalMinutes / 60).toFixed(1)),
      avgMinutesPerVisit:
        completedVisits > 0 ? Math.round(totalMinutes / completedVisits) : 0,
      avgHoursPerVisit:
        completedVisits > 0
          ? Number((totalMinutes / 60 / completedVisits).toFixed(2))
          : 0,
      avgHoursPerDay:
        completedDays.size > 0
          ? Number((totalMinutes / 60 / completedDays.size).toFixed(2))
          : 0,
      longestVisitMinutes,
      lastVisitAt: visits[0]?.checkInAt.toISOString() ?? null,
    };

    const recentVisits = visits.slice(0, 10).map((v) => ({
      id: v.id,
      checkInAt: v.checkInAt,
      checkOutAt: v.checkOutAt,
      autoCheckedOut: v.autoCheckedOut,
      overrideReason: v.overrideReason,
      durationMinutes: v.checkOutAt
        ? Math.max(0, Math.round((v.checkOutAt.getTime() - v.checkInAt.getTime()) / 60000))
        : null,
    }));

    const upcomingBookings = await Promise.all(
      upcomingBookingsRaw.map(async (b) => {
        let waitlistPosition: number | null = null;
        if (b.status === ClassBookingStatus.WAITLISTED) {
          waitlistPosition = await this.prisma.classBooking.count({
            where: {
              sessionId: b.sessionId,
              status: ClassBookingStatus.WAITLISTED,
              createdAt: { lte: b.createdAt },
            },
          });
        }
        return {
          id: b.id,
          status: b.status,
          promotedAt: b.promotedAt,
          waitlistPosition,
          session: {
            id: b.session.id,
            startsAt: b.session.startsAt,
            endsAt: b.session.endsAt,
            capacity: b.session.capacity,
            classType: b.session.classType,
            instructor: b.session.instructor,
          },
        };
      }),
    );

    return {
      member,
      subscription,
      currentVisit: openVisit
        ? { id: openVisit.id, checkInAt: openVisit.checkInAt }
        : null,
      visitStats,
      recentVisits,
      currentLocker: activeReservation
        ? {
            reservationId: activeReservation.id,
            reservedAt: activeReservation.reservedAt,
            locker: activeReservation.locker,
          }
        : null,
      upcomingBookings,
    };
  }

  async getHelpdeskDashboard() {
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);

    const [openVisits, todayVisitsCount, lockers] = await Promise.all([
      this.prisma.visit.findMany({
        where: { checkOutAt: null },
        include: {
          user: {
            select: {
              id: true,
              fullName: true,
              email: true,
              lockerReservations: {
                where: { releasedAt: null },
                include: { locker: { select: { id: true, code: true, status: true } } },
                take: 1,
              },
            },
          },
        },
        orderBy: { checkInAt: 'desc' },
      }),
      this.prisma.visit.count({
        where: { checkInAt: { gte: todayStart } },
      }),
      this.prisma.locker.findMany({
        include: {
          reservations: {
            where: { releasedAt: null },
            include: { user: { select: { id: true, fullName: true, email: true } } },
            take: 1,
          },
        },
        orderBy: { code: 'asc' },
      }),
    ]);

    const lockerSummary: Record<'total' | LockerStatus, number> = {
      total: lockers.length,
      FREE: 0,
      RESERVED: 0,
      OCCUPIED: 0,
      OPEN: 0,
      FAULTY: 0,
    };

    const lockerItems = lockers.map((l) => {
      lockerSummary[l.status] += 1;
      const active = l.reservations[0] ?? null;
      return {
        id: l.id,
        code: l.code,
        status: l.status,
        activeReservation: active
          ? {
              id: active.id,
              reservedAt: active.reservedAt,
              user: active.user,
            }
          : null,
      };
    });

    const currentlyInGym = openVisits.map((v) => ({
      visitId: v.id,
      checkInAt: v.checkInAt,
      overrideReason: v.overrideReason,
      member: {
        id: v.user.id,
        fullName: v.user.fullName,
        email: v.user.email,
      },
      locker: v.user.lockerReservations[0]?.locker ?? null,
    }));

    return {
      currentlyInGym,
      todayVisitsCount,
      lockerSummary,
      lockers: lockerItems,
    };
  }

  async searchMembers(query?: string) {
    const q = query?.trim();
    const now = new Date();

    const members = await this.prisma.user.findMany({
      where: {
        role: Role.MEMBER,
        ...(q
          ? {
              OR: [
                { fullName: { contains: q, mode: 'insensitive' } },
                { email: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        fullName: true,
        email: true,
        createdAt: true,
        subscriptions: {
          include: {
            plan: {
              select: {
                name: true,
                includesClasses: true,
                includesLockers: true,
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 3,
        },
        visits: {
          orderBy: { checkInAt: 'desc' },
          take: 1,
          select: { id: true, checkInAt: true, checkOutAt: true },
        },
        lockerReservations: {
          where: { releasedAt: null },
          include: { locker: { select: { id: true, code: true, status: true } } },
          take: 1,
        },
        _count: {
          select: {
            visits: true,
            classBookings: {
              where: {
                status: ClassBookingStatus.CONFIRMED,
                session: {
                  status: ClassSessionStatus.SCHEDULED,
                  startsAt: { gte: now },
                },
              },
            },
          },
        },
      },
      orderBy: { fullName: 'asc' },
      take: 20,
    });

    return members.map((m) => {
      const sub =
        m.subscriptions.find((s) => s.status === SubscriptionStatus.ACTIVE) ??
        m.subscriptions.find((s) => s.status === SubscriptionStatus.PENDING_PAYMENT) ??
        m.subscriptions[0] ??
        null;
      const latestVisit = m.visits[0] ?? null;
      const isInside = latestVisit !== null && latestVisit.checkOutAt === null;

      return {
        id: m.id,
        fullName: m.fullName,
        email: m.email,
        createdAt: m.createdAt,
        subscription: sub
          ? {
              status: sub.status,
              planName: sub.plan.name,
              endsAt: sub.endsAt,
              includesClasses: sub.plan.includesClasses,
              includesLockers: sub.plan.includesLockers,
            }
          : null,
        isInside,
        openVisit: isInside
          ? { id: latestVisit.id, checkInAt: latestVisit.checkInAt }
          : null,
        lastVisitAt: latestVisit?.checkInAt ?? null,
        totalVisits: m._count.visits,
        currentLocker: m.lockerReservations[0]?.locker ?? null,
        upcomingBookingsCount: m._count.classBookings,
      };
    });
  }
}
