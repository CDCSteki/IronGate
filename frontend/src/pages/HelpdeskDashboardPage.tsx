import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Alert } from '../components/Alert';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Field } from '../components/Field';
import { getHelpdeskDashboard, searchHelpdeskMembers } from '../lib/dashboards';
import type { HelpdeskLockerItem } from '../lib/dashboards';
import { STATUS_LABEL as LOCKER_STATUS_LABEL } from '../lib/lockers';
import type { LockerStatus } from '../lib/lockers';
import {
  STATUS_LABEL as SUB_STATUS_LABEL,
  formatDate,
  formatDateTime,
} from '../lib/subscriptions';
import type { SubscriptionStatus } from '../lib/subscriptions';

const REFRESH_MS = 10_000;

const LOCKER_TILE: Record<LockerStatus, string> = {
  FREE: 'bg-emerald-50 text-emerald-800 ring-emerald-300',
  RESERVED: 'bg-honey/25 text-amber-900 ring-honey',
  OCCUPIED: 'bg-brand-soft text-brand-dark ring-brand',
  OPEN: 'bg-sky-50 text-sky-800 ring-sky-300',
  FAULTY: 'bg-danger-soft text-danger ring-danger',
};

const LOCKER_DOT: Record<LockerStatus, string> = {
  FREE: 'bg-emerald-400',
  RESERVED: 'bg-honey',
  OCCUPIED: 'bg-brand',
  OPEN: 'bg-sky-400',
  FAULTY: 'bg-danger',
};

const SUB_BADGE: Record<SubscriptionStatus, string> = {
  ACTIVE: 'bg-emerald-50 text-emerald-800',
  PENDING_PAYMENT: 'bg-honey/25 text-amber-900',
  EXPIRED: 'bg-mist text-muted',
  CANCELED: 'bg-danger-soft text-danger',
  SUSPENDED: 'bg-danger-soft text-danger',
};

const STATUSES: LockerStatus[] = ['FREE', 'RESERVED', 'OCCUPIED', 'OPEN', 'FAULTY'];

export default function HelpdeskDashboardPage() {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [lockerFilter, setLockerFilter] = useState<LockerStatus | 'ALL'>('ALL');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchInput), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const dashboard = useQuery({
    queryKey: ['dashboard', 'helpdesk'],
    queryFn: getHelpdeskDashboard,
    refetchInterval: REFRESH_MS,
  });

  const membersQuery = useQuery({
    queryKey: ['dashboard', 'helpdesk', 'members', debouncedQuery],
    queryFn: () => searchHelpdeskMembers(debouncedQuery),
  });

  const lockerList = dashboard.data?.lockers;
  const { numRows, numCols, cellMap } = useMemo(() => {
    const items = lockerList ?? [];
    const map = new Map<string, HelpdeskLockerItem>();
    let maxRow = 0;
    let maxCol = 0;
    for (const l of items) {
      map.set(`${l.row}:${l.col}`, l);
      if (l.row > maxRow) maxRow = l.row;
      if (l.col > maxCol) maxCol = l.col;
    }
    return {
      numRows: items.length > 0 ? maxRow + 1 : 0,
      numCols: items.length > 0 ? maxCol + 1 : 0,
      cellMap: map,
    };
  }, [lockerList]);

  if (dashboard.isPending) {
    return <p className="text-sm text-muted">Loading help desk dashboard…</p>;
  }

  if (dashboard.error) {
    return <Alert>{dashboard.error.message}</Alert>;
  }

  const { currentlyInGym, todayVisitsCount, lockerSummary, lockers } = dashboard.data;
  const inUseLockers = lockerSummary.RESERVED + lockerSummary.OCCUPIED + lockerSummary.OPEN;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Help desk dashboard</h1>
          <p className="mt-1 text-sm text-muted">
            Live gym occupancy, locker overview, and member lookup. Refreshes automatically.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/terminal">
            <Button>Open entrance terminal</Button>
          </Link>
          <Link to="/lockers">
            <Button variant="soft">Full locker grid</Button>
          </Link>
        </div>
      </div>

      {/* KPI summary */}
      <section aria-label="Help desk summary" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Currently in the gym
          </p>
          <p className="mt-2 text-3xl font-bold text-ink">{currentlyInGym.length}</p>
          <p className="mt-1 text-xs text-muted">Active open visits</p>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Check-ins today
          </p>
          <p className="mt-2 text-3xl font-bold text-ink">{todayVisitsCount}</p>
          <p className="mt-1 text-xs text-muted">Since midnight</p>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Lockers in use
          </p>
          <p className="mt-2 text-3xl font-bold text-ink">
            {inUseLockers}{' '}
            <span className="text-base font-medium text-muted">/ {lockerSummary.total}</span>
          </p>
          <p className="mt-1 text-xs text-muted">{lockerSummary.FREE} free right now</p>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Faulty lockers
          </p>
          <p
            className={`mt-2 text-3xl font-bold ${
              lockerSummary.FAULTY > 0 ? 'text-danger' : 'text-ink'
            }`}
          >
            {lockerSummary.FAULTY}
          </p>
          <p className="mt-1 text-xs text-muted">
            {lockerSummary.FAULTY > 0 ? 'Needs maintenance' : 'All lockers operational'}
          </p>
        </Card>
      </section>

      {/* People currently in the gym */}
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold">People currently in the gym</h2>
            <p className="text-xs text-muted">
              {currentlyInGym.length} {currentlyInGym.length === 1 ? 'member' : 'members'} checked
              in right now.
            </p>
          </div>
        </div>

        {currentlyInGym.length === 0 ? (
          <p className="text-sm text-muted">No members are currently checked in.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                  <th className="pb-2 pr-4 font-semibold">Member</th>
                  <th className="pb-2 pr-4 font-semibold">Checked in</th>
                  <th className="pb-2 pr-4 font-semibold">Locker</th>
                  <th className="pb-2 font-semibold">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {currentlyInGym.map((v) => (
                  <tr key={v.visitId}>
                    <td className="py-2.5 pr-4">
                      <div className="flex items-center gap-2.5">
                        <Avatar
                          name={v.member.fullName}
                          avatarUrl={v.member.avatarUrl}
                          size="sm"
                        />
                        <div>
                          <p className="font-semibold text-ink">{v.member.fullName}</p>
                          <p className="text-xs text-muted">{v.member.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 pr-4 whitespace-nowrap text-muted">
                      {formatDateTime(v.checkInAt)}
                    </td>
                    <td className="py-2.5 pr-4 whitespace-nowrap">
                      {v.locker ? (
                        <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-dark">
                          {v.locker.code} ({LOCKER_STATUS_LABEL[v.locker.status]})
                        </span>
                      ) : (
                        <span className="text-xs text-muted">None</span>
                      )}
                    </td>
                    <td className="py-2.5 text-xs text-muted">
                      {v.overrideReason ? `Override: ${v.overrideReason}` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Member search */}
      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex-1 min-w-[240px]">
            <h2 className="text-lg font-bold">Member search</h2>
            <p className="mt-0.5 text-xs text-muted">
              Search by full name or email to check subscription, occupancy, locker, and bookings.
            </p>
          </div>
          <div className="w-full sm:w-80">
            <Field
              label="Search members"
              type="search"
              placeholder="Name or email…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
        </div>

        {membersQuery.error && <Alert>{membersQuery.error.message}</Alert>}

        {membersQuery.isPending ? (
          <p className="text-sm text-muted">Searching members…</p>
        ) : (membersQuery.data ?? []).length === 0 ? (
          <p className="text-sm text-muted">
            No members matched "{debouncedQuery.trim()}". Try a different name or email.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                  <th className="pb-2 pr-4 font-semibold">Member</th>
                  <th className="pb-2 pr-4 font-semibold">Status</th>
                  <th className="pb-2 pr-4 font-semibold">Subscription</th>
                  <th className="pb-2 pr-4 font-semibold">Locker</th>
                  <th className="pb-2 font-semibold">Activity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {(membersQuery.data ?? []).map((m) => (
                  <tr key={m.id}>
                    <td className="py-2.5 pr-4">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={m.fullName} avatarUrl={m.avatarUrl} size="sm" />
                        <div>
                          <p className="font-semibold text-ink">{m.fullName}</p>
                          <p className="text-xs text-muted">{m.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 pr-4 whitespace-nowrap">
                      {m.isInside ? (
                        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                          Inside now
                        </span>
                      ) : (
                        <span className="rounded-full bg-mist px-2.5 py-0.5 text-xs font-medium text-muted">
                          Outside
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4">
                      {m.subscription ? (
                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-1.5">
                            <span className="font-medium text-ink">{m.subscription.planName}</span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${SUB_BADGE[m.subscription.status]}`}
                            >
                              {SUB_STATUS_LABEL[m.subscription.status]}
                            </span>
                          </div>
                          {m.subscription.endsAt && (
                            <span className="text-xs text-muted">
                              Until {formatDate(m.subscription.endsAt)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-muted">No subscription</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-4 whitespace-nowrap">
                      {m.currentLocker ? (
                        <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-dark">
                          {m.currentLocker.code}
                        </span>
                      ) : (
                        <span className="text-xs text-muted">—</span>
                      )}
                    </td>
                    <td className="py-2.5 text-xs text-muted whitespace-nowrap">
                      <p>
                        {m.totalVisits} {m.totalVisits === 1 ? 'visit' : 'visits'} ·{' '}
                        {m.upcomingBookingsCount} upcoming{' '}
                        {m.upcomingBookingsCount === 1 ? 'class' : 'classes'}
                      </p>
                      {m.lastVisitAt && <p>Last visit: {formatDateTime(m.lastVisitAt)}</p>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Read-only physical locker overview */}
      <Card className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold">Locker overview</h2>
            <p className="text-xs text-muted">
              Live physical layout. Open the Lockers page to force open, release, or report faulty
              lockers.
            </p>
          </div>
          <Link to="/lockers">
            <Button variant="soft">Manage lockers</Button>
          </Link>
        </div>

        <div className="flex flex-wrap gap-2" role="group" aria-label="Highlight lockers by status">
          <button
            type="button"
            onClick={() => setLockerFilter('ALL')}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
              lockerFilter === 'ALL'
                ? 'bg-brand text-white'
                : 'bg-mist text-muted hover:text-ink'
            }`}
          >
            All ({lockerSummary.total})
          </button>
          {STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setLockerFilter(s)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                lockerFilter === s
                  ? 'bg-brand text-white'
                  : 'bg-mist text-muted hover:text-ink'
              }`}
            >
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${LOCKER_DOT[s]}`} />
              {LOCKER_STATUS_LABEL[s]} ({lockerSummary[s]})
            </button>
          ))}
        </div>

        {lockers.length === 0 ? (
          <p className="text-sm text-muted">No lockers have been created yet.</p>
        ) : (
          <div className="-m-1.5 overflow-x-auto p-1.5">
            <div
              className="grid gap-2.5"
              style={{
                gridTemplateColumns: `repeat(${numCols}, minmax(88px, 1fr))`,
              }}
            >
              {Array.from({ length: numRows }, (_, row) =>
                Array.from({ length: numCols }, (_, col) => {
                  const key = `${row}:${col}`;
                  const locker = cellMap.get(key);
                  if (!locker) {
                    return <div key={key} className="min-h-[68px]" aria-hidden="true" />;
                  }
                  const dimmed = lockerFilter !== 'ALL' && locker.status !== lockerFilter;
                  return (
                    <div
                      key={key}
                      className={`flex min-h-[68px] flex-col items-center justify-center rounded-xl px-2 py-2 text-center ring-1 transition-opacity ${
                        LOCKER_TILE[locker.status]
                      } ${dimmed ? 'opacity-30' : ''}`}
                    >
                      <span className="truncate max-w-full text-sm font-bold">{locker.code}</span>
                      <span className="text-[11px] font-medium opacity-85">
                        {LOCKER_STATUS_LABEL[locker.status]}
                      </span>
                      {locker.activeReservation && (
                        <span className="w-full truncate text-[10px] opacity-80">
                          {locker.activeReservation.user.fullName}
                        </span>
                      )}
                    </div>
                  );
                }),
              )}
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
