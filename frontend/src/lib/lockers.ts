import { api } from '../api';

export type LockerStatus = 'FREE' | 'RESERVED' | 'OCCUPIED' | 'OPEN' | 'FAULTY';

export interface GridLocker {
  id: number;
  code: string;
  status: LockerStatus;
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
