import { api } from '../api';

export type LockerStatus = 'FREE' | 'RESERVED' | 'OCCUPIED' | 'OPEN' | 'FAULTY';

export interface GridLocker {
  id: number;
  code: string;
  status: LockerStatus;
  row: number;
  col: number;
}

export interface StaffLocker extends GridLocker {
  reservations: {
    id: number;
    reservedAt: string;
    user: {
      id: number;
      email: string;
      fullName: string;
    };
  }[];
}

export interface MyLocker {
  reservationId: number;
  reservedAt: string;
  locker: GridLocker;
}

export const STATUS_LABEL: Record<LockerStatus, string> = {
  FREE: 'Free',
  RESERVED: 'Reserved',
  OCCUPIED: 'Occupied',
  OPEN: 'Open',
  FAULTY: 'Faulty',
};

export const listLockerGrid = () => api<GridLocker[]>('/lockers/grid');

export const listStaffLockers = () => api<StaffLocker[]>('/lockers');

// Nest sends an empty body (not "null") when the member has no locker, so the
// response may be empty or fail JSON parsing; treat both as "no locker".
export const getMyLocker = async (): Promise<MyLocker | null> =>
  (await api<MyLocker | null>('/lockers/me').catch((e: Error) => {
    if (e instanceof SyntaxError) return null;
    throw e;
  })) ?? null;

const post = (id: number, action: string) =>
  api<GridLocker>(`/lockers/${id}/${action}`, { method: 'POST', body: JSON.stringify({}) });

export const reserveLocker = (id: number) => post(id, 'reserve');
export const openLocker = (id: number) => post(id, 'open');
export const closeLocker = (id: number) => post(id, 'close');
export const releaseLocker = (id: number) => post(id, 'release');

const postStaff = (id: number, action: string, reason: string) =>
  api<GridLocker>(`/lockers/${id}/${action}`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });

export const forceOpenLocker = (id: number, reason: string) =>
  postStaff(id, 'force-open', reason);
export const forceReleaseLocker = (id: number, reason: string) =>
  postStaff(id, 'force-release', reason);
export const markLockerFaulty = (id: number, reason: string) =>
  postStaff(id, 'mark-faulty', reason);
export const markLockerRepaired = (id: number, reason: string) =>
  postStaff(id, 'mark-repaired', reason);

export type LockerAuditAction =
  | 'RESERVE'
  | 'OPEN'
  | 'CLOSE'
  | 'RELEASE'
  | 'FORCE_OPEN'
  | 'FORCE_RELEASE'
  | 'MARK_FAULTY'
  | 'MARK_REPAIRED'
  | 'AUTO_RELEASE';

export const AUDIT_ACTION_LABEL: Record<LockerAuditAction, string> = {
  RESERVE: 'Reserve',
  OPEN: 'Open',
  CLOSE: 'Close',
  RELEASE: 'Release',
  FORCE_OPEN: 'Force open',
  FORCE_RELEASE: 'Force release',
  MARK_FAULTY: 'Mark faulty',
  MARK_REPAIRED: 'Mark repaired',
  AUTO_RELEASE: 'Auto release',
};

export interface LockerAuditEntry {
  id: number;
  lockerId: number;
  locker: { id: number; code: string };
  actorId: number | null;
  actor: { id: number; fullName: string; email: string; role: string } | null;
  targetUserId: number | null;
  targetUser: { id: number; fullName: string; email: string } | null;
  action: LockerAuditAction;
  fromStatus: LockerStatus | null;
  toStatus: LockerStatus | null;
  success: boolean;
  reason: string | null;
  createdAt: string;
}

export const createLocker = (code: string, position?: { row: number; col: number }) =>
  api<GridLocker>('/lockers', {
    method: 'POST',
    body: JSON.stringify(position ? { code, row: position.row, col: position.col } : { code }),
  });

export const createLockersBulk = (count: number, prefix?: string) =>
  api<GridLocker[]>('/lockers/bulk', {
    method: 'POST',
    body: JSON.stringify(prefix ? { count, prefix } : { count }),
  });

export const renameLocker = (id: number, code: string) =>
  api<StaffLocker>(`/lockers/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ code }),
  });

export const updateLockerLayout = (items: { id: number; row: number; col: number }[]) =>
  api<StaffLocker[]>('/lockers/layout', {
    method: 'PATCH',
    body: JSON.stringify({ items }),
  });

export const listLockerAuditLog = (params?: {
  lockerId?: number;
  action?: LockerAuditAction;
  limit?: number;
}) => {
  const sp = new URLSearchParams();
  if (params?.lockerId !== undefined) sp.set('lockerId', String(params.lockerId));
  if (params?.action) sp.set('action', params.action);
  if (params?.limit !== undefined) sp.set('limit', String(params.limit));
  const qs = sp.toString();
  return api<LockerAuditEntry[]>(`/lockers/audit-log${qs ? `?${qs}` : ''}`);
};
