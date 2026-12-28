import { Injectable, NotFoundException } from '@nestjs/common';
import {
  ClassBookingStatus,
  ClassSessionStatus,
  LockerAuditAction,
  LockerStatus,
  PaymentStatus,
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
          select: { id: true, fullName: true, email: true, avatarUrl: true, createdAt: true },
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
                instructor: { select: { id: true, fullName: true, avatarUrl: true } },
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
              avatarUrl: true,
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
        orderBy: [{ row: 'asc' }, { col: 'asc' }],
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
        row: l.row,
        col: l.col,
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
        avatarUrl: v.user.avatarUrl,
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
        avatarUrl: true,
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
        avatarUrl: m.avatarUrl,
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

  async getManagerDashboard(days = 30) {
    const now = new Date();
    const since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [
      currentlyInGym,
      activeSubscriptions,
      totalMembers,
      visits,
      succeededPaymentsAll,
      thisMonthRevenueAgg,
      periodPayments,
      plans,
      classTypes,
      lockers,
      faultyLogs,
    ] = await Promise.all([
      this.prisma.visit.count({ where: { checkOutAt: null } }),
      this.prisma.subscription.count({
        where: { status: SubscriptionStatus.ACTIVE },
      }),
      this.prisma.user.count({ where: { role: Role.MEMBER } }),
      this.prisma.visit.findMany({
        where: { checkInAt: { gte: since } },
        select: { checkInAt: true, checkOutAt: true },
      }),
      this.prisma.payment.aggregate({
        where: { status: PaymentStatus.SUCCEEDED },
        _sum: { amountCents: true },
      }),
      this.prisma.payment.aggregate({
        where: {
          status: PaymentStatus.SUCCEEDED,
          createdAt: { gte: monthStart },
        },
        _sum: { amountCents: true },
      }),
      this.prisma.payment.findMany({
        where: {
          createdAt: { gte: since },
          status: { in: [PaymentStatus.SUCCEEDED, PaymentStatus.FAILED] },
        },
        select: {
          amountCents: true,
          currency: true,
          status: true,
          createdAt: true,
          subscription: {
            select: {
              planId: true,
              plan: { select: { id: true, name: true, active: true } },
            },
          },
        },
      }),
      this.prisma.subscriptionPlan.findMany({
        select: {
          id: true,
          name: true,
          active: true,
          _count: {
            select: {
              subscriptions: { where: { status: SubscriptionStatus.ACTIVE } },
            },
          },
        },
        orderBy: { name: 'asc' },
      }),
      this.prisma.classType.findMany({
        select: {
          id: true,
          name: true,
          durationMin: true,
          active: true,
          sessions: {
            where: {
              status: ClassSessionStatus.SCHEDULED,
              startsAt: { gte: since },
            },
            select: {
              id: true,
              capacity: true,
              bookings: {
                where: {
                  status: {
                    in: [
                      ClassBookingStatus.CONFIRMED,
                      ClassBookingStatus.WAITLISTED,
                    ],
                  },
                },
                select: { status: true, attended: true },
              },
            },
          },
        },
        orderBy: { name: 'asc' },
      }),
      this.prisma.locker.findMany({
        select: { id: true, code: true, status: true, updatedAt: true },
        orderBy: { code: 'asc' },
      }),
      this.prisma.lockerAuditLog.findMany({
        where: {
          action: LockerAuditAction.MARK_FAULTY,
          locker: { status: LockerStatus.FAULTY },
        },
        include: {
          actor: { select: { id: true, fullName: true, email: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    // Occupancy by hour (0..23)
    const buckets = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      label: `${String(hour).padStart(2, '0')}:00`,
      checkIns: 0,
      occupancyTotal: 0,
    }));

    const maxVisitMs = 12 * 60 * 60 * 1000;
    for (const v of visits) {
      const start = v.checkInAt;
      buckets[start.getHours()].checkIns += 1;

      const rawEnd = v.checkOutAt ?? now;
      const endMs = Math.min(
        Math.max(rawEnd.getTime(), start.getTime()),
        start.getTime() + maxVisitMs,
      );
      const cursor = new Date(start);
      cursor.setMinutes(0, 0, 0);
      while (cursor.getTime() <= endMs) {
        buckets[cursor.getHours()].occupancyTotal += 1;
        cursor.setHours(cursor.getHours() + 1);
      }
    }

    const occupancyByHour = buckets.map((b) => ({
      hour: b.hour,
      label: b.label,
      checkIns: b.checkIns,
      avgOccupancy: Number((b.occupancyTotal / days).toFixed(1)),
    }));

    let peakHour: (typeof occupancyByHour)[number] | null = null;
    if (visits.length > 0) {
      peakHour = occupancyByHour.reduce((best, cur) => {
        if (cur.avgOccupancy > best.avgOccupancy) return cur;
        if (cur.avgOccupancy === best.avgOccupancy && cur.checkIns > best.checkIns) {
          return cur;
        }
        return best;
      }, occupancyByHour[0]);
    }

    // Revenue
    const currency = periodPayments[0]?.currency ?? 'RON';
    let periodCents = 0;
    let succeededPaymentsCount = 0;
    let failedPaymentsCount = 0;

    const planMap = new Map<
      number,
      {
        planId: number;
        planName: string;
        active: boolean;
        activeSubscriptions: number;
        revenueCents: number;
        paymentsCount: number;
      }
    >();

    for (const p of plans) {
      planMap.set(p.id, {
        planId: p.id,
        planName: p.name,
        active: p.active,
        activeSubscriptions: p._count.subscriptions,
        revenueCents: 0,
        paymentsCount: 0,
      });
    }

    // Build daily buckets for the period
    const dayMap = new Map<
      string,
      { date: string; revenueCents: number; paymentsCount: number }
    >();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      dayMap.set(key, { date: key, revenueCents: 0, paymentsCount: 0 });
    }

    for (const p of periodPayments) {
      if (p.status === PaymentStatus.FAILED) {
        failedPaymentsCount += 1;
        continue;
      }
      succeededPaymentsCount += 1;
      periodCents += p.amountCents;

      const plan = p.subscription.plan;
      const existing = planMap.get(plan.id) ?? {
        planId: plan.id,
        planName: plan.name,
        active: plan.active,
        activeSubscriptions: 0,
        revenueCents: 0,
        paymentsCount: 0,
      };
      existing.revenueCents += p.amountCents;
      existing.paymentsCount += 1;
      planMap.set(plan.id, existing);

      const dayKey = p.createdAt.toISOString().slice(0, 10);
      const dayEntry = dayMap.get(dayKey);
      if (dayEntry) {
        dayEntry.revenueCents += p.amountCents;
        dayEntry.paymentsCount += 1;
      }
    }

    const revenueByPlan = Array.from(planMap.values()).sort(
      (a, b) =>
        b.revenueCents - a.revenueCents ||
        b.activeSubscriptions - a.activeSubscriptions ||
        a.planName.localeCompare(b.planName),
    );

    const revenueByDay = Array.from(dayMap.values());

    // Class popularity
    const classPopularity = classTypes
      .map((ct) => {
        let totalCapacity = 0;
        let confirmedBookings = 0;
        let waitlistedBookings = 0;
        let attendedCount = 0;

        for (const s of ct.sessions) {
          totalCapacity += s.capacity;
          for (const b of s.bookings) {
            if (b.status === ClassBookingStatus.CONFIRMED) {
              confirmedBookings += 1;
              if (b.attended === true) attendedCount += 1;
            } else if (b.status === ClassBookingStatus.WAITLISTED) {
              waitlistedBookings += 1;
            }
          }
        }

        const fillRatePct =
          totalCapacity > 0
            ? Math.round((confirmedBookings / totalCapacity) * 100)
            : 0;
        const attendanceRatePct =
          confirmedBookings > 0
            ? Math.round((attendedCount / confirmedBookings) * 100)
            : 0;

        return {
          classTypeId: ct.id,
          name: ct.name,
          durationMin: ct.durationMin,
          active: ct.active,
          sessionsCount: ct.sessions.length,
          totalCapacity,
          confirmedBookings,
          waitlistedBookings,
          attendedCount,
          fillRatePct,
          attendanceRatePct,
        };
      })
      .sort(
        (a, b) =>
          b.confirmedBookings - a.confirmedBookings ||
          b.fillRatePct - a.fillRatePct ||
          a.name.localeCompare(b.name),
      );

    // Locker summary & faulty lockers
    const lockerSummary: Record<'total' | LockerStatus, number> = {
      total: lockers.length,
      FREE: 0,
      RESERVED: 0,
      OCCUPIED: 0,
      OPEN: 0,
      FAULTY: 0,
    };
    for (const l of lockers) {
      lockerSummary[l.status] += 1;
    }

    const latestFaultByLocker = new Map<number, (typeof faultyLogs)[number]>();
    for (const log of faultyLogs) {
      if (!latestFaultByLocker.has(log.lockerId)) {
        latestFaultByLocker.set(log.lockerId, log);
      }
    }

    const faultyLockers = lockers
      .filter((l) => l.status === LockerStatus.FAULTY)
      .map((l) => {
        const log = latestFaultByLocker.get(l.id) ?? null;
        return {
          id: l.id,
          code: l.code,
          updatedAt: l.updatedAt,
          reportedAt: log?.createdAt ?? l.updatedAt,
          reason: log?.reason ?? null,
          reportedBy: log?.actor ?? null,
        };
      });

    return {
      periodDays: days,
      summary: {
        currentlyInGym,
        activeSubscriptions,
        totalMembers,
        visitsInPeriod: visits.length,
        revenueInPeriodCents: periodCents,
        totalRevenueCents: succeededPaymentsAll._sum.amountCents ?? 0,
        currency,
        faultyLockersCount: lockerSummary.FAULTY,
        totalLockersCount: lockerSummary.total,
      },
      occupancyByHour,
      peakHour,
      revenue: {
        currency,
        totalCents: succeededPaymentsAll._sum.amountCents ?? 0,
        periodCents,
        thisMonthCents: thisMonthRevenueAgg._sum.amountCents ?? 0,
        succeededPaymentsCount,
        failedPaymentsCount,
        byPlan: revenueByPlan,
        byDay: revenueByDay,
      },
      classPopularity,
      lockerSummary,
      faultyLockers,
    };
  }

  async getAdminDashboard() {
    const [users, plans, lockers, totalAuditEntries, recentAuditLog] =
      await Promise.all([
        this.prisma.user.findMany({
          select: {
            id: true,
            email: true,
            fullName: true,
            avatarUrl: true,
            role: true,
            createdAt: true,
            _count: { select: { subscriptions: true, visits: true } },
          },
          orderBy: { createdAt: 'desc' },
        }),
        this.prisma.subscriptionPlan.findMany({
          include: {
            _count: { select: { subscriptions: true } },
            subscriptions: {
              where: { status: SubscriptionStatus.ACTIVE },
              select: { id: true },
            },
          },
          orderBy: [{ active: 'desc' }, { priceCents: 'asc' }],
        }),
        this.prisma.locker.findMany({
          include: {
            reservations: {
              where: { releasedAt: null },
              include: {
                user: { select: { id: true, fullName: true, email: true } },
              },
              take: 1,
            },
          },
          orderBy: [{ row: 'asc' }, { col: 'asc' }],
        }),
        this.prisma.lockerAuditLog.count(),
        this.prisma.lockerAuditLog.findMany({
          include: {
            locker: { select: { id: true, code: true } },
            actor: {
              select: { id: true, fullName: true, email: true, role: true },
            },
            targetUser: { select: { id: true, fullName: true, email: true } },
          },
          orderBy: { id: 'desc' },
          take: 50,
        }),
      ]);

    const usersByRole: Record<Role, number> = {
      MEMBER: 0,
      INSTRUCTOR: 0,
      HELPDESK: 0,
      MANAGER: 0,
      ADMIN: 0,
    };
    for (const u of users) {
      usersByRole[u.role] += 1;
    }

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
        updatedAt: l.updatedAt,
        activeReservation: active
          ? {
              id: active.id,
              reservedAt: active.reservedAt,
              user: active.user,
            }
          : null,
      };
    });

    const planItems = plans.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      priceCents: p.priceCents,
      currency: p.currency,
      durationDays: p.durationDays,
      includesClasses: p.includesClasses,
      includesLockers: p.includesLockers,
      recurring: p.recurring,
      active: p.active,
      totalSubscriptions: p._count.subscriptions,
      activeSubscriptions: p.subscriptions.length,
    }));

    return {
      summary: {
        totalUsers: users.length,
        usersByRole,
        totalPlans: plans.length,
        activePlans: plans.filter((p) => p.active).length,
        lockerSummary,
        totalAuditEntries,
      },
      users: users.map((u) => ({
        id: u.id,
        email: u.email,
        fullName: u.fullName,
        avatarUrl: u.avatarUrl,
        role: u.role,
        createdAt: u.createdAt,
        subscriptionsCount: u._count.subscriptions,
        visitsCount: u._count.visits,
      })),
      plans: planItems,
      lockers: lockerItems,
      recentAuditLog,
    };
  }

  async getInstructorDashboard(instructorId: number, days = 30) {
    const now = new Date();
    const since = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const tomorrowStart = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);

    const [
      instructor,
      upcomingSessionsRaw,
      periodSessionsRaw,
      sessionsTaughtAllTime,
      sessionsTodayCount,
    ] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id: instructorId },
        select: { id: true, fullName: true, email: true, avatarUrl: true, createdAt: true },
      }),
      this.prisma.classSession.findMany({
        where: {
          instructorId,
          status: ClassSessionStatus.SCHEDULED,
          startsAt: { gte: now },
        },
        include: {
          classType: { select: { id: true, name: true, durationMin: true } },
          bookings: {
            where: {
              status: {
                in: [ClassBookingStatus.CONFIRMED, ClassBookingStatus.WAITLISTED],
              },
            },
            select: { status: true },
          },
        },
        orderBy: { startsAt: 'asc' },
      }),
      this.prisma.classSession.findMany({
        where: {
          instructorId,
          startsAt: { gte: since, lte: now },
        },
        include: {
          classType: { select: { id: true, name: true, durationMin: true } },
          bookings: {
            where: {
              status: {
                in: [ClassBookingStatus.CONFIRMED, ClassBookingStatus.WAITLISTED],
              },
            },
            select: { status: true, attended: true, userId: true },
          },
        },
        orderBy: { startsAt: 'desc' },
      }),
      this.prisma.classSession.count({
        where: {
          instructorId,
          status: ClassSessionStatus.SCHEDULED,
          startsAt: { lte: now },
        },
      }),
      this.prisma.classSession.count({
        where: {
          instructorId,
          status: ClassSessionStatus.SCHEDULED,
          startsAt: { gte: todayStart, lt: tomorrowStart },
        },
      }),
    ]);

    if (!instructor) {
      throw new NotFoundException('Instructor not found');
    }

    // Upcoming sessions stats
    let waitlistedCountUpcoming = 0;
    const upcomingSessions = upcomingSessionsRaw.map((s) => {
      let confirmedCount = 0;
      let waitlistedCount = 0;
      for (const b of s.bookings) {
        if (b.status === ClassBookingStatus.CONFIRMED) confirmedCount += 1;
        else if (b.status === ClassBookingStatus.WAITLISTED) waitlistedCount += 1;
      }
      waitlistedCountUpcoming += waitlistedCount;
      const fillRatePct =
        s.capacity > 0 ? Math.round((confirmedCount / s.capacity) * 100) : 0;

      return {
        id: s.id,
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        capacity: s.capacity,
        classType: s.classType,
        confirmedCount,
        waitlistedCount,
        fillRatePct,
      };
    });

    // Period (past) sessions stats
    let sessionsTaughtInPeriod = 0;
    let canceledSessionsInPeriod = 0;
    let totalMinutesTaught = 0;
    let totalCapacityInPeriod = 0;
    let totalConfirmedInPeriod = 0;
    let totalAttendedInPeriod = 0;
    let totalAbsentInPeriod = 0;
    let totalUnmarkedInPeriod = 0;
    let unmarkedPastSessionsCount = 0;
    const uniqueMemberIds = new Set<number>();

    const classTypeMap = new Map<
      number,
      {
        classTypeId: number;
        name: string;
        durationMin: number;
        sessionsCount: number;
        totalCapacity: number;
        confirmedBookings: number;
        waitlistedBookings: number;
        attendedCount: number;
        markedCount: number;
      }
    >();

    // Weekday buckets: 0 = Mon ... 6 = Sun
    const weekdayLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    const byWeekday = weekdayLabels.map((label, index) => ({
      dayIndex: index,
      label,
      sessionsCount: 0,
      confirmedBookings: 0,
    }));

    const recentSessions = periodSessionsRaw.map((s) => {
      let confirmedCount = 0;
      let waitlistedCount = 0;
      let attendedCount = 0;
      let absentCount = 0;
      let unmarkedCount = 0;

      for (const b of s.bookings) {
        if (b.status === ClassBookingStatus.CONFIRMED) {
          confirmedCount += 1;
          if (s.status === ClassSessionStatus.SCHEDULED) {
            uniqueMemberIds.add(b.userId);
          }
          if (b.attended === true) attendedCount += 1;
          else if (b.attended === false) absentCount += 1;
          else unmarkedCount += 1;
        } else if (b.status === ClassBookingStatus.WAITLISTED) {
          waitlistedCount += 1;
        }
      }

      const markedCount = attendedCount + absentCount;
      const fillRatePct =
        s.capacity > 0 ? Math.round((confirmedCount / s.capacity) * 100) : 0;
      const attendanceRatePct =
        markedCount > 0 ? Math.round((attendedCount / markedCount) * 100) : null;

      if (s.status === ClassSessionStatus.CANCELED) {
        canceledSessionsInPeriod += 1;
      } else {
        sessionsTaughtInPeriod += 1;
        const durationMin = Math.max(
          0,
          Math.round((s.endsAt.getTime() - s.startsAt.getTime()) / 60000),
        );
        totalMinutesTaught += durationMin;
        totalCapacityInPeriod += s.capacity;
        totalConfirmedInPeriod += confirmedCount;
        totalAttendedInPeriod += attendedCount;
        totalAbsentInPeriod += absentCount;
        totalUnmarkedInPeriod += unmarkedCount;
        if (confirmedCount > 0 && unmarkedCount > 0) {
          unmarkedPastSessionsCount += 1;
        }

        const existing = classTypeMap.get(s.classType.id) ?? {
          classTypeId: s.classType.id,
          name: s.classType.name,
          durationMin: s.classType.durationMin,
          sessionsCount: 0,
          totalCapacity: 0,
          confirmedBookings: 0,
          waitlistedBookings: 0,
          attendedCount: 0,
          markedCount: 0,
        };
        existing.sessionsCount += 1;
        existing.totalCapacity += s.capacity;
        existing.confirmedBookings += confirmedCount;
        existing.waitlistedBookings += waitlistedCount;
        existing.attendedCount += attendedCount;
        existing.markedCount += markedCount;
        classTypeMap.set(s.classType.id, existing);

        // JS getDay(): 0 = Sun, 1 = Mon ... 6 = Sat -> convert to 0 = Mon ... 6 = Sun
        const mondayIndex = (s.startsAt.getDay() + 6) % 7;
        byWeekday[mondayIndex].sessionsCount += 1;
        byWeekday[mondayIndex].confirmedBookings += confirmedCount;
      }

      return {
        id: s.id,
        startsAt: s.startsAt,
        endsAt: s.endsAt,
        capacity: s.capacity,
        status: s.status,
        cancelReason: s.cancelReason,
        classType: s.classType,
        confirmedCount,
        waitlistedCount,
        attendedCount,
        absentCount,
        unmarkedCount,
        fillRatePct,
        attendanceRatePct,
      };
    });

    const totalMarkedInPeriod = totalAttendedInPeriod + totalAbsentInPeriod;
    const avgFillRatePct =
      totalCapacityInPeriod > 0
        ? Math.round((totalConfirmedInPeriod / totalCapacityInPeriod) * 100)
        : 0;
    const attendanceRatePct =
      totalMarkedInPeriod > 0
        ? Math.round((totalAttendedInPeriod / totalMarkedInPeriod) * 100)
        : null;

    const byClassType = Array.from(classTypeMap.values())
      .map((ct) => ({
        classTypeId: ct.classTypeId,
        name: ct.name,
        durationMin: ct.durationMin,
        sessionsCount: ct.sessionsCount,
        totalCapacity: ct.totalCapacity,
        confirmedBookings: ct.confirmedBookings,
        waitlistedBookings: ct.waitlistedBookings,
        attendedCount: ct.attendedCount,
        markedCount: ct.markedCount,
        fillRatePct:
          ct.totalCapacity > 0
            ? Math.round((ct.confirmedBookings / ct.totalCapacity) * 100)
            : 0,
        attendanceRatePct:
          ct.markedCount > 0
            ? Math.round((ct.attendedCount / ct.markedCount) * 100)
            : null,
      }))
      .sort(
        (a, b) =>
          b.sessionsCount - a.sessionsCount ||
          b.confirmedBookings - a.confirmedBookings ||
          a.name.localeCompare(b.name),
      );

    return {
      instructor,
      periodDays: days,
      summary: {
        upcomingSessionsCount: upcomingSessions.length,
        sessionsTodayCount,
        sessionsTaughtInPeriod,
        sessionsTaughtAllTime,
        canceledSessionsInPeriod,
        totalHoursTaughtInPeriod: Number((totalMinutesTaught / 60).toFixed(1)),
        totalConfirmedInPeriod,
        uniqueMembersInPeriod: uniqueMemberIds.size,
        avgFillRatePct,
        attendanceRatePct,
        attendedCountInPeriod: totalAttendedInPeriod,
        absentCountInPeriod: totalAbsentInPeriod,
        unmarkedCountInPeriod: totalUnmarkedInPeriod,
        unmarkedPastSessionsCount,
        waitlistedCountUpcoming,
      },
      upcomingSessions: upcomingSessions.slice(0, 10),
      recentSessions: recentSessions.slice(0, 15),
      byClassType,
      byWeekday,
    };
  }
}
