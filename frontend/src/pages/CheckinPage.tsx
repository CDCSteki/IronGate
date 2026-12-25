import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { Alert } from '../components/Alert';
import { Card } from '../components/Card';
import { getQrToken } from '../lib/checkin';
import { listMySubscriptions } from '../lib/subscriptions';

export default function CheckinPage() {
  const subs = useQuery({ queryKey: ['subscriptions', 'mine'], queryFn: listMySubscriptions });
  const hasActive = subs.data?.some((s) => s.status === 'ACTIVE') ?? false;

  const qr = useQuery({
    queryKey: ['checkin', 'qr-token'],
    queryFn: getQrToken,
    enabled: hasActive,
    refetchInterval: (q) => {
      const exp = q.state.data ? new Date(q.state.data.expiresAt).getTime() : 0;
      return Math.max(1000, exp - Date.now() - 3000);
    },
    refetchIntervalInBackground: false,
    gcTime: 0,
  });

  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const secondsLeft = qr.data ? Math.max(0, Math.ceil((new Date(qr.data.expiresAt).getTime() - now) / 1000)) : 0;

  return (
    <div className="mx-auto flex max-w-md flex-col gap-6">
      <h1 className="text-2xl font-bold">Gym access</h1>

      {subs.isLoading && <p className="text-muted">Loading…</p>}
      {subs.error && <Alert>{subs.error.message}</Alert>}
      {subs.data && !hasActive && (
        <Card>
          <p className="text-sm text-muted">
            You need an active subscription to enter the gym.{' '}
            <Link to="/subscription" className="font-semibold text-brand">
              Choose a plan
            </Link>
            .
          </p>
        </Card>
      )}

      {hasActive && (
        <Card className="flex flex-col items-center gap-4">
          {qr.error && <Alert>{qr.error.message}</Alert>}
          {qr.data && (
            <>
              <div className="rounded-2xl bg-white p-4 ring-1 ring-line">
                <QRCodeSVG value={qr.data.token} size={220} level="M" />
              </div>
              <p className="text-sm text-muted" aria-live="polite">
                Code refreshes in {secondsLeft}s
              </p>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
                <div
                  className="h-full bg-brand transition-all duration-1000 ease-linear"
                  style={{ width: `${(secondsLeft / qr.data.ttlSeconds) * 100}%` }}
                />
              </div>
              <p className="text-center text-xs text-muted">Show this code at the entrance terminal. Don’t share screenshots; it expires quickly.</p>
            </>
          )}
          {qr.isLoading && <p className="text-muted">Generating your code…</p>}
        </Card>
      )}
    </div>
  );
}
