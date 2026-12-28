import { useId, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/useAuth';
import { Alert } from '../components/Alert';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useAutoDismiss } from '../hooks/useAutoDismiss';
import {
  bookSession,
  cancelBooking,
  joinWaitlist,
  listActiveClassTypes,
  listMyBookings,
  listSessions,
} from '../lib/classes';
import type { ClassBooking, ClassSession } from '../lib/classes';
import { listMySubscriptions } from '../lib/subscriptions';

function startOfWeekMonday(base: Date): Date {
  const d = new Date(base);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay(); // 0 = Sun, 1 = Mon, ...
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function localDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatWeekRange(start: Date, end: Date): string {
  const fmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
  const year = end.getFullYear();
  return `${fmt.format(start)} – ${fmt.format(end)}, ${year}`;
}

function formatDayHeading(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  }).format(date);
}

function formatTimeRange(startsAt: string, endsAt: string): string {
  const fmt: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };
  const s = new Date(startsAt).toLocaleTimeString('en-GB', fmt);
  const e = new Date(endsAt).toLocaleTimeString('en-GB', fmt);
  return `${s} – ${e}`;
}

export default function ClassesCalendarPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const typeFilterId = useId();

  const isMember = user?.role === 'MEMBER';
  const isStaff =
    user?.role === 'INSTRUCTOR' || user?.role === 'MANAGER' || user?.role === 'ADMIN';

  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedTypeId, setSelectedTypeId] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  useAutoDismiss(notice, () => setNotice(null), 5000);
  const [confirmCancel, setConfirmCancel] = useState<ClassBooking | null>(null);

  const weekStart = useMemo(() => {
    const monday = startOfWeekMonday(new Date());
    return addDays(monday, weekOffset * 7);
  }, [weekOffset]);

  const weekEnd = useMemo(() => {
    const sunday = addDays(weekStart, 6);
    sunday.setHours(23, 59, 59, 999);
    return sunday;
  }, [weekStart]);

  const classTypes = useQuery({
    queryKey: ['class-types', 'active'],
    queryFn: listActiveClassTypes,
  });

  const sessions = useQuery({
    queryKey: ['class-sessions', 'calendar', weekStart.toISOString(), selectedTypeId],
    queryFn: () =>
      listSessions({
        from: weekStart.toISOString(),
        to: weekEnd.toISOString(),
        ...(selectedTypeId ? { classTypeId: Number(selectedTypeId) } : {}),
      }),
  });

  const myBookings = useQuery({
    queryKey: ['class-bookings', 'mine', 'upcoming'],
    queryFn: () => listMyBookings(true),
    enabled: isMember,
  });

  const mySubs = useQuery({
    queryKey: ['subscriptions', 'me'],
    queryFn: listMySubscriptions,
    enabled: isMember,
  });

  const activeSub = mySubs.data?.find((s) => s.status === 'ACTIVE');
  const hasClassAccess = Boolean(activeSub?.plan.includesClasses);

  const bookingBySession = useMemo(() => {
    const map = new Map<number, ClassBooking>();
    for (const b of myBookings.data ?? []) {
      if (b.status === 'CONFIRMED' || b.status === 'WAITLISTED') {
        map.set(b.sessionId, b);
      }
    }
    return map;
  }, [myBookings.data]);

  const bookMutation = useMutation({
    mutationFn: (sessionId: number) => bookSession(sessionId),
    onSuccess: (booking) => {
      setNotice(`Booked your spot for ${booking.session.classType.name}.`);
      queryClient.invalidateQueries({ queryKey: ['class-sessions'] });
      queryClient.invalidateQueries({ queryKey: ['class-bookings'] });
    },
  });

  const waitlistMutation = useMutation({
    mutationFn: (sessionId: number) => joinWaitlist(sessionId),
    onSuccess: (booking) => {
      setNotice(
        `Joined the waiting list for ${booking.session.classType.name} (position #${booking.waitlistPosition}).`,
      );
      queryClient.invalidateQueries({ queryKey: ['class-sessions'] });
      queryClient.invalidateQueries({ queryKey: ['class-bookings'] });
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (bookingId: number) => cancelBooking(bookingId),
    onSuccess: (res) => {
      const name = res.booking.session.classType.name;
      setNotice(
        res.waitlistPromoted
          ? `Canceled ${name}. The next member on the waiting list was promoted.`
          : `Canceled your reservation for ${name}.`,
      );
      setConfirmCancel(null);
      queryClient.invalidateQueries({ queryKey: ['class-sessions'] });
      queryClient.invalidateQueries({ queryKey: ['class-bookings'] });
    },
  });

  const actionError =
    bookMutation.error?.message ||
    waitlistMutation.error?.message ||
    cancelMutation.error?.message;

  const busySessionId = bookMutation.isPending
    ? bookMutation.variables
    : waitlistMutation.isPending
      ? waitlistMutation.variables
      : null;

  const daysWithSessions = useMemo(() => {
    const grouped = new Map<string, ClassSession[]>();
    for (const s of sessions.data ?? []) {
      const key = localDateKey(new Date(s.startsAt));
      const list = grouped.get(key) ?? [];
      list.push(s);
      grouped.set(key, list);
    }

    const result: { date: Date; key: string; items: ClassSession[] }[] = [];
    for (let i = 0; i < 7; i++) {
      const date = addDays(weekStart, i);
      const key = localDateKey(date);
      const items = grouped.get(key) ?? [];
      if (items.length > 0) {
        result.push({ date, key, items });
      }
    }
    return result;
  }, [sessions.data, weekStart]);

  const todayKey = localDateKey(new Date());
  const nowMs = sessions.dataUpdatedAt;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Class calendar</h1>
          <p className="mt-1 text-sm text-muted">
            Browse weekly group classes, reserve a spot, or join the waiting list.
          </p>
        </div>

        <div className="flex gap-2">
          {isMember && (
            <Link
              to="/bookings"
              className="inline-flex items-center justify-center rounded-xl bg-brand-soft px-4 py-2.5 text-sm font-semibold text-brand-dark transition-colors hover:brightness-95"
            >
              My bookings
            </Link>
          )}
          {isStaff && (
            <Link
              to="/classes/manage"
              className="inline-flex items-center justify-center rounded-xl bg-brand-soft px-4 py-2.5 text-sm font-semibold text-brand-dark transition-colors hover:brightness-95"
            >
              Manage classes
            </Link>
          )}
        </div>
      </div>

      {isMember && !mySubs.isLoading && !hasClassAccess && (
        <Card className="border border-honey/60 bg-honey/10">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-ink">
                {activeSub
                  ? 'Your current plan does not include group classes'
                  : 'An active subscription is required to book classes'}
              </p>
              <p className="mt-0.5 text-sm text-muted">
                You can still browse the schedule, and subscribe or switch plans anytime.
              </p>
            </div>
            <Link
              to="/subscription"
              className="inline-flex items-center justify-center rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand-dark"
            >
              View subscription
            </Link>
          </div>
        </Card>
      )}

      <Card>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">
              Week of {formatWeekRange(weekStart, weekEnd)}
            </span>
            <div className="flex flex-wrap gap-2">
              <Button variant="soft" onClick={() => setWeekOffset((w) => w - 1)}>
                Previous week
              </Button>
              <Button
                variant={weekOffset === 0 ? 'primary' : 'ghost'}
                onClick={() => setWeekOffset(0)}
              >
                This week
              </Button>
              <Button variant="soft" onClick={() => setWeekOffset((w) => w + 1)}>
                Next week
              </Button>
            </div>
          </div>

          <div className="flex min-w-[200px] flex-col gap-1.5">
            <label htmlFor={typeFilterId} className="text-sm font-medium">
              Filter by class type
            </label>
            <select
              id={typeFilterId}
              value={selectedTypeId}
              onChange={(e) => setSelectedTypeId(e.target.value)}
              className="rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm focus-visible:border-brand"
            >
              <option value="">All class types</option>
              {(classTypes.data ?? []).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </Card>

      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl bg-brand-soft px-4 py-3 text-sm font-medium text-brand-dark"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {actionError && <Alert>{actionError}</Alert>}
      {sessions.error && <Alert>{sessions.error.message}</Alert>}
      {sessions.isLoading && <p className="text-muted">Loading class schedule...</p>}

      {!sessions.isLoading && !sessions.error && daysWithSessions.length === 0 && (
        <Card className="text-center">
          <p className="font-semibold">No classes scheduled this week</p>
          <p className="mt-1 text-sm text-muted">
            {selectedTypeId
              ? 'Try selecting all class types or checking the next week.'
              : 'Check the next week for upcoming sessions.'}
          </p>
          <div className="mt-4 flex justify-center gap-2">
            {selectedTypeId && (
              <Button variant="soft" onClick={() => setSelectedTypeId('')}>
                Show all types
              </Button>
            )}
            <Button onClick={() => setWeekOffset((w) => w + 1)}>Next week</Button>
          </div>
        </Card>
      )}

      <div className="flex flex-col gap-6">
        {daysWithSessions.map(({ date, key, items }) => (
          <section key={key} className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold">{formatDayHeading(date)}</h2>
              {key === todayKey && (
                <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-dark">
                  Today
                </span>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              {items.map((s) => {
                const booked = s._count?.bookings ?? 0;
                const spotsLeft = Math.max(0, s.capacity - booked);
                const isFull = spotsLeft === 0;
                const isPast = new Date(s.startsAt).getTime() <= nowMs;
                const myBooking = bookingBySession.get(s.id);
                const canViewRoster =
                  user?.role === 'ADMIN' ||
                  user?.role === 'MANAGER' ||
                  (user?.role === 'INSTRUCTOR' && s.instructorId === user.userId);

                return (
                  <Card key={s.id} className={isPast ? 'opacity-75' : ''}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-lg font-bold">{s.classType.name}</h3>
                        <div className="mt-1.5 flex items-center gap-2">
                          <Avatar
                            name={s.instructor.fullName}
                            avatarUrl={s.instructor.avatarUrl}
                            size="sm"
                          />
                          <p className="text-sm text-muted">{s.instructor.fullName}</p>
                        </div>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          isPast
                            ? 'bg-line text-muted'
                            : isFull
                              ? 'bg-honey/30 text-ink'
                              : 'bg-brand-soft text-brand-dark'
                        }`}
                      >
                        {isPast
                          ? 'Started'
                          : isFull
                            ? 'Full'
                            : `${spotsLeft} ${spotsLeft === 1 ? 'spot' : 'spots'} left`}
                      </span>
                    </div>

                    <p className="mt-3 text-sm font-medium">
                      {formatTimeRange(s.startsAt, s.endsAt)} · {s.classType.durationMin} min
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      {booked} / {s.capacity} booked
                    </p>

                    <div className="mt-4 flex flex-wrap items-center gap-2">
                      {isMember && myBooking?.status === 'CONFIRMED' && (
                        <>
                          <span className="rounded-full bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-dark">
                            {myBooking.promotedAt ? 'Booked (promoted)' : 'Booked'}
                          </span>
                          {!isPast && (
                            <Button
                              variant="ghost"
                              onClick={() => {
                                cancelMutation.reset();
                                setConfirmCancel(myBooking);
                              }}
                            >
                              Cancel booking
                            </Button>
                          )}
                        </>
                      )}

                      {isMember && myBooking?.status === 'WAITLISTED' && (
                        <>
                          <span className="rounded-full bg-honey/30 px-3 py-1 text-xs font-semibold text-ink">
                            Waitlisted
                            {myBooking.waitlistPosition ? ` #${myBooking.waitlistPosition}` : ''}
                          </span>
                          {!isPast && (
                            <Button
                              variant="ghost"
                              onClick={() => {
                                cancelMutation.reset();
                                setConfirmCancel(myBooking);
                              }}
                            >
                              Leave waiting list
                            </Button>
                          )}
                        </>
                      )}

                      {isMember && !myBooking && !isPast && !isFull && (
                        <Button
                          disabled={!hasClassAccess || busySessionId === s.id}
                          onClick={() => {
                            setNotice(null);
                            bookMutation.reset();
                            waitlistMutation.reset();
                            bookMutation.mutate(s.id);
                          }}
                        >
                          {busySessionId === s.id ? 'Booking...' : 'Book spot'}
                        </Button>
                      )}

                      {isMember && !myBooking && !isPast && isFull && (
                        <Button
                          variant="soft"
                          disabled={!hasClassAccess || busySessionId === s.id}
                          onClick={() => {
                            setNotice(null);
                            bookMutation.reset();
                            waitlistMutation.reset();
                            waitlistMutation.mutate(s.id);
                          }}
                        >
                          {busySessionId === s.id ? 'Joining...' : 'Join waiting list'}
                        </Button>
                      )}

                      {canViewRoster && (
                        <Link
                          to={`/classes/sessions/${s.id}/attendance`}
                          className="inline-flex items-center justify-center rounded-xl bg-brand-soft px-3.5 py-2 text-sm font-semibold text-brand-dark transition-colors hover:brightness-95"
                        >
                          Participants & attendance
                        </Link>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      <ConfirmDialog
        open={confirmCancel !== null}
        title={
          confirmCancel?.status === 'WAITLISTED'
            ? 'Leave waiting list?'
            : 'Cancel class booking?'
        }
        confirmLabel={
          confirmCancel?.status === 'WAITLISTED' ? 'Leave waiting list' : 'Cancel booking'
        }
        danger
        busy={cancelMutation.isPending}
        onConfirm={() => confirmCancel && cancelMutation.mutate(confirmCancel.id)}
        onClose={() => setConfirmCancel(null)}
      >
        {confirmCancel && (
          <p>
            {confirmCancel.status === 'WAITLISTED'
              ? `You will be removed from the waiting list for ${confirmCancel.session.classType.name}.`
              : `Your spot for ${confirmCancel.session.classType.name} will be released. Confirmed bookings must be canceled before the cancellation deadline.`}
          </p>
        )}
      </ConfirmDialog>
    </div>
  );
}
