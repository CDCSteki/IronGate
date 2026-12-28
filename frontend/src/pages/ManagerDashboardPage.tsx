import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Alert } from '../components/Alert';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { getManagerDashboard } from '../lib/dashboards';
import { STATUS_LABEL as LOCKER_STATUS_LABEL } from '../lib/lockers';
import type { LockerStatus } from '../lib/lockers';
import { formatPrice } from '../lib/plans';
import { formatDateTime } from '../lib/subscriptions';

const PERIOD_OPTIONS = [7, 30, 90] as const;
const REFRESH_MS = 60_000;

const LOCKER_DOT: Record<LockerStatus, string> = {
  FREE: 'bg-emerald-400',
  RESERVED: 'bg-honey',
  OCCUPIED: 'bg-brand',
  OPEN: 'bg-sky-400',
  FAULTY: 'bg-danger',
};

const LOCKER_STATUSES: LockerStatus[] = ['FREE', 'RESERVED', 'OCCUPIED', 'OPEN', 'FAULTY'];

export default function ManagerDashboardPage() {
  const [days, setDays] = useState<(typeof PERIOD_OPTIONS)[number]>(30);
  const [occupancyMetric, setOccupancyMetric] = useState<'avgOccupancy' | 'checkIns'>(
    'avgOccupancy',
  );

  const dashboard = useQuery({
    queryKey: ['dashboard', 'manager', days],
    queryFn: () => getManagerDashboard(days),
    refetchInterval: REFRESH_MS,
  });

  if (dashboard.isPending) {
    return <p className="text-sm text-muted">Loading manager dashboard…</p>;
  }

  if (dashboard.error) {
    return <Alert>{dashboard.error.message}</Alert>;
  }

  const { summary, occupancyByHour, peakHour, revenue, classPopularity, lockerSummary, faultyLockers } =
    dashboard.data;

  const maxOccupancyValue = Math.max(
    1,
    ...occupancyByHour.map((h) =>
      occupancyMetric === 'avgOccupancy' ? h.avgOccupancy : h.checkIns,
    ),
  );

  const maxDayRevenue = Math.max(1, ...revenue.byDay.map((d) => d.revenueCents));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Manager dashboard</h1>
          <p className="mt-1 text-sm text-muted">
            Occupancy trends, revenue, class popularity, and locker health for the last {days} days.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-white p-1 ring-1 ring-line">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setDays(opt)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  days === opt
                    ? 'bg-brand text-white'
                    : 'text-muted hover:text-ink'
                }`}
              >
                {opt} days
              </button>
            ))}
          </div>
          <Link to="/classes/manage">
            <Button variant="soft">Manage classes</Button>
          </Link>
        </div>
      </div>

      {/* KPI summary */}
      <section aria-label="Manager summary" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Currently in gym
          </p>
          <p className="mt-2 text-3xl font-bold text-ink">{summary.currentlyInGym}</p>
          <p className="mt-1 text-xs text-muted">
            {summary.visitsInPeriod} visits in last {days} days
          </p>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Revenue ({days} days)
          </p>
          <p className="mt-2 text-2xl font-bold text-ink">
            {formatPrice(summary.revenueInPeriodCents, summary.currency)}
          </p>
          <p className="mt-1 text-xs text-muted">
            All-time: {formatPrice(summary.totalRevenueCents, summary.currency)}
          </p>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Active subscriptions
          </p>
          <p className="mt-2 text-3xl font-bold text-ink">{summary.activeSubscriptions}</p>
          <p className="mt-1 text-xs text-muted">Out of {summary.totalMembers} registered members</p>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Faulty lockers
          </p>
          <p
            className={`mt-2 text-3xl font-bold ${
              summary.faultyLockersCount > 0 ? 'text-danger' : 'text-ink'
            }`}
          >
            {summary.faultyLockersCount}
          </p>
          <p className="mt-1 text-xs text-muted">
            {summary.faultyLockersCount > 0
              ? `Out of ${summary.totalLockersCount} total lockers`
              : `All ${summary.totalLockersCount} lockers operational`}
          </p>
        </Card>
      </section>

      {/* Occupancy by hour */}
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Occupancy by hour</h2>
            <p className="text-xs text-muted">
              {peakHour
                ? `Peak hour: ${peakHour.label} (avg. ${peakHour.avgOccupancy} members inside, ${peakHour.checkIns} check-ins)`
                : `No visits recorded in the last ${days} days.`}
            </p>
          </div>
          <div className="inline-flex rounded-xl bg-mist p-1">
            <button
              type="button"
              onClick={() => setOccupancyMetric('avgOccupancy')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                occupancyMetric === 'avgOccupancy'
                  ? 'bg-white text-ink shadow-xs'
                  : 'text-muted hover:text-ink'
              }`}
            >
              Avg. inside / day
            </button>
            <button
              type="button"
              onClick={() => setOccupancyMetric('checkIns')}
              className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors ${
                occupancyMetric === 'checkIns'
                  ? 'bg-white text-ink shadow-xs'
                  : 'text-muted hover:text-ink'
              }`}
            >
              Total check-ins
            </button>
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="flex h-48 min-w-[540px] items-end gap-1.5 pt-4">
            {occupancyByHour.map((point) => {
              const value =
                occupancyMetric === 'avgOccupancy' ? point.avgOccupancy : point.checkIns;
              const pct = value > 0 ? Math.max(6, Math.round((value / maxOccupancyValue) * 100)) : 2;
              const isPeak = peakHour?.hour === point.hour && value > 0;

              return (
                <div
                  key={point.hour}
                  className="flex flex-1 flex-col items-center gap-1.5"
                  title={`${point.label} — Avg. inside: ${point.avgOccupancy}, Check-ins: ${point.checkIns}`}
                >
                  <span className="text-[10px] font-medium text-muted">
                    {value > 0 ? value : ''}
                  </span>
                  <div className="flex h-36 w-full items-end">
                    <div
                      className={`w-full rounded-t-md transition-all ${
                        value === 0
                          ? 'bg-line/70'
                          : isPeak
                            ? 'bg-honey'
                            : 'bg-brand hover:bg-brand-dark'
                      }`}
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <span className="text-[10px] text-muted">
                    {String(point.hour).padStart(2, '0')}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </Card>

      {/* Revenue */}
      <Card className="flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold">Revenue</h2>
            <p className="text-xs text-muted">
              Succeeded payments breakdown across plans and days.
            </p>
          </div>
          <div className="flex flex-wrap gap-4 text-sm">
            <div>
              <p className="text-xs text-muted">This month</p>
              <p className="font-bold text-ink">
                {formatPrice(revenue.thisMonthCents, revenue.currency)}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted">Succeeded ({days}d)</p>
              <p className="font-bold text-emerald-700">{revenue.succeededPaymentsCount}</p>
            </div>
            <div>
              <p className="text-xs text-muted">Failed ({days}d)</p>
              <p className="font-bold text-danger">{revenue.failedPaymentsCount}</p>
            </div>
          </div>
        </div>

        {/* Daily revenue chart */}
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
            Daily revenue ({days} days)
          </p>
          <div className="flex h-28 items-end gap-1 rounded-2xl bg-mist/60 p-3">
            {revenue.byDay.map((d) => {
              const pct =
                d.revenueCents > 0
                  ? Math.max(8, Math.round((d.revenueCents / maxDayRevenue) * 100))
                  : 3;
              return (
                <div
                  key={d.date}
                  className="flex h-full flex-1 items-end"
                  title={`${d.date}: ${formatPrice(d.revenueCents, revenue.currency)} (${d.paymentsCount} payments)`}
                >
                  <div
                    className={`w-full rounded-t-sm transition-all ${
                      d.revenueCents > 0 ? 'bg-brand hover:bg-brand-dark' : 'bg-line/70'
                    }`}
                    style={{ height: `${pct}%` }}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-1 flex justify-between text-[11px] text-muted">
            <span>{revenue.byDay[0]?.date ?? ''}</span>
            <span>{revenue.byDay[revenue.byDay.length - 1]?.date ?? ''}</span>
          </div>
        </div>

        {/* Revenue by plan */}
        {revenue.byPlan.length === 0 ? (
          <p className="text-sm text-muted">No subscription plans configured yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                  <th className="pb-2 pr-4 font-semibold">Plan</th>
                  <th className="pb-2 pr-4 font-semibold">Active subs</th>
                  <th className="pb-2 pr-4 font-semibold">Payments ({days}d)</th>
                  <th className="pb-2 text-right font-semibold">Revenue ({days}d)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {revenue.byPlan.map((p) => (
                  <tr key={p.planId}>
                    <td className="py-2.5 pr-4">
                      <span className="font-semibold text-ink">{p.planName}</span>
                      {!p.active && (
                        <span className="ml-2 rounded-full bg-mist px-2 py-0.5 text-[11px] text-muted">
                          Inactive
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4 text-muted">{p.activeSubscriptions}</td>
                    <td className="py-2.5 pr-4 text-muted">{p.paymentsCount}</td>
                    <td className="py-2.5 text-right font-semibold text-ink">
                      {formatPrice(p.revenueCents, revenue.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Class popularity */}
      <Card className="flex flex-col gap-4">
        <div>
          <h2 className="text-lg font-bold">Class popularity</h2>
          <p className="text-xs text-muted">
            Scheduled sessions, fill rate, waiting list demand, and attendance over the last {days}{' '}
            days.
          </p>
        </div>

        {classPopularity.length === 0 ? (
          <p className="text-sm text-muted">No class types have been created yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                  <th className="pb-2 pr-4 font-semibold">Class type</th>
                  <th className="pb-2 pr-4 font-semibold">Sessions</th>
                  <th className="pb-2 pr-4 font-semibold">Booked</th>
                  <th className="pb-2 pr-4 font-semibold">Waitlist</th>
                  <th className="pb-2 pr-4 font-semibold">Fill rate</th>
                  <th className="pb-2 font-semibold">Attendance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {classPopularity.map((c) => (
                  <tr key={c.classTypeId}>
                    <td className="py-2.5 pr-4">
                      <span className="font-semibold text-ink">{c.name}</span>
                      <span className="ml-2 text-xs text-muted">{c.durationMin} min</span>
                      {!c.active && (
                        <span className="ml-2 rounded-full bg-mist px-2 py-0.5 text-[11px] text-muted">
                          Inactive
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4 text-muted">{c.sessionsCount}</td>
                    <td className="py-2.5 pr-4 whitespace-nowrap text-ink">
                      {c.confirmedBookings}
                      <span className="text-xs text-muted"> / {c.totalCapacity}</span>
                    </td>
                    <td className="py-2.5 pr-4 text-muted">{c.waitlistedBookings}</td>
                    <td className="py-2.5 pr-4">
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-20 overflow-hidden rounded-full bg-mist">
                          <div
                            className="h-full rounded-full bg-brand"
                            style={{ width: `${Math.min(100, c.fillRatePct)}%` }}
                          />
                        </div>
                        <span className="text-xs font-semibold text-ink">{c.fillRatePct}%</span>
                      </div>
                    </td>
                    <td className="py-2.5 text-xs text-muted whitespace-nowrap">
                      {c.attendedCount} marked ({c.attendanceRatePct}%)
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Faulty lockers */}
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold">Faulty lockers</h2>
            <p className="text-xs text-muted">
              Lockers currently out of service and overall locker availability.
            </p>
          </div>
          <Link to="/lockers">
            <Button variant="soft">View locker grid</Button>
          </Link>
        </div>

        <div className="flex flex-wrap gap-2">
          {LOCKER_STATUSES.map((s) => (
            <span
              key={s}
              className="inline-flex items-center gap-1.5 rounded-full bg-mist px-3 py-1 text-xs font-semibold text-ink"
            >
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${LOCKER_DOT[s]}`} />
              {LOCKER_STATUS_LABEL[s]}: {lockerSummary[s]}
            </span>
          ))}
        </div>

        {faultyLockers.length === 0 ? (
          <p className="rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
            All lockers are operational. No faulty lockers reported.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                  <th className="pb-2 pr-4 font-semibold">Locker</th>
                  <th className="pb-2 pr-4 font-semibold">Reported at</th>
                  <th className="pb-2 pr-4 font-semibold">Reported by</th>
                  <th className="pb-2 font-semibold">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {faultyLockers.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2.5 pr-4">
                      <span className="rounded-full bg-danger-soft px-2.5 py-0.5 text-xs font-bold text-danger">
                        {l.code}
                      </span>
                    </td>
                    <td className="py-2.5 pr-4 whitespace-nowrap text-muted">
                      {formatDateTime(l.reportedAt)}
                    </td>
                    <td className="py-2.5 pr-4">
                      {l.reportedBy ? (
                        <div>
                          <p className="font-medium text-ink">{l.reportedBy.fullName}</p>
                          <p className="text-xs text-muted">{l.reportedBy.email}</p>
                        </div>
                      ) : (
                        <span className="text-xs text-muted">—</span>
                      )}
                    </td>
                    <td className="py-2.5 text-sm text-ink">{l.reason ?? 'No reason provided'}</td>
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
