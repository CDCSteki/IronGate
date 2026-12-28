import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert } from '../components/Alert';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useAutoDismiss } from '../hooks/useAutoDismiss';
import { cancelBooking, listMyBookings } from '../lib/classes';
import type { ClassBooking } from '../lib/classes';

function formatSessionDateTime(startsAt: string, endsAt: string): string {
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

export default function MyBookingsPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<'upcoming' | 'all'>('upcoming');
  const [notice, setNotice] = useState<string | null>(null);
  useAutoDismiss(notice, () => setNotice(null), 5000);
  const [confirmCancel, setConfirmCancel] = useState<ClassBooking | null>(null);

  const bookings = useQuery({
    queryKey: ['class-bookings', 'mine', tab],
    queryFn: () => listMyBookings(tab === 'upcoming'),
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
      queryClient.invalidateQueries({ queryKey: ['class-bookings'] });
      queryClient.invalidateQueries({ queryKey: ['class-sessions'] });
    },
  });

  const nowMs = bookings.dataUpdatedAt;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">My bookings</h1>
          <p className="mt-1 text-sm text-muted">
            View your upcoming classes, waiting list positions, and attendance history.
          </p>
        </div>

        <Link
          to="/classes"
          className="inline-flex items-center justify-center rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-dark"
        >
          Browse class calendar
        </Link>
      </div>

      <div className="flex gap-2">
        <Button
          variant={tab === 'upcoming' ? 'primary' : 'soft'}
          onClick={() => setTab('upcoming')}
        >
          Upcoming
        </Button>
        <Button variant={tab === 'all' ? 'primary' : 'soft'} onClick={() => setTab('all')}>
          All history
        </Button>
      </div>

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

      {cancelMutation.error && <Alert>{cancelMutation.error.message}</Alert>}
      {bookings.error && <Alert>{bookings.error.message}</Alert>}
      {bookings.isLoading && <p className="text-muted">Loading bookings...</p>}

      {!bookings.isLoading && !bookings.error && bookings.data?.length === 0 && (
        <Card className="text-center">
          <p className="font-semibold">
            {tab === 'upcoming' ? 'No upcoming bookings' : 'No class bookings yet'}
          </p>
          <p className="mt-1 text-sm text-muted">
            {tab === 'upcoming'
              ? 'Explore the class calendar to book a spot or join a waiting list.'
              : 'Your confirmed, waitlisted, and past class bookings will appear here.'}
          </p>
          <Link
            to="/classes"
            className="mt-4 inline-flex items-center justify-center rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-dark"
          >
            Open class calendar
          </Link>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {bookings.data?.map((b) => {
          const isSessionCanceled = b.session.status === 'CANCELED';
          const isPast = new Date(b.session.startsAt).getTime() <= nowMs;
          const canCancel =
            !isSessionCanceled &&
            !isPast &&
            (b.status === 'CONFIRMED' || b.status === 'WAITLISTED');

          return (
            <Card
              key={b.id}
              className={b.status === 'CANCELED' || isSessionCanceled ? 'opacity-75' : ''}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold">{b.session.classType.name}</h2>
                  <div className="mt-1.5 flex items-center gap-2">
                    <Avatar
                      name={b.session.instructor.fullName}
                      avatarUrl={b.session.instructor.avatarUrl}
                      size="sm"
                    />
                    <p className="text-sm text-muted">{b.session.instructor.fullName}</p>
                  </div>
                </div>

                <div className="flex flex-wrap justify-end gap-1.5">
                  {b.status === 'CONFIRMED' && (
                    <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-dark">
                      Confirmed
                    </span>
                  )}
                  {b.status === 'WAITLISTED' && (
                    <span className="rounded-full bg-honey/30 px-2.5 py-0.5 text-xs font-semibold text-ink">
                      Waitlisted{b.waitlistPosition ? ` #${b.waitlistPosition}` : ''}
                    </span>
                  )}
                  {b.status === 'CANCELED' && (
                    <span className="rounded-full bg-danger-soft px-2.5 py-0.5 text-xs font-semibold text-danger">
                      Canceled
                    </span>
                  )}
                  {b.attended === true && (
                    <span className="rounded-full bg-brand px-2.5 py-0.5 text-xs font-semibold text-white">
                      Attended
                    </span>
                  )}
                  {b.attended === false && (
                    <span className="rounded-full bg-danger-soft px-2.5 py-0.5 text-xs font-semibold text-danger">
                      Absent
                    </span>
                  )}
                </div>
              </div>

              <p className="mt-3 text-sm font-medium">
                {formatSessionDateTime(b.session.startsAt, b.session.endsAt)}
              </p>

              {b.promotedAt && b.status === 'CONFIRMED' && (
                <p className="mt-1 text-xs font-medium text-brand-dark">
                  Promoted from waiting list
                </p>
              )}

              {isSessionCanceled && (
                <p className="mt-1 text-xs text-danger">
                  Session canceled by instructor
                  {b.session.cancelReason ? `: ${b.session.cancelReason}` : '.'}
                </p>
              )}

              {canCancel && (
                <div className="mt-4">
                  <Button
                    variant="ghost"
                    onClick={() => {
                      setNotice(null);
                      cancelMutation.reset();
                      setConfirmCancel(b);
                    }}
                  >
                    {b.status === 'WAITLISTED' ? 'Leave waiting list' : 'Cancel booking'}
                  </Button>
                </div>
              )}
            </Card>
          );
        })}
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
