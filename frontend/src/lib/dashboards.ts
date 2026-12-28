import { api } from '../api';
import type { ClassBookingStatus } from './classes';
import type { GridLocker, LockerStatus } from './lockers';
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
      };
    };
  }[];
}

export interface HelpdeskLockerItem {
  id: number;
  code: string;
  status: LockerStatus;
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

export function formatDuration(minutes: number | null): string {
  if (minutes === null) return 'In progress';
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}
