import { api } from '../api';
import type { Role } from '../auth/auth-context';
import type { ClassBookingStatus } from './classes';
import type { GridLocker, LockerAuditEntry, LockerStatus } from './lockers';
import type { SubscriptionStatus } from './subscriptions';

export interface MemberVisitStats {
  totalVisits: number;
  completedVisits: number;
  daysAttended: number;
  daysAttendedLast30Days: number;
  visitsLast7Days: number;
  visitsThisMonth: number;
  totalMinutes: number;
  totalHours: number;
  avgMinutesPerVisit: number;
  avgHoursPerVisit: number;
  avgHoursPerDay: number;
  longestVisitMinutes: number;
  lastVisitAt: string | null;
}

export interface MemberRecentVisit {
  id: number;
  checkInAt: string;
  checkOutAt: string | null;
  autoCheckedOut: boolean;
  overrideReason: string | null;
  durationMinutes: number | null;
}

export interface MemberDashboardData {
  member: {
    id: number;
    fullName: string;
    email: string;
    avatarUrl?: string | null;
    createdAt: string;
  };
  subscription: {
    id: number;
    status: SubscriptionStatus;
    startsAt: string | null;
    endsAt: string | null;
    autoRenew: boolean;
    cycles: number;
    canceledAt: string | null;
    plan: {
      id: number;
      name: string;
      priceCents: number;
      currency: string;
      durationDays: number;
      includesClasses: boolean;
      includesLockers: boolean;
      recurring: boolean;
    };
  } | null;
  currentVisit: {
    id: number;
    checkInAt: string;
  } | null;
  visitStats: MemberVisitStats;
  recentVisits: MemberRecentVisit[];
  currentLocker: {
    reservationId: number;
    reservedAt: string;
    locker: GridLocker;
  } | null;
  upcomingBookings: {
    id: number;
    status: ClassBookingStatus;
    promotedAt: string | null;
    waitlistPosition: number | null;
    session: {
      id: number;
      startsAt: string;
      endsAt: string;
      capacity: number;
      classType: {
        id: number;
        name: string;
        durationMin: number;
      };
      instructor: {
        id: number;
        fullName: string;
        avatarUrl?: string | null;
      };
    };
  }[];
}

export interface HelpdeskLockerItem {
  id: number;
  code: string;
  status: LockerStatus;
  row: number;
  col: number;
  activeReservation: {
    id: number;
    reservedAt: string;
    user: {
      id: number;
      fullName: string;
      email: string;
    };
  } | null;
}

export interface HelpdeskDashboardData {
  currentlyInGym: {
    visitId: number;
    checkInAt: string;
    overrideReason: string | null;
    member: {
      id: number;
      fullName: string;
      email: string;
      avatarUrl?: string | null;
    };
    locker: GridLocker | null;
  }[];
  todayVisitsCount: number;
  lockerSummary: Record<'total' | LockerStatus, number>;
  lockers: HelpdeskLockerItem[];
}

export interface MemberSearchResult {
  id: number;
  fullName: string;
  email: string;
  avatarUrl?: string | null;
  createdAt: string;
  subscription: {
    status: SubscriptionStatus;
    planName: string;
    endsAt: string | null;
    includesClasses: boolean;
    includesLockers: boolean;
  } | null;
  isInside: boolean;
  openVisit: {
    id: number;
    checkInAt: string;
  } | null;
  lastVisitAt: string | null;
  totalVisits: number;
  currentLocker: GridLocker | null;
  upcomingBookingsCount: number;
}

export const getMemberDashboard = () => api<MemberDashboardData>('/dashboards/member');

export const getHelpdeskDashboard = () => api<HelpdeskDashboardData>('/dashboards/helpdesk');

export const searchHelpdeskMembers = (q: string) => {
  const trimmed = q.trim();
  const qs = trimmed ? `?q=${encodeURIComponent(trimmed)}` : '';
  return api<MemberSearchResult[]>(`/dashboards/helpdesk/members${qs}`);
};

// Manager dashboard (SCRUM-29)

export interface OccupancyHourPoint {
  hour: number;
  label: string;
  checkIns: number;
  avgOccupancy: number;
}

export interface RevenueByPlanItem {
  planId: number;
  planName: string;
  active: boolean;
  activeSubscriptions: number;
  revenueCents: number;
  paymentsCount: number;
}

export interface RevenueByDayItem {
  date: string;
  revenueCents: number;
  paymentsCount: number;
}

export interface ClassPopularityItem {
  classTypeId: number;
  name: string;
  durationMin: number;
  active: boolean;
  sessionsCount: number;
  totalCapacity: number;
  confirmedBookings: number;
  waitlistedBookings: number;
  attendedCount: number;
  fillRatePct: number;
  attendanceRatePct: number;
}

export interface FaultyLockerItem {
  id: number;
  code: string;
  updatedAt: string;
  reportedAt: string;
  reason: string | null;
  reportedBy: {
    id: number;
    fullName: string;
    email: string;
  } | null;
}

export interface ManagerDashboardData {
  periodDays: number;
  summary: {
    currentlyInGym: number;
    activeSubscriptions: number;
    totalMembers: number;
    visitsInPeriod: number;
    revenueInPeriodCents: number;
    totalRevenueCents: number;
    currency: string;
    faultyLockersCount: number;
    totalLockersCount: number;
  };
  occupancyByHour: OccupancyHourPoint[];
  peakHour: OccupancyHourPoint | null;
  revenue: {
    currency: string;
    totalCents: number;
    periodCents: number;
    thisMonthCents: number;
    succeededPaymentsCount: number;
    failedPaymentsCount: number;
    byPlan: RevenueByPlanItem[];
    byDay: RevenueByDayItem[];
  };
  classPopularity: ClassPopularityItem[];
  lockerSummary: Record<'total' | LockerStatus, number>;
  faultyLockers: FaultyLockerItem[];
}

export const getManagerDashboard = (days = 30) =>
  api<ManagerDashboardData>(`/dashboards/manager?days=${days}`);

// Admin dashboard (SCRUM-29)

export interface AdminUserItem {
  id: number;
  email: string;
  fullName: string;
  avatarUrl?: string | null;
  role: Role;
  createdAt: string;
  subscriptionsCount: number;
  visitsCount: number;
}

export interface AdminPlanItem {
  id: number;
  name: string;
  description: string | null;
  priceCents: number;
  currency: string;
  durationDays: number;
  includesClasses: boolean;
  includesLockers: boolean;
  recurring: boolean;
  active: boolean;
  totalSubscriptions: number;
  activeSubscriptions: number;
}

export interface AdminLockerItem extends HelpdeskLockerItem {
  updatedAt: string;
}

export interface AdminDashboardData {
  summary: {
    totalUsers: number;
    usersByRole: Record<Role, number>;
    totalPlans: number;
    activePlans: number;
    lockerSummary: Record<'total' | LockerStatus, number>;
    totalAuditEntries: number;
  };
  users: AdminUserItem[];
  plans: AdminPlanItem[];
  lockers: AdminLockerItem[];
  recentAuditLog: LockerAuditEntry[];
}

export const getAdminDashboard = () => api<AdminDashboardData>('/dashboards/admin');

// Instructor dashboard

export interface InstructorUpcomingSession {
  id: number;
  startsAt: string;
  endsAt: string;
  capacity: number;
  classType: {
    id: number;
    name: string;
    durationMin: number;
  };
  confirmedCount: number;
  waitlistedCount: number;
  fillRatePct: number;
}

export interface InstructorRecentSession {
  id: number;
  startsAt: string;
  endsAt: string;
  capacity: number;
  status: 'SCHEDULED' | 'CANCELED';
  cancelReason: string | null;
  classType: {
    id: number;
    name: string;
    durationMin: number;
  };
  confirmedCount: number;
  waitlistedCount: number;
  attendedCount: number;
  absentCount: number;
  unmarkedCount: number;
  fillRatePct: number;
  attendanceRatePct: number | null;
}

export interface InstructorClassTypeStats {
  classTypeId: number;
  name: string;
  durationMin: number;
  sessionsCount: number;
  totalCapacity: number;
  confirmedBookings: number;
  waitlistedBookings: number;
  attendedCount: number;
  markedCount: number;
  fillRatePct: number;
  attendanceRatePct: number | null;
}

export interface InstructorWeekdayPoint {
  dayIndex: number;
  label: string;
  sessionsCount: number;
  confirmedBookings: number;
}

export interface InstructorDashboardData {
  instructor: {
    id: number;
    fullName: string;
    email: string;
    avatarUrl?: string | null;
    createdAt: string;
  };
  periodDays: number;
  summary: {
    upcomingSessionsCount: number;
    sessionsTodayCount: number;
    sessionsTaughtInPeriod: number;
    sessionsTaughtAllTime: number;
    canceledSessionsInPeriod: number;
    totalHoursTaughtInPeriod: number;
    totalConfirmedInPeriod: number;
    uniqueMembersInPeriod: number;
    avgFillRatePct: number;
    attendanceRatePct: number | null;
    attendedCountInPeriod: number;
    absentCountInPeriod: number;
    unmarkedCountInPeriod: number;
    unmarkedPastSessionsCount: number;
    waitlistedCountUpcoming: number;
  };
  upcomingSessions: InstructorUpcomingSession[];
  recentSessions: InstructorRecentSession[];
  byClassType: InstructorClassTypeStats[];
  byWeekday: InstructorWeekdayPoint[];
}

export const getInstructorDashboard = (days = 30) =>
  api<InstructorDashboardData>(`/dashboards/instructor?days=${days}`);

export const updateUserRole = (userId: number, role: Role) =>
  api<{ id: number; email: string; fullName: string; role: Role }>(`/users/${userId}/role`, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
  });

export function formatDuration(minutes: number | null): string {
  if (minutes === null) return 'In progress';
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}
