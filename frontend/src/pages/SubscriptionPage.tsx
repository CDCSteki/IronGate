import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert } from '../components/Alert';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { formatDuration, formatPrice } from '../lib/plans';
import type { Plan } from '../lib/plans';
import {
  STATUS_LABEL,
  cancelSubscription,
  formatDate,
  listActivePlans,
  listMySubscriptions,
  paySubscription,
  purchaseSubscription,
  renewSubscription,
} from '../lib/subscriptions';

function planPriceLabel(p: Plan) {
  if (!p.recurring || p.recurringFloorCents == null) return formatPrice(p.priceCents, p.currency);
  return `${formatPrice(p.priceCents, p.currency)} → ${formatPrice(p.recurringFloorCents, p.currency)}`;
}

export default function SubscriptionPage() {
  const queryClient = useQueryClient();
  const [simulateFailure, setSimulateFailure] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const plans = useQuery({ queryKey: ['plans', 'active'], queryFn: listActivePlans });
  const subs = useQuery({ queryKey: ['subscriptions', 'me'], queryFn: listMySubscriptions });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['subscriptions'] });

  const buy = useMutation({
    mutationFn: purchaseSubscription,
    onSuccess: () => {
      setNotice(null);
      refresh();
    },
  });

  const pay = useMutation({
    mutationFn: (id: number) => paySubscription(id, simulateFailure),
    onSuccess: () => {
      setNotice('Payment successful. Your subscription is active.');
      refresh();
    },
    // A failed payment leaves a new pending payment, so refresh in both cases
    onError: refresh,
  });

  const cancel = useMutation({
    mutationFn: cancelSubscription,
    onSuccess: () => {
      setNotice(null);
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

  function confirmCancel(id: number, message: string) {
    if (window.confirm(message)) cancel.mutate(id);
  }

  const all = subs.data ?? [];
  const current = all.find((s) => s.status === 'ACTIVE');
  const pending = all.find((s) => s.status === 'PENDING_PAYMENT');
  const last = all[0]; // newest first
  const expired = !current && !pending && last?.status === 'EXPIRED' ? last : undefined;
  const canChoose = !!subs.data && !current && !pending;
  const busy = buy.isPending || pay.isPending || cancel.isPending || renew.isPending;
  const error =
    buy.error?.message ?? pay.error?.message ?? cancel.error?.message ?? renew.error?.message;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">My subscription</h1>
        <Link to="/payments" className="text-sm font-semibold text-brand hover:text-brand-dark">
          Payment history
        </Link>
      </div>

      {error && <Alert>{error}</Alert>}
      {notice && (
        <p role="status" className="rounded-xl bg-brand-soft px-4 py-3 text-sm font-medium text-brand-dark">
          {notice}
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
                <p className="font-semibold">
                  {current.plan.name}
                  {current.plan.recurring && ' · Recurring'}
                </p>
                <p className="text-sm text-muted">
                  {STATUS_LABEL[current.status]} · {formatDate(current.startsAt)} –{' '}
                  {formatDate(current.endsAt)}
                </p>
                <p className="text-sm text-muted">
                  {current.plan.recurring
                    ? current.canceledAt
                      ? `Canceled on ${formatDate(current.canceledAt)}. Access continues until ${formatDate(current.endsAt)}; it will not renew.`
                      : `Renews automatically on ${formatDate(current.endsAt)} for ${formatPrice(current.nextPriceCents, current.plan.currency)}.`
                    : `Ends on ${formatDate(current.endsAt)}. You can renew once it has expired.`}
                </p>
              </div>
              {!current.canceledAt && (
                <Button
                  variant="soft"
                  disabled={busy}
                  onClick={() =>
                    confirmCancel(
                      current.id,
                      current.plan.recurring
                        ? 'Stop automatic renewal? You keep access until the end date.'
                        : 'Cancel this subscription now? You will lose access immediately and it will not be refunded.',
                    )
                  }
                >
                  Cancel subscription
                </Button>
              )}
            </div>
          ) : (
            <p className="mt-2 text-sm text-muted">
              You have no active subscription. Choose a plan below to get started.
            </p>
          )}
        </Card>
      )}

      {pending && (
        <Card>
          <h2 className="text-lg font-bold">Awaiting payment</h2>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-semibold">{pending.plan.name}</p>
              <p className="text-sm text-muted">
                {formatPrice(pending.nextPriceCents, pending.plan.currency)} ·{' '}
                {formatDuration(pending.plan.durationDays)}
              </p>
            </div>
            <div className="flex gap-2">
              <Button disabled={busy} onClick={() => pay.mutate(pending.id)}>
                Pay now
              </Button>
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => confirmCancel(pending.id, 'Cancel this unpaid subscription?')}
              >
                Cancel
              </Button>
            </div>
          </div>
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

      {expired && (
        <Card>
          <h2 className="text-lg font-bold">Your last subscription has expired</h2>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">
              {expired.plan.name} ended on {formatDate(expired.endsAt)}.
            </p>
            <Button disabled={busy} onClick={() => renew.mutate(expired.id)}>
              Renew {expired.plan.name}
            </Button>
          </div>
        </Card>
      )}

      <div className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">Choose a plan</h2>
        {!canChoose && subs.data && (
          <p className="text-sm text-muted">
            You can only have one subscription at a time.
            {current
              ? ' Cancel your current one or wait until it ends to pick another plan.'
              : ' Pay or cancel the one awaiting payment first.'}
          </p>
        )}
        {plans.isLoading && <p className="text-muted">Loading plans…</p>}
        {plans.error && <Alert>{plans.error.message}</Alert>}
        {plans.data?.length === 0 && (
          <p className="text-sm text-muted">No plans are available right now. Please check back later.</p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {plans.data?.map((p) => (
            <Card key={p.id} className={canChoose ? '' : 'opacity-60'}>
              <h3 className="font-bold">
                {p.name}
                {p.recurring && (
                  <span className="ml-2 rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-dark">
                    Recurring
                  </span>
                )}
              </h3>
              <p className="mt-1 text-2xl font-bold text-brand">
                {planPriceLabel(p)}
                <span className="text-sm font-medium text-muted"> / {formatDuration(p.durationDays)}</span>
              </p>
              {p.recurring && p.recurringStepCents != null && (
                <p className="mt-1 text-sm text-muted">
                  Renews automatically. The price drops by{' '}
                  {formatPrice(p.recurringStepCents, p.currency)} every renewal. Cancel any time.
                </p>
              )}
              {p.description && <p className="mt-2 text-sm text-muted">{p.description}</p>}
              <ul className="mt-3 text-sm text-muted">
                <li>{p.includesClasses ? '✓ Group classes included' : '✗ Group classes not included'}</li>
                <li>{p.includesLockers ? '✓ Lockers included' : '✗ Lockers not included'}</li>
              </ul>
              <Button className="mt-4 w-full" disabled={busy || !canChoose} onClick={() => buy.mutate(p.id)}>
                Choose plan
              </Button>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
