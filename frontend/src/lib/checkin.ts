import { api } from '../api';

export interface QrToken {
  token: string;
  expiresAt: string;
  ttlSeconds: number;
}

export type ScanAction = 'CHECK_IN' | 'CHECK_OUT';

export interface Visit {
  id: number;
  userId: number;
  checkInAt: string;
  checkOutAt: string | null;
  checkInById: number | null;
  checkOutById: number | null;
  overrideReason: string | null;
  autoCheckedOut: boolean;
}

export interface ScanResult {
  action: ScanAction;
  member: { id: number; fullName: string; email: string; avatarUrl?: string | null };
  visit: Visit;
  override?: boolean;
}

export interface OpenVisit extends Visit {
  user: { id: number; fullName: string; email: string; avatarUrl?: string | null };
}

export const getQrToken = () => api<QrToken>('/checkin/qr-token');

export const scanQrToken = (token: string) =>
  api<ScanResult>('/checkin/scan', {
    method: 'POST',
    body: JSON.stringify({ token }),
  });

export const manualOverride = (body: { email: string; reason: string; action?: ScanAction }) =>
  api<ScanResult>('/checkin/override', {
    method: 'POST',
    body: JSON.stringify(body),
  });

export const listOpenVisits = () => api<OpenVisit[]>('/checkin/open');

export const listRecentVisits = () => api<OpenVisit[]>('/checkin/visits');

export const triggerAutoCheckout = () =>
  api<{ checkedOutCount: number }>('/checkin/auto-checkout', {
    method: 'POST',
  });
