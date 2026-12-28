import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Alert } from '../components/Alert';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { getInstructorDashboard } from '../lib/dashboards';
import { formatDateTime } from '../lib/subscriptions';

const PERIOD_OPTIONS = [7, 30, 90] as const;
const REFRESH_MS = 60_000;

function formatTimeRange(startsAt: string, endsAt: string) {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  const datePart = start.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  });
  const startTime = start.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const endTime = end.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${datePart}, ${startTime}–${endTime}`;
}

export default function InstructorDashboardPage() {
  const [days, setDays] = useState<(typeof PERIOD_OPTIONS)[number]>(30);
  const [weekdayMetric, setWeekdayMetric] = useState<'sessionsCount' | 'confirmedBookings'>(
    'confirmedBookings',
  );

  const dashboard = useQuery({
    queryKey: ['dashboard', 'instructor', days],
    queryFn: () => getInstructorDashboard(days),
    refetchInterval: REFRESH_MS,
  });

  if (dashboard.isPending) {
    return <p className="text-sm text-muted">Loading instructor dashboard…</p>;
  }

  if (dashboard.error) {
    return <Alert>{dashboard.error.message}</Alert>;
  }

  const { instructor, summary, upcomingSessions, recentSessions, byClassType, byWeekday } =
    dashboard.data;

  const nextSession = upcomingSessions[0] ?? null;

  const maxWeekdayValue = Math.max(
    1,
    ...byWeekday.map((d) =>
      weekdayMetric === 'confirmedBookings' ? d.confirmedBookings : d.sessionsCount,
    ),
  );

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <Link to="/profile" title="Edit profile photo">
            <Avatar name={instructor.fullName} avatarUrl={instructor.avatarUrl} size="lg" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold">Welcome back, {instructor.fullName}</h1>
            <p className="mt-1 text-sm text-muted">
              Your teaching schedule, class fill rates, and attendance stats for the last {days} days.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-white p-1 ring-1 ring-line">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => setDays(opt)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  days === opt ? 'bg-brand text-white' : 'text-muted hover:text-ink'
                }`}
              >
                {opt} days
              </button>
            ))}
          </div>
          <Link to="/classes/manage">
            <Button variant="primary">Manage classes</Button>
          </Link>
        </div>
      </div>

      {/* Actionable banner for unmarked attendance */}
      {summary.unmarkedPastSessionsCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-honey/20 px-4 py-3 text-sm text-ink ring-1 ring-honey/50">
          <p>
            <span className="font-semibold">
              {summary.unmarkedPastSessionsCount}{' '}
              {summary.unmarkedPastSessionsCount === 1 ? 'past session has' : 'past sessions have'}{' '}
              unmarked attendance
            </span>{' '}
            ({summary.unmarkedCountInPeriod} participant
            {summary.unmarkedCountInPeriod === 1 ? '' : 's'} remaining in the last {days} days).
          </p>
          <a
            href="#recent-sessions"
            className="text-xs font-semibold text-brand-dark underline underline-offset-2 hover:text-brand"
          >
            Review recent sessions
          </a>
        </div>
      )}

      {/* KPI summary */}
      <section aria-label="Instructor summary" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Upcoming sessions
          </p>
          <p className="mt-2 text-3xl font-bold text-ink">{summary.upcomingSessionsCount}</p>
          <p className="mt-1 text-xs text-muted">
            {summary.sessionsTodayCount > 0
              ? `${summary.sessionsTodayCount} scheduled today`
              : 'None scheduled today'}
            {summary.waitlistedCountUpcoming > 0
              ? ` · ${summary.waitlistedCountUpcoming} waitlisted`
              : ''}
          </p>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Sessions taught ({days}d)
          </p>
          <p className="mt-2 text-3xl font-bold text-ink">{summary.sessionsTaughtInPeriod}</p>
          <p className="mt-1 text-xs text-muted">
            {summary.totalHoursTaughtInPeriod} h taught · {summary.sessionsTaughtAllTime} all-time
          </p>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Average fill rate ({days}d)
          </p>
          <p className="mt-2 text-3xl font-bold text-ink">{summary.avgFillRatePct}%</p>
          <p className="mt-1 text-xs text-muted">
            {summary.totalConfirmedInPeriod} bookings · {summary.uniqueMembersInPeriod} unique
            members
          </p>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Attendance rate ({days}d)
          </p>
          <p className="mt-2 text-3xl font-bold text-ink">
            {summary.attendanceRatePct !== null ? `${summary.attendanceRatePct}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-muted">
            {summary.attendedCountInPeriod} present · {summary.absentCountInPeriod} absent
            {summary.canceledSessionsInPeriod > 0
              ? ` · ${summary.canceledSessionsInPeriod} canceled`
              : ''}
          </p>
        </Card>
      </section>

      {/* Next session highlight */}
      {nextSession && (
        <Card className="flex flex-wrap items-center justify-between gap-4 border-l-4 border-brand">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-dark">
              Next scheduled class
            </p>
            <h2 className="mt-1 text-lg font-bold text-ink">{nextSession.classType.name}</h2>
            <p className="mt-0.5 text-sm text-muted">
              {formatTimeRange(nextSession.startsAt, nextSession.endsAt)} ·{' '}
              {nextSession.confirmedCount}/{nextSession.capacity} booked ({nextSession.fillRatePct}
              %)
              {nextSession.waitlistedCount > 0 && (
                <span className="ml-2 rounded-full bg-honey/30 px-2 py-0.5 text-xs font-semibold text-ink">
                  +{nextSession.waitlistedCount} waitlisted
                </span>
              )}
            </p>
          </div>
          <Link to={`/classes/sessions/${nextSession.id}/attendance`}>
            <Button variant="soft">Open participant list</Button>
          </Link>
        </Card>
      )}

      {/* Upcoming sessions */}
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold">Upcoming sessions</h2>
            <p className="text-xs text-muted">
              Your next {upcomingSessions.length} scheduled{' '}
              {upcomingSessions.length === 1 ? 'class' : 'classes'}.
            </p>
          </div>
          <Link to="/classes">
            <Button variant="ghost">View full calendar</Button>
          </Link>
        </div>

        {upcomingSessions.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-mist/70 p-4">
            <p className="text-sm text-muted">You have no upcoming sessions scheduled.</p>
            <Link to="/classes/manage">
              <Button variant="soft">Schedule a session</Button>
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                  <th className="py-2 pr-4">Class</th>
                  <th className="py-2 pr-4">Date &amp; time</th>
                  <th className="py-2 pr-4">Bookings</th>
                  <th className="py-2 pr-4">Waitlist</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {upcomingSessions.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-ink">{s.classType.name}</p>
                      <p className="text-xs text-muted">{s.classType.durationMin} min</p>
                    </td>
                    <td className="py-3 pr-4 text-ink">
                      {formatTimeRange(s.startsAt, s.endsAt)}
                    </td>
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-ink">
                          {s.confirmedCount}/{s.capacity}
                        </span>
                        <div className="h-2 w-20 overflow-hidden rounded-full bg-mist">
                          <div
                            className={`h-full rounded-full ${
                              s.fillRatePct >= 90 ? 'bg-honey' : 'bg-brand'
                            }`}
                            style={{ width: `${Math.min(100, s.fillRatePct)}%` }}
                          />
                        </div>
                        <span className="text-xs text-muted">{s.fillRatePct}%</span>
                      </div>
                    </td>
                    <td className="py-3 pr-4">
                      {s.waitlistedCount > 0 ? (
                        <span className="rounded-full bg-honey/30 px-2.5 py-0.5 text-xs font-semibold text-ink">
                          {s.waitlistedCount} waiting
                        </span>
                      ) : (
                        <span className="text-xs text-muted">—</span>
                      )}
                    </td>
                    <td className="py-3 text-right">
                      <Link to={`/classes/sessions/${s.id}/attendance`}>
                        <Button variant="soft">Participants</Button>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Teaching load by weekday + Class type performance */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Weekly teaching load */}
        <Card className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold">Teaching load by weekday</h2>
              <p className="text-xs text-muted">
                Distribution across the last {days} days (completed sessions).
              </p>
            </div>
            <div className="inline-flex rounded-xl bg-mist p-1">
              <button
                type="button"
                onClick={() => setWeekdayMetric('confirmedBookings')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                  weekdayMetric === 'confirmedBookings'
                    ? 'bg-white text-ink shadow-xs'
                    : 'text-muted hover:text-ink'
                }`}
              >
                Bookings
              </button>
              <button
                type="button"
                onClick={() => setWeekdayMetric('sessionsCount')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
                  weekdayMetric === 'sessionsCount'
                    ? 'bg-white text-ink shadow-xs'
                    : 'text-muted hover:text-ink'
                }`}
              >
                Sessions
              </button>
            </div>
          </div>

          <div className="flex h-44 items-end gap-3 pt-4">
            {byWeekday.map((day) => {
              const value =
                weekdayMetric === 'confirmedBookings'
                  ? day.confirmedBookings
                  : day.sessionsCount;
              const pct =
                value > 0 ? Math.max(8, Math.round((value / maxWeekdayValue) * 100)) : 2;
              return (
                <div
                  key={day.dayIndex}
                  className="flex flex-1 flex-col items-center gap-1.5"
                  title={`${day.label}: ${day.sessionsCount} sessions, ${day.confirmedBookings} bookings`}
                >
                  <span className="text-xs font-medium text-muted">
                    {value > 0 ? value : ''}
                  </span>
                  <div className="flex h-32 w-full items-end">
                    <div
                      className={`w-full rounded-t-lg transition-all ${
                        value === 0 ? 'bg-line/70' : 'bg-brand hover:bg-brand-dark'
                      }`}
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <span className="text-xs font-medium text-muted">{day.label}</span>
                </div>
              );
            })}
          </div>
        </Card>

        {/* Breakdown by class type */}
        <Card className="flex flex-col gap-4">
          <div>
            <h2 className="text-lg font-bold">Performance by class type</h2>
            <p className="text-xs text-muted">
              Fill and attendance rates for classes you taught in the last {days} days.
            </p>
          </div>

          {byClassType.length === 0 ? (
            <p className="text-sm text-muted">No completed sessions in the last {days} days.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                    <th className="py-2 pr-3">Class</th>
                    <th className="py-2 pr-3">Sessions</th>
                    <th className="py-2 pr-3">Fill rate</th>
                    <th className="py-2">Attendance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {byClassType.map((ct) => (
                    <tr key={ct.classTypeId}>
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-ink">{ct.name}</p>
                        <p className="text-xs text-muted">
                          {ct.confirmedBookings}/{ct.totalCapacity} spots
                        </p>
                      </td>
                      <td className="py-2.5 pr-3 font-medium text-ink">{ct.sessionsCount}</td>
                      <td className="py-2.5 pr-3">
                        <span className="font-semibold text-ink">{ct.fillRatePct}%</span>
                      </td>
                      <td className="py-2.5">
                        {ct.attendanceRatePct !== null ? (
                          <span className="font-semibold text-emerald-700">
                            {ct.attendanceRatePct}%
                          </span>
                        ) : (
                          <span className="text-xs text-muted">Not marked</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {/* Recent sessions */}
      <Card id="recent-sessions" className="flex flex-col gap-4">
        <div>
          <h2 className="text-lg font-bold">Recent sessions ({days} days)</h2>
          <p className="text-xs text-muted">
            Past sessions with attendance progress. Open any scheduled session to mark or update
            attendance.
          </p>
        </div>

        {recentSessions.length === 0 ? (
          <p className="text-sm text-muted">No past sessions recorded in the last {days} days.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                  <th className="py-2 pr-4">Class</th>
                  <th className="py-2 pr-4">Started</th>
                  <th className="py-2 pr-4">Booked</th>
                  <th className="py-2 pr-4">Attendance</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {recentSessions.map((s) => (
                  <tr key={s.id}>
                    <td className="py-3 pr-4">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-ink">{s.classType.name}</span>
                        {s.status === 'CANCELED' && (
                          <span className="rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger">
                            Canceled
                          </span>
                        )}
                      </div>
                      {s.status === 'CANCELED' && s.cancelReason && (
                        <p className="mt-0.5 text-xs text-muted">Reason: {s.cancelReason}</p>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-ink">{formatDateTime(s.startsAt)}</td>
                    <td className="py-3 pr-4 text-ink">
                      {s.confirmedCount}/{s.capacity}{' '}
                      <span className="text-xs text-muted">({s.fillRatePct}%)</span>
                    </td>
                    <td className="py-3 pr-4">
                      {s.status === 'CANCELED' ? (
                        <span className="text-xs text-muted">—</span>
                      ) : s.confirmedCount === 0 ? (
                        <span className="text-xs text-muted">No participants</span>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="font-semibold text-emerald-700">
                            {s.attendedCount} present
                          </span>
                          <span className="text-muted">·</span>
                          <span className="text-muted">{s.absentCount} absent</span>
                          {s.unmarkedCount > 0 && (
                            <span className="rounded-full bg-honey/30 px-2 py-0.5 font-semibold text-ink">
                              {s.unmarkedCount} unmarked
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="py-3 text-right">
                      {s.status === 'SCHEDULED' ? (
                        <Link to={`/classes/sessions/${s.id}/attendance`}>
                          <Button variant={s.unmarkedCount > 0 ? 'primary' : 'soft'}>
                            {s.unmarkedCount > 0 ? 'Mark attendance' : 'Attendance'}
                          </Button>
                        </Link>
                      ) : (
                        <span className="text-xs text-muted">—</span>
                      )}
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
