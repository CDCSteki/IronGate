import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Alert } from '../components/Alert';
import { Card } from '../components/Card';
import { formatPrice } from '../lib/plans';
import { PAYMENT_LABEL, formatDateTime, listMyPayments } from '../lib/subscriptions';
import type { PaymentStatus } from '../lib/subscriptions';

const TONE: Record<PaymentStatus, string> = {
  SUCCEEDED: 'bg-brand-soft text-brand-dark',
  PENDING: 'bg-line text-muted',
  FAILED: 'bg-danger-soft text-danger',
  CANCELED: 'bg-line text-muted',
};

export default function PaymentsPage() {
  const payments = useQuery({ queryKey: ['subscriptions', 'payments'], queryFn: listMyPayments });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">Payment history</h1>
        <Link to="/subscription" className="text-sm font-semibold text-brand hover:text-brand-dark">
          My subscription
        </Link>
      </div>

      {payments.isLoading && <p className="text-muted">Loading payments…</p>}
      {payments.error && <Alert>{payments.error.message}</Alert>}
      {payments.data?.length === 0 && (
        <Card>
          <p className="text-sm text-muted">
            You have no payments yet. <Link to="/subscription" className="font-semibold text-brand">Choose a plan</Link> to
            get started.
          </p>
        </Card>
      )}

      {payments.data && payments.data.length > 0 && (
        <Card className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-muted">
              <tr>
                <th className="pb-2 font-medium">Date</th>
                <th className="pb-2 font-medium">Amount</th>
                <th className="pb-2 font-medium">Status</th>
                <th className="pb-2 font-medium">Details</th>
              </tr>
            </thead>
            <tbody>
              {payments.data.map((p) => (
                <tr key={p.id} className="border-t border-line">
                  <td className="py-3">{formatDateTime(p.createdAt)}</td>
                  <td className="py-3 font-semibold">{formatPrice(p.amountCents, p.currency)}</td>
                  <td className="py-3">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONE[p.status]}`}>
                      {PAYMENT_LABEL[p.status]}
                    </span>
                  </td>
                  <td className="py-3 text-muted">{[p.description, p.failureReason].filter(Boolean).join(' · ') || `Subscription #${p.subscriptionId}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
