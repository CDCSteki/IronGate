import { api } from '../api';
import type { Plan } from './plans';

export type SubscriptionStatus = 'PENDING_PAYMENT' | 'ACTIVE' | 'EXPIRED' | 'CANCELED' | 'SUSPENDED';
export type PaymentStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'CANCELED';

export interface Subscription {
  id: number;
  planId: number;
  plan: Plan;
  status: SubscriptionStatus;
  startsAt: string | null;
  endsAt: string | null;
  autoRenew: boolean;
  cycles: number;
  canceledAt: string | null;
  nextPriceCents: number;
  createdAt: string;
}

export interface Payment {
  id: number;
  subscriptionId: number;
  amountCents: number;
  currency: string;
  status: PaymentStatus;
  provider: string;
  failureReason: string | null;
  description: string | null;
  createdAt: string;
  processedAt: string | null;
}

export const listActivePlans = () => api<Plan[]>('/plans');
export const listMySubscriptions = () => api<Subscription[]>('/subscriptions/me');
export const listMyPayments = () => api<Payment[]>('/subscriptions/me/payments');

export const purchaseSubscription = (planId: number) =>
  api<Subscription>('/subscriptions', { method: 'POST', body: JSON.stringify({ planId }) });

export const paySubscription = (id: number, simulateFailure: boolean) =>
  api<Payment>(`/subscriptions/${id}/pay`, {
    method: 'POST',
    body: JSON.stringify({ simulateFailure }),
  });

export const cancelSubscription = (id: number) =>
  api<Subscription>(`/subscriptions/${id}/cancel`, { method: 'POST' });

export const renewSubscription = (id: number) =>
  api<Subscription>(`/subscriptions/${id}/renew`, { method: 'POST' });

export const STATUS_LABEL: Record<SubscriptionStatus, string> = {
  PENDING_PAYMENT: 'Pending payment',
  ACTIVE: 'Active',
  EXPIRED: 'Expired',
  CANCELED: 'Canceled',
  SUSPENDED: 'Suspended',
};

export const PAYMENT_LABEL: Record<PaymentStatus, string> = {
  PENDING: 'Pending',
  SUCCEEDED: 'Paid',
  FAILED: 'Failed',
  CANCELED: 'Canceled',
};

export function formatDate(iso: string | null) {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium' }).format(new Date(iso));
}

export function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(iso),
  );
}
