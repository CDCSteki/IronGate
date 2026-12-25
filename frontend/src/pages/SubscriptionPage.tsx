import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert } from '../components/Alert';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { formatDuration, formatPrice } from '../lib/plans';
import {
  STATUS_LABEL,
  formatDate,
  listActivePlans,
  listMySubscriptions,
  paySubscription,
  purchaseSubscription,
  renewSubscription,
} from '../lib/subscriptions';

export default function SubscriptionPage() {
  const queryClient = useQueryClient();
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const plans = useQuery({ queryKey: ['plans', 'active'], queryFn: listActivePlans });
  const subs = useQuery({ queryKey: ['subscriptions', 'me'], queryFn: listMySubscriptions });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['subscriptions'] });
  };

  const buy = useMutation({
    mutationFn: purchaseSubscription,
    onSuccess: () => {
      setNotice(null);
      refresh();
    },
  });

  const pay = useMutation({
    mutationFn: (id: number) => paySubscription(id, simulateFailure),
    onSuccess: (payment) => {
      setNotice(
        payment.status === 'SUCCEEDED'
          ? { kind: 'ok', text: 'Payment successful. Your subscription is active.' }
          : { kind: 'error', text: payment.failureReason ?? 'Payment failed. Please try again.' },
      );
      refresh();
    },
  });

  const renew = useMutation({
    mutationFn: renewSubscription,
    onSuccess: () => {
      setNotice(null);
      refresh();
    },
  });

  const all = subs.data ?? [];
  const current = all.find((s) => s.status === 'ACTIVE');
  const pending = all.filter((s) => s.status === 'PENDING_PAYMENT');
  const busy = buy.isPending || pay.isPending || renew.isPending;
  const error = buy.error?.message ?? pay.error?.message ?? renew.error?.message;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">My subscription</h1>
        <Link to="/payments" className="text-sm font-semibold text-brand hover:text-brand-dark">
          Payment history
        </Link>
      </div>

      {error && <Alert>{error}</Alert>}
      {notice?.kind === 'error' && <Alert>{notice.text}</Alert>}
      {notice?.kind === 'ok' && (
        <p role="status" className="rounded-xl bg-brand-soft px-4 py-3 text-sm font-medium text-brand-dark">
          {notice.text}
        </p>
      )}

      {subs.isLoading && <p className="text-muted">Loading your subscription…</p>}
      {subs.error && <Alert>{subs.error.message}</Alert>}

      {subs.data && (
        <Card>
          <h2 className="text-lg font-bold">Current subscription</h2>
          {current ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="font-semibold">{current.plan.name}</p>
                <p className="text-sm text-muted">
                  {STATUS_LABEL[current.status]} · {formatDate(current.startsAt)} –{' '}
                  {formatDate(current.endsAt)}
                </p>
              </div>
              <Button variant="soft" disabled={busy} onClick={() => renew.mutate(current.id)}>
                Renew subscription
              </Button>
            </div>
          ) : (
            <p className="mt-2 text-sm text-muted">
              You have no active subscription. Choose a plan below to get started.
            </p>
          )}
        </Card>
      )}

      {pending.length > 0 && (
        <Card>
          <h2 className="text-lg font-bold">Awaiting payment</h2>
          <ul className="mt-3 flex flex-col gap-3">
            {pending.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-semibold">{s.plan.name}</p>
                  <p className="text-sm text-muted">
                    {formatPrice(s.plan.priceCents, s.plan.currency)} ·{' '}
                    {formatDuration(s.plan.durationDays)}
                  </p>
                </div>
                <Button disabled={busy} onClick={() => pay.mutate(s.id)}>
                  Pay now
                </Button>
              </li>
            ))}
          </ul>
          <label className="mt-4 flex items-center gap-2 text-sm text-muted">
            <input
              type="checkbox"
              checked={simulateFailure}
              onChange={(e) => setSimulateFailure(e.target.checked)}
            />
            Simulate a failed payment (demo only)
          </label>
        </Card>
      )}

      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">Choose a plan</h2>
        {plans.isLoading && <p className="text-muted">Loading plans…</p>}
        {plans.error && <Alert>{plans.error.message}</Alert>}
        {plans.data?.length === 0 && (
          <p className="text-sm text-muted">No plans are available right now. Please check back later.</p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {plans.data?.map((p) => (
            <Card key={p.id}>
              <h3 className="font-bold">{p.name}</h3>
              <p className="mt-1 text-2xl font-bold text-brand">
                {formatPrice(p.priceCents, p.currency)}
                <span className="text-sm font-medium text-muted"> / {formatDuration(p.durationDays)}</span>
              </p>
              {p.description && <p className="mt-2 text-sm text-muted">{p.description}</p>}
              <ul className="mt-3 text-sm text-muted">
                <li>{p.includesClasses ? '✓ Group classes included' : '✗ Group classes not included'}</li>
                <li>{p.includesLockers ? '✓ Lockers included' : '✗ Lockers not included'}</li>
              </ul>
              <Button className="mt-4 w-full" disabled={busy} onClick={() => buy.mutate(p.id)}>
                Choose plan
              </Button>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
