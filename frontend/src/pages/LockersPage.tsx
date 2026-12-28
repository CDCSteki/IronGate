import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/useAuth';
import { Alert } from '../components/Alert';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import {
  STATUS_LABEL,
  closeLocker,
  getMyLocker,
  listLockerGrid,
  openLocker,
  releaseLocker,
  reserveLocker,
} from '../lib/lockers';
import type { LockerStatus } from '../lib/lockers';

const REFRESH_MS = 5000;

const TILE: Record<LockerStatus, string> = {
  FREE: 'bg-emerald-50 text-emerald-800 ring-emerald-300',
  RESERVED: 'bg-honey/25 text-amber-900 ring-honey',
  OCCUPIED: 'bg-brand-soft text-brand-dark ring-brand',
  OPEN: 'bg-sky-50 text-sky-800 ring-sky-300',
  FAULTY: 'bg-danger-soft text-danger ring-danger',
};

const DOT: Record<LockerStatus, string> = {
  FREE: 'bg-emerald-400',
  RESERVED: 'bg-honey',
  OCCUPIED: 'bg-brand',
  OPEN: 'bg-sky-400',
  FAULTY: 'bg-danger',
};

const STATUSES: LockerStatus[] = ['FREE', 'RESERVED', 'OCCUPIED', 'OPEN', 'FAULTY'];

export default function LockersPage() {
  const { user } = useAuth();
  const isMember = user?.role === 'MEMBER';
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);

  const grid = useQuery({
    queryKey: ['lockers', 'grid'],
    queryFn: listLockerGrid,
    refetchInterval: REFRESH_MS,
  });
  const mine = useQuery({
    queryKey: ['lockers', 'me'],
    queryFn: getMyLocker,
    enabled: isMember,
    refetchInterval: REFRESH_MS,
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ['lockers'] });
  const options = {
    onMutate: () => setError(null),
    onSuccess: refresh,
    onError: (e: Error) => {
      setError(e.message);
      refresh();
    },
  };
  const reserve = useMutation({ mutationFn: reserveLocker, ...options });
  const open = useMutation({ mutationFn: openLocker, ...options });
  const close = useMutation({ mutationFn: closeLocker, ...options });
  const release = useMutation({ mutationFn: releaseLocker, ...options });
  const busy = reserve.isPending || open.isPending || close.isPending || release.isPending;

  const lockers = grid.data ?? [];
  const counts = STATUSES.map((s) => ({ s, n: lockers.filter((l) => l.status === s).length }));
  const myLocker = mine.data?.locker;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Lockers</h1>
        <p className="mt-1 text-sm text-muted">Updates automatically every few seconds.</p>
      </div>

      {error && <Alert>{error}</Alert>}
      {grid.error && <Alert>{grid.error.message}</Alert>}

      {isMember && myLocker && (
        <Card className="flex flex-col gap-3">
          <h2 className="text-lg font-bold">
            Your locker: {myLocker.code}{' '}
            <span className="text-sm font-medium text-muted">({STATUS_LABEL[myLocker.status]})</span>
          </h2>
          <div className="flex flex-wrap gap-2">
            {(myLocker.status === 'RESERVED' || myLocker.status === 'OCCUPIED') && (
              <Button disabled={busy} onClick={() => open.mutate(myLocker.id)}>
                Open locker
              </Button>
            )}
            {myLocker.status === 'OPEN' && (
              <Button disabled={busy} onClick={() => close.mutate(myLocker.id)}>
                Close locker
              </Button>
            )}
            {(myLocker.status === 'RESERVED' || myLocker.status === 'OPEN') && (
              <Button variant="soft" disabled={busy} onClick={() => release.mutate(myLocker.id)}>
                Release locker
              </Button>
            )}
          </div>
          {myLocker.status === 'OCCUPIED' && (
            <p className="text-sm text-muted">Open your locker before releasing it.</p>
          )}
        </Card>
      )}

      <Card className="flex flex-col gap-5">
        <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm" aria-label="Legend">
          {counts.map(({ s, n }) => (
            <li key={s} className="flex items-center gap-2">
              <span aria-hidden="true" className={`h-3 w-3 rounded-full ${DOT[s]}`} />
              {STATUS_LABEL[s]} <span className="text-muted">({n})</span>
            </li>
          ))}
        </ul>

        {grid.isLoading && <p className="text-muted">Loading lockers…</p>}
        {grid.data?.length === 0 && (
          <p className="text-sm text-muted">No lockers have been created yet. An admin can add them.</p>
        )}

        <ul className="grid grid-cols-3 gap-3 sm:grid-cols-5 md:grid-cols-8">
          {lockers.map((l) => {
            const canReserve = isMember && l.status === 'FREE' && !myLocker;
            const mineTile = myLocker?.id === l.id;
            return (
              <li key={l.id}>
                <button
                  type="button"
                  disabled={!canReserve || busy}
                  onClick={() => reserve.mutate(l.id)}
                  aria-label={`Locker ${l.code}, ${STATUS_LABEL[l.status]}${canReserve ? ', reserve' : ''}`}
                  className={`flex w-full flex-col items-center gap-0.5 rounded-xl px-2 py-3 text-sm font-bold ring-1 transition-colors enabled:hover:brightness-95 disabled:cursor-default ${TILE[l.status]} ${
                    mineTile ? 'outline-2 outline-offset-2 outline-ink' : ''
                  }`}
                >
                  {l.code}
                  <span className="text-[11px] font-medium">{mineTile ? 'Yours' : STATUS_LABEL[l.status]}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {isMember && !myLocker && lockers.some((l) => l.status === 'FREE') && (
          <p className="text-sm text-muted">Select a free locker to reserve it (active subscription required).</p>
        )}
      </Card>
    </div>
  );
}
