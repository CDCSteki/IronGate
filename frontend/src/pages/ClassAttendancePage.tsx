import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/useAuth';
import { Alert } from '../components/Alert';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import {
  getSession,
  listSessionBookings,
  listSessionWaitlist,
  markAttendance,
} from '../lib/classes';
import { formatDateTime } from '../lib/subscriptions';

function formatSessionTime(startsAt: string, endsAt: string) {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  const dateStr = start.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const timeFmt: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };
  return `${dateStr} · ${start.toLocaleTimeString('en-GB', timeFmt)} – ${end.toLocaleTimeString('en-GB', timeFmt)}`;
}

const ATTENDANCE_OPEN_BEFORE_START_MS = 5 * 60 * 1000;

export default function ClassAttendancePage() {
  const { user } = useAuth();
  const { id } = useParams();
  const sessionId = Number(id);
  const validId = Number.isInteger(sessionId) && sessionId > 0;
  const queryClient = useQueryClient();
  const [nowMs, setNowMs] = useState(() => Date.now());

  const session = useQuery({
    queryKey: ['class-sessions', 'detail', sessionId],
    queryFn: () => getSession(sessionId),
    enabled: validId,
  });

  const participants = useQuery({
    queryKey: ['class-sessions', sessionId, 'bookings'],
    queryFn: () => listSessionBookings(sessionId),
    enabled: validId,
  });

  const waitlist = useQuery({
    queryKey: ['class-sessions', sessionId, 'waitlist'],
    queryFn: () => listSessionWaitlist(sessionId),
    enabled: validId,
  });

  const attendanceMutation = useMutation({
    mutationFn: ({ bookingId, attended }: { bookingId: number; attended: boolean }) =>
      markAttendance(sessionId, bookingId, attended),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['class-sessions', sessionId, 'bookings'] });
    },
  });

  const startsAtMs = session.data ? new Date(session.data.startsAt).getTime() : null;
  const attendanceOpensAtMs =
    startsAtMs !== null ? startsAtMs - ATTENDANCE_OPEN_BEFORE_START_MS : null;
  const attendanceWindowOpen = attendanceOpensAtMs !== null && nowMs >= attendanceOpensAtMs;

  useEffect(() => {
    if (attendanceOpensAtMs === null || attendanceWindowOpen) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, [attendanceOpensAtMs, attendanceWindowOpen]);

  if (!validId) {
    return (
      <div className="flex flex-col gap-4">
        <Alert>Invalid class session ID.</Alert>
        <div>
          <Link to="/classes/manage" className="text-sm font-semibold text-brand hover:underline">
            Back to manage classes
          </Link>
        </div>
      </div>
    );
  }

  const list = participants.data ?? [];
  const presentCount = list.filter((p) => p.attended === true).length;
  const absentCount = list.filter((p) => p.attended === false).length;
  const unmarkedCount = list.filter((p) => p.attended === null).length;
  const waitlistEntries = waitlist.data ?? [];
  const isCanceled = session.data?.status === 'CANCELED';
  const isAssignedInstructor =
    user?.role === 'INSTRUCTOR' && session.data?.instructorId === user.userId;
  const canMarkAttendance = isAssignedInstructor && !isCanceled && attendanceWindowOpen;
  const attendanceOpensLabel =
    attendanceOpensAtMs !== null ? formatDateTime(new Date(attendanceOpensAtMs).toISOString()) : '';

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            to="/classes/manage"
            className="text-sm font-semibold text-brand hover:text-brand-dark hover:underline"
          >
            ← Back to manage classes
          </Link>
          <h1 className="mt-2 text-2xl font-bold">Participants & attendance</h1>
          <p className="mt-1 text-sm text-muted">
            {user?.role === 'INSTRUCTOR'
              ? 'View enrolled members, check the waiting list, and mark attendance starting 5 minutes before the class.'
              : 'View enrolled members, waiting list, and attendance status.'}
          </p>
        </div>
      </div>

      {session.isLoading && <p className="text-muted">Loading session details...</p>}
      {session.error && <Alert>{session.error.message}</Alert>}

      {session.data && (
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold">{session.data.classType.name}</h2>
              <div className="mt-1.5 flex items-center gap-2">
                <Avatar
                  name={session.data.instructor.fullName}
                  avatarUrl={session.data.instructor.avatarUrl}
                  size="sm"
                />
                <p className="text-sm text-muted">
                  Instructor: {session.data.instructor.fullName}
                </p>
              </div>
              <p className="mt-2 text-sm font-medium">
                {formatSessionTime(session.data.startsAt, session.data.endsAt)}
              </p>
              {isCanceled && session.data.cancelReason && (
                <p className="mt-1 text-xs text-danger">
                  Cancel reason: {session.data.cancelReason}
                </p>
              )}
            </div>
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${isCanceled ? 'bg-danger-soft text-danger' : 'bg-brand-soft text-brand-dark'
                }`}
            >
              {isCanceled ? 'Canceled' : 'Scheduled'}
            </span>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-2xl bg-mist px-3.5 py-2.5">
              <p className="text-xs text-muted">Booked</p>
              <p className="text-lg font-bold">
                {list.length} / {session.data.capacity}
              </p>
            </div>
            <div className="rounded-2xl bg-brand-soft/60 px-3.5 py-2.5">
              <p className="text-xs text-brand-dark">Present</p>
              <p className="text-lg font-bold text-brand-dark">{presentCount}</p>
            </div>
            <div className="rounded-2xl bg-danger-soft/70 px-3.5 py-2.5">
              <p className="text-xs text-danger">Absent</p>
              <p className="text-lg font-bold text-danger">{absentCount}</p>
            </div>
            <div className="rounded-2xl bg-mist px-3.5 py-2.5">
              <p className="text-xs text-muted">Unmarked</p>
              <p className="text-lg font-bold">{unmarkedCount}</p>
            </div>
            <div className="rounded-2xl bg-honey/20 px-3.5 py-2.5">
              <p className="text-xs text-ink">Waiting list</p>
              <p className="text-lg font-bold text-ink">{waitlistEntries.length}</p>
            </div>
          </div>
        </Card>
      )}

      {attendanceMutation.error && <Alert>{attendanceMutation.error.message}</Alert>}
      {participants.error && <Alert>{participants.error.message}</Alert>}

      {isAssignedInstructor && !isCanceled && !attendanceWindowOpen && attendanceOpensLabel && (
        <div className="rounded-2xl bg-mist px-4 py-3 text-sm text-ink ring-1 ring-line">
          Attendance marking opens 5 minutes before the class starts ({attendanceOpensLabel}).
        </div>
      )}

      <Card>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold">Confirmed participants ({list.length})</h2>
        </div>

        {participants.isLoading && <p className="mt-4 text-sm text-muted">Loading participants...</p>}

        {!participants.isLoading && !participants.error && list.length === 0 && (
          <p className="mt-4 text-sm text-muted">No confirmed bookings for this session yet.</p>
        )}

        {list.length > 0 && (
          <div className="mt-4 divide-y divide-line">
            {list.map((p) => {
              const busy =
                attendanceMutation.isPending && attendanceMutation.variables?.bookingId === p.id;
              return (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
                >
                  <div className="flex items-center gap-3">
                    <Avatar name={p.user.fullName} avatarUrl={p.user.avatarUrl} size="md" />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-ink">{p.user.fullName}</p>
                        {p.promotedAt && (
                          <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-dark">
                            Promoted
                          </span>
                        )}
                        {p.attended === true && (
                          <span className="rounded-full bg-brand px-2 py-0.5 text-xs font-semibold text-white">
                            Present
                          </span>
                        )}
                        {p.attended === false && (
                          <span className="rounded-full bg-danger-soft px-2 py-0.5 text-xs font-semibold text-danger">
                            Absent
                          </span>
                        )}
                        {p.attended === null && (
                          <span className="rounded-full bg-line px-2 py-0.5 text-xs font-semibold text-muted">
                            Unmarked
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-muted">
                        {p.user.email} · Booked {formatDateTime(p.createdAt)}
                      </p>
                    </div>
                  </div>

                  {isAssignedInstructor && (
                    <div className="flex gap-2">
                      <Button
                        variant={p.attended === true ? 'primary' : 'soft'}
                        disabled={!canMarkAttendance || busy || p.attended === true}
                        onClick={() =>
                          attendanceMutation.mutate({ bookingId: p.id, attended: true })
                        }
                      >
                        Present
                      </Button>
                      <Button
                        variant={p.attended === false ? 'danger' : 'ghost'}
                        disabled={!canMarkAttendance || busy || p.attended === false}
                        onClick={() =>
                          attendanceMutation.mutate({ bookingId: p.id, attended: false })
                        }
                      >
                        Absent
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card>
        <h2 className="text-lg font-bold">Waiting list ({waitlistEntries.length})</h2>
        {waitlist.isLoading && <p className="mt-4 text-sm text-muted">Loading waiting list...</p>}
        {waitlist.error && <Alert>{waitlist.error.message}</Alert>}

        {!waitlist.isLoading && !waitlist.error && waitlistEntries.length === 0 && (
          <p className="mt-4 text-sm text-muted">No members are currently on the waiting list.</p>
        )}

        {waitlistEntries.length > 0 && (
          <div className="mt-4 divide-y divide-line">
            {waitlistEntries.map((w) => (
              <div
                key={w.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0"
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-honey/30 text-xs font-bold text-ink">
                    #{w.position}
                  </span>
                  <Avatar name={w.user.fullName} avatarUrl={w.user.avatarUrl} size="sm" />
                  <div>
                    <p className="font-semibold text-ink">{w.user.fullName}</p>
                    <p className="text-xs text-muted">{w.user.email}</p>
                  </div>
                </div>
                <p className="text-xs text-muted">Joined {formatDateTime(w.createdAt)}</p>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
