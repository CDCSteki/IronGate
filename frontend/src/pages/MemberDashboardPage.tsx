import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert } from '../components/Alert';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { formatDuration, getMemberDashboard } from '../lib/dashboards';
import {
  STATUS_LABEL as LOCKER_STATUS_LABEL,
  closeLocker,
  openLocker,
  releaseLocker,
} from '../lib/lockers';
import type { LockerStatus } from '../lib/lockers';
import {
  STATUS_LABEL as SUB_STATUS_LABEL,
  formatDate,
  formatDateTime,
} from '../lib/subscriptions';
import type { SubscriptionStatus } from '../lib/subscriptions';

const SUB_BADGE: Record<SubscriptionStatus, string> = {
  ACTIVE: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200',
  PENDING_PAYMENT: 'bg-honey/25 text-amber-900 ring-1 ring-honey',
  EXPIRED: 'bg-mist text-muted ring-1 ring-line',
  CANCELED: 'bg-danger-soft text-danger ring-1 ring-danger/30',
  SUSPENDED: 'bg-danger-soft text-danger ring-1 ring-danger/30',
};

const LOCKER_BADGE: Record<LockerStatus, string> = {
  FREE: 'bg-emerald-50 text-emerald-800',
  RESERVED: 'bg-honey/25 text-amber-900',
  OCCUPIED: 'bg-brand-soft text-brand-dark',
  OPEN: 'bg-sky-50 text-sky-800',
  FAULTY: 'bg-danger-soft text-danger',
};

export default function MemberDashboardPage() {
  const qc = useQueryClient();
  const [lockerError, setLockerError] = useState<string | null>(null);

  const dashboard = useQuery({
    queryKey: ['dashboard', 'member'],
    queryFn: getMemberDashboard,
    refetchInterval: 30_000,
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['dashboard', 'member'] });
    qc.invalidateQueries({ queryKey: ['lockers'] });
  };

  const lockerMutationOpts = {
    onMutate: () => setLockerError(null),
    onSuccess: refresh,
    onError: (e: Error) => {
      setLockerError(e.message);
      refresh();
    },
  };

  const openMut = useMutation({ mutationFn: openLocker, ...lockerMutationOpts });
  const closeMut = useMutation({ mutationFn: closeLocker, ...lockerMutationOpts });
  const releaseMut = useMutation({ mutationFn: releaseLocker, ...lockerMutationOpts });
  const lockerBusy = openMut.isPending || closeMut.isPending || releaseMut.isPending;

  if (dashboard.isPending) {
    return <p className="text-sm text-muted">Loading your dashboard…</p>;
  }

  if (dashboard.error) {
    return <Alert>{dashboard.error.message}</Alert>;
  }

  const data = dashboard.data;
  const { member, subscription, currentVisit, visitStats, recentVisits, currentLocker, upcomingBookings } =
    data;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <Link to="/profile" title="Edit profile photo">
            <Avatar name={member.fullName} avatarUrl={member.avatarUrl} size="lg" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold">Welcome back, {member.fullName}</h1>
            <p className="mt-1 text-sm text-muted">
              Here is an overview of your membership, gym activity, locker, and upcoming classes.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {currentVisit && (
            <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-emerald-500" />
              Checked in since {formatDateTime(currentVisit.checkInAt)}
            </span>
          )}
          <Link to="/checkin">
            <Button>Show check-in QR</Button>
          </Link>
        </div>
      </div>

      {/* Visit statistics */}
      <section aria-label="Gym visit statistics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Days at the gym</p>
          <p className="mt-2 text-3xl font-bold text-ink">{visitStats.daysAttended}</p>
          <p className="mt-1 text-xs text-muted">
            {visitStats.daysAttendedLast30Days}{' '}
            {visitStats.daysAttendedLast30Days === 1 ? 'day' : 'days'} in the last 30 days
          </p>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Average hours / day
          </p>
          <p className="mt-2 text-3xl font-bold text-ink">
            {visitStats.completedVisits > 0 ? `${visitStats.avgHoursPerDay} h` : '—'}
          </p>
          <p className="mt-1 text-xs text-muted">
            {visitStats.completedVisits > 0
              ? `Avg ${formatDuration(visitStats.avgMinutesPerVisit)} per visit`
              : 'Based on completed visits'}
          </p>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Total time trained
          </p>
          <p className="mt-2 text-3xl font-bold text-ink">{visitStats.totalHours} h</p>
          <p className="mt-1 text-xs text-muted">
            {visitStats.totalVisits} {visitStats.totalVisits === 1 ? 'visit' : 'visits'} total ·{' '}
            {visitStats.visitsThisMonth} this month
          </p>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Longest session
          </p>
          <p className="mt-2 text-3xl font-bold text-ink">
            {visitStats.longestVisitMinutes > 0
              ? formatDuration(visitStats.longestVisitMinutes)
              : '—'}
          </p>
          <p className="mt-1 text-xs text-muted">
            {visitStats.visitsLast7Days}{' '}
            {visitStats.visitsLast7Days === 1 ? 'visit' : 'visits'} in the last 7 days
          </p>
        </Card>
      </section>

      {/* Subscription + Current Locker */}
      <div className="grid gap-6 md:grid-cols-2">
        <Card className="flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold">Subscription</h2>
              {subscription && (
                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${SUB_BADGE[subscription.status]}`}
                >
                  {SUB_STATUS_LABEL[subscription.status]}
                </span>
              )}
            </div>

            {subscription ? (
              <div className="mt-4 flex flex-col gap-2 text-sm">
                <p className="text-base font-semibold text-ink">{subscription.plan.name}</p>
                <p className="text-muted">
                  {subscription.startsAt && subscription.endsAt
                    ? `Valid from ${formatDate(subscription.startsAt)} to ${formatDate(subscription.endsAt)}`
                    : 'Not activated yet'}
                </p>
                {subscription.plan.recurring && subscription.status === 'ACTIVE' && (
                  <p className="text-xs text-muted">
                    {subscription.autoRenew
                      ? 'Auto-renewal is enabled.'
                      : 'Auto-renewal stopped — access continues until the end date.'}
                  </p>
                )}
                <div className="mt-1 flex flex-wrap gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      subscription.plan.includesClasses
                        ? 'bg-brand-soft text-brand-dark'
                        : 'bg-mist text-muted'
                    }`}
                  >
                    {subscription.plan.includesClasses ? 'Classes included' : 'No classes'}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      subscription.plan.includesLockers
                        ? 'bg-brand-soft text-brand-dark'
                        : 'bg-mist text-muted'
                    }`}
                  >
                    {subscription.plan.includesLockers ? 'Lockers included' : 'No lockers'}
                  </span>
                </div>
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted">
                You do not have a subscription yet. Choose a plan to unlock gym check-in, lockers,
                and group classes.
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <Link to="/subscription">
              <Button variant="soft">
                {subscription ? 'Manage subscription' : 'Choose a plan'}
              </Button>
            </Link>
            <Link to="/payments">
              <Button variant="ghost">Payment history</Button>
            </Link>
          </div>
        </Card>

        <Card className="flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-bold">Current locker</h2>
              {currentLocker && (
                <span
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${LOCKER_BADGE[currentLocker.locker.status]}`}
                >
                  {LOCKER_STATUS_LABEL[currentLocker.locker.status]}
                </span>
              )}
            </div>

            {lockerError && (
              <div className="mt-3">
                <Alert>{lockerError}</Alert>
              </div>
            )}

            {currentLocker ? (
              <div className="mt-4 flex flex-col gap-3">
                <div>
                  <p className="text-2xl font-bold text-ink">{currentLocker.locker.code}</p>
                  <p className="text-xs text-muted">
                    Reserved {formatDateTime(currentLocker.reservedAt)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(currentLocker.locker.status === 'RESERVED' ||
                    currentLocker.locker.status === 'OCCUPIED') && (
                    <Button
                      disabled={lockerBusy}
                      onClick={() => openMut.mutate(currentLocker.locker.id)}
                    >
                      Open locker
                    </Button>
                  )}
                  {currentLocker.locker.status === 'OPEN' && (
                    <Button
                      disabled={lockerBusy}
                      onClick={() => closeMut.mutate(currentLocker.locker.id)}
                    >
                      Close locker
                    </Button>
                  )}
                  {(currentLocker.locker.status === 'RESERVED' ||
                    currentLocker.locker.status === 'OPEN') && (
                    <Button
                      variant="soft"
                      disabled={lockerBusy}
                      onClick={() => releaseMut.mutate(currentLocker.locker.id)}
                    >
                      Release locker
                    </Button>
                  )}
                </div>
                {currentLocker.locker.status === 'OCCUPIED' && (
                  <p className="text-xs text-muted">Open your locker before releasing it.</p>
                )}
              </div>
            ) : (
              <p className="mt-3 text-sm text-muted">
                You do not have a reserved locker right now. Reserve a free locker from the live
                locker grid when you arrive.
              </p>
            )}
          </div>

          <div>
            <Link to="/lockers">
              <Button variant="soft">{currentLocker ? 'Open locker grid' : 'Reserve a locker'}</Button>
            </Link>
          </div>
        </Card>
      </div>

      {/* Upcoming Booked Classes */}
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold">Upcoming booked classes</h2>
            <p className="text-xs text-muted">Your confirmed spots and waiting list positions.</p>
          </div>
          <div className="flex gap-2">
            <Link to="/classes">
              <Button variant="soft">Browse classes</Button>
            </Link>
            <Link to="/bookings">
              <Button variant="ghost">All bookings</Button>
            </Link>
          </div>
        </div>

        {upcomingBookings.length === 0 ? (
          <p className="text-sm text-muted">
            You have no upcoming classes booked. Check the class calendar to reserve a spot.
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {upcomingBookings.map((b) => (
              <li
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="flex items-center gap-3">
                  <Avatar
                    name={b.session.instructor.fullName}
                    avatarUrl={b.session.instructor.avatarUrl}
                    size="sm"
                  />
                  <div>
                    <p className="font-semibold text-ink">{b.session.classType.name}</p>
                    <p className="text-xs text-muted">
                      {formatDateTime(b.session.startsAt)} · {b.session.classType.durationMin} min ·{' '}
                      Instructor: {b.session.instructor.fullName}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {b.promotedAt && b.status === 'CONFIRMED' && (
                    <span className="rounded-full bg-honey/25 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                      Promoted
                    </span>
                  )}
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      b.status === 'CONFIRMED'
                        ? 'bg-emerald-50 text-emerald-800'
                        : 'bg-honey/25 text-amber-900'
                    }`}
                  >
                    {b.status === 'CONFIRMED'
                      ? 'Confirmed'
                      : `Waitlist #${b.waitlistPosition ?? '?'}`}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Recent Visits */}
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold">Recent visits</h2>
            <p className="text-xs text-muted">Your last 10 gym check-ins and durations.</p>
          </div>
          {visitStats.lastVisitAt && (
            <span className="text-xs text-muted">
              Last check-in: {formatDateTime(visitStats.lastVisitAt)}
            </span>
          )}
        </div>

        {recentVisits.length === 0 ? (
          <p className="text-sm text-muted">
            No visits recorded yet. Scan your QR code at the entrance terminal to check in.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                  <th className="pb-2 pr-4 font-semibold">Check-in</th>
                  <th className="pb-2 pr-4 font-semibold">Check-out</th>
                  <th className="pb-2 pr-4 font-semibold">Duration</th>
                  <th className="pb-2 font-semibold">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {recentVisits.map((v) => (
                  <tr key={v.id}>
                    <td className="py-2.5 pr-4 whitespace-nowrap">{formatDateTime(v.checkInAt)}</td>
                    <td className="py-2.5 pr-4 whitespace-nowrap text-muted">
                      {v.checkOutAt ? formatDateTime(v.checkOutAt) : 'Inside now'}
                    </td>
                    <td className="py-2.5 pr-4 whitespace-nowrap font-medium">
                      {formatDuration(v.durationMinutes)}
                    </td>
                    <td className="py-2.5 text-xs text-muted">
                      {v.autoCheckedOut && (
                        <span className="mr-1.5 rounded-full bg-mist px-2 py-0.5 font-medium text-muted">
                          Auto check-out
                        </span>
                      )}
                      {v.overrideReason && <span>Override: {v.overrideReason}</span>}
                      {!v.autoCheckedOut && !v.overrideReason && '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
