import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Role } from '../auth/auth-context';
import { useAuth } from '../auth/useAuth';
import { Alert } from '../components/Alert';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Field } from '../components/Field';
import { getAdminDashboard, updateUserRole } from '../lib/dashboards';
import type { AdminLockerItem } from '../lib/dashboards';
import {
  AUDIT_ACTION_LABEL,
  STATUS_LABEL as LOCKER_STATUS_LABEL,
  createLocker,
  createLockersBulk,
  forceOpenLocker,
  forceReleaseLocker,
  listLockerAuditLog,
  markLockerFaulty,
  markLockerRepaired,
} from '../lib/lockers';
import type { LockerAuditAction, LockerStatus } from '../lib/lockers';
import { formatDuration as formatPlanDuration, formatPrice, updatePlan } from '../lib/plans';
import { formatDate, formatDateTime } from '../lib/subscriptions';

type AdminTab = 'users' | 'plans' | 'lockers' | 'audit';
type StaffLockerAction = 'force-open' | 'force-release' | 'mark-faulty' | 'mark-repaired';

const ROLES: Role[] = ['MEMBER', 'INSTRUCTOR', 'HELPDESK', 'MANAGER', 'ADMIN'];

const ROLE_LABEL: Record<Role, string> = {
  MEMBER: 'Member',
  INSTRUCTOR: 'Instructor',
  HELPDESK: 'Help desk',
  MANAGER: 'Manager',
  ADMIN: 'Admin',
};

const LOCKER_STATUSES: LockerStatus[] = ['FREE', 'RESERVED', 'OCCUPIED', 'OPEN', 'FAULTY'];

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

const AUDIT_ACTIONS: LockerAuditAction[] = [
  'RESERVE',
  'OPEN',
  'CLOSE',
  'RELEASE',
  'FORCE_OPEN',
  'FORCE_RELEASE',
  'MARK_FAULTY',
  'MARK_REPAIRED',
  'AUTO_RELEASE',
];

export default function AdminPage() {
  const { user: currentUser } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<AdminTab>('users');

  // Users tab state
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<Role | 'ALL'>('ALL');
  const [userFeedback, setUserFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );

  // Plans tab state
  const [planError, setPlanError] = useState<string | null>(null);

  // Lockers tab state
  const [lockerFilter, setLockerFilter] = useState<LockerStatus | 'ALL'>('ALL');
  const [selectedLockerId, setSelectedLockerId] = useState<number | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [lockerFeedback, setLockerFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null,
  );
  const [newLockerCode, setNewLockerCode] = useState('');
  const [bulkCount, setBulkCount] = useState('5');
  const [bulkPrefix, setBulkPrefix] = useState('L-');

  // Audit tab state
  const [auditActionFilter, setAuditActionFilter] = useState<LockerAuditAction | 'ALL'>('ALL');
  const [auditLockerFilter, setAuditLockerFilter] = useState<string>('ALL');
  const [auditLimit, setAuditLimit] = useState<number>(50);

  const dashboard = useQuery({
    queryKey: ['dashboard', 'admin'],
    queryFn: getAdminDashboard,
  });

  const auditQuery = useQuery({
    queryKey: ['lockers', 'audit-log', auditActionFilter, auditLockerFilter, auditLimit],
    queryFn: () =>
      listLockerAuditLog({
        action: auditActionFilter === 'ALL' ? undefined : auditActionFilter,
        lockerId: auditLockerFilter === 'ALL' ? undefined : Number(auditLockerFilter),
        limit: auditLimit,
      }),
    enabled: tab === 'audit',
  });

  const roleMutation = useMutation({
    mutationFn: ({ userId, role }: { userId: number; role: Role }) => updateUserRole(userId, role),
    onMutate: () => setUserFeedback(null),
    onSuccess: (updated) => {
      setUserFeedback({
        type: 'ok',
        text: `Updated ${updated.fullName} (${updated.email}) to ${ROLE_LABEL[updated.role]}. They must log in again for the change to take effect.`,
      });
      qc.invalidateQueries({ queryKey: ['dashboard', 'admin'] });
    },
    onError: (e: Error) => {
      setUserFeedback({ type: 'err', text: e.message });
    },
  });

  const togglePlanMutation = useMutation({
    mutationFn: ({ id, active }: { id: number; active: boolean }) => updatePlan(id, { active }),
    onMutate: () => setPlanError(null),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dashboard', 'admin'] });
      qc.invalidateQueries({ queryKey: ['plans'] });
    },
    onError: (e: Error) => setPlanError(e.message),
  });

  const createLockerMutation = useMutation({
    mutationFn: (code: string) => createLocker(code),
    onMutate: () => setLockerFeedback(null),
    onSuccess: (created) => {
      setNewLockerCode('');
      setLockerFeedback({ type: 'ok', text: `Created locker ${created.code}.` });
      qc.invalidateQueries({ queryKey: ['dashboard', 'admin'] });
      qc.invalidateQueries({ queryKey: ['lockers'] });
    },
    onError: (e: Error) => setLockerFeedback({ type: 'err', text: e.message }),
  });

  const createBulkMutation = useMutation({
    mutationFn: ({ count, prefix }: { count: number; prefix: string }) =>
      createLockersBulk(count, prefix),
    onMutate: () => setLockerFeedback(null),
    onSuccess: (created) => {
      setLockerFeedback({
        type: 'ok',
        text: `Created ${created.length} ${created.length === 1 ? 'locker' : 'lockers'}.`,
      });
      qc.invalidateQueries({ queryKey: ['dashboard', 'admin'] });
      qc.invalidateQueries({ queryKey: ['lockers'] });
    },
    onError: (e: Error) => setLockerFeedback({ type: 'err', text: e.message }),
  });

  const staffLockerMutation = useMutation({
    mutationFn: ({
      lockerId,
      action,
      reason,
    }: {
      lockerId: number;
      action: StaffLockerAction;
      reason: string;
    }) => {
      switch (action) {
        case 'force-open':
          return forceOpenLocker(lockerId, reason);
        case 'force-release':
          return forceReleaseLocker(lockerId, reason);
        case 'mark-faulty':
          return markLockerFaulty(lockerId, reason);
        case 'mark-repaired':
          return markLockerRepaired(lockerId, reason);
      }
    },
    onMutate: () => setLockerFeedback(null),
    onSuccess: (updated) => {
      setActionReason('');
      setLockerFeedback({
        type: 'ok',
        text: `Locker ${updated.code} is now ${LOCKER_STATUS_LABEL[updated.status].toLowerCase()}.`,
      });
      qc.invalidateQueries({ queryKey: ['dashboard', 'admin'] });
      qc.invalidateQueries({ queryKey: ['lockers'] });
    },
    onError: (e: Error) => {
      setLockerFeedback({ type: 'err', text: e.message });
      qc.invalidateQueries({ queryKey: ['dashboard', 'admin'] });
    },
  });

  const runStaffAction = (locker: AdminLockerItem, action: StaffLockerAction) => {
    const trimmed = actionReason.trim();
    if (trimmed.length < 3) {
      setLockerFeedback({
        type: 'err',
        text: 'Please enter a reason (at least 3 characters) before running a locker action.',
      });
      return;
    }
    staffLockerMutation.mutate({ lockerId: locker.id, action, reason: trimmed });
  };

  if (dashboard.isPending) {
    return <p className="text-sm text-muted">Loading admin dashboard…</p>;
  }

  if (dashboard.error) {
    return <Alert>{dashboard.error.message}</Alert>;
  }

  const { summary, users, plans, lockers, recentAuditLog } = dashboard.data;

  const filteredUsers = users.filter((u) => {
    if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return u.fullName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
  });

  const filteredLockers =
    lockerFilter === 'ALL' ? lockers : lockers.filter((l) => l.status === lockerFilter);
  const selectedLocker = lockers.find((l) => l.id === selectedLockerId) ?? null;

  const auditEntries = tab === 'audit' ? (auditQuery.data ?? recentAuditLog) : recentAuditLog;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Admin dashboard</h1>
          <p className="mt-1 text-sm text-muted">
            Manage users, subscription plans, lockers, and inspect the locker audit log.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/manager">
            <Button variant="soft">Manager analytics</Button>
          </Link>
          <Link to="/admin/plans">
            <Button>Manage plans</Button>
          </Link>
        </div>
      </div>

      {/* KPI summary */}
      <section aria-label="Admin summary" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Users</p>
          <p className="mt-2 text-3xl font-bold text-ink">{summary.totalUsers}</p>
          <p className="mt-1 text-xs text-muted">
            {summary.usersByRole.MEMBER} members ·{' '}
            {summary.totalUsers - summary.usersByRole.MEMBER} staff
          </p>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Subscription plans
          </p>
          <p className="mt-2 text-3xl font-bold text-ink">
            {summary.activePlans}{' '}
            <span className="text-base font-medium text-muted">/ {summary.totalPlans}</span>
          </p>
          <p className="mt-1 text-xs text-muted">Active plans available to members</p>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">Lockers</p>
          <p className="mt-2 text-3xl font-bold text-ink">{summary.lockerSummary.total}</p>
          <p className="mt-1 text-xs text-muted">
            {summary.lockerSummary.FREE} free ·{' '}
            <span className={summary.lockerSummary.FAULTY > 0 ? 'font-semibold text-danger' : ''}>
              {summary.lockerSummary.FAULTY} faulty
            </span>
          </p>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted">
            Audit log entries
          </p>
          <p className="mt-2 text-3xl font-bold text-ink">{summary.totalAuditEntries}</p>
          <p className="mt-1 text-xs text-muted">Recorded locker actions</p>
        </Card>
      </section>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-line pb-3" role="tablist">
        {(
          [
            ['users', `Users (${summary.totalUsers})`],
            ['plans', `Plans (${summary.totalPlans})`],
            ['lockers', `Lockers (${summary.lockerSummary.total})`],
            ['audit', `Audit log (${summary.totalAuditEntries})`],
          ] as [AdminTab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
              tab === key
                ? 'bg-brand text-white'
                : 'bg-white text-muted ring-1 ring-line hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: USERS */}
      {tab === 'users' && (
        <Card className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-[220px] flex-1">
              <h2 className="text-lg font-bold">Users and roles</h2>
              <p className="text-xs text-muted">
                Assign roles to staff and members. Users must log in again after a role change.
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-60">
                <Field
                  label="Search users"
                  type="search"
                  placeholder="Name or email…"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                />
              </div>
              <label className="flex flex-col gap-1.5 text-sm">
                <span className="font-medium text-ink">Role</span>
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as Role | 'ALL')}
                  className="rounded-xl border border-line bg-white px-3 py-2 text-sm text-ink outline-none focus:border-brand"
                >
                  <option value="ALL">All roles</option>
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABEL[r]} ({summary.usersByRole[r]})
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {userFeedback?.type === 'err' && <Alert>{userFeedback.text}</Alert>}
          {userFeedback?.type === 'ok' && (
            <p className="rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
              {userFeedback.text}
            </p>
          )}

          {filteredUsers.length === 0 ? (
            <p className="text-sm text-muted">No users match the current filter.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                    <th className="pb-2 pr-4 font-semibold">User</th>
                    <th className="pb-2 pr-4 font-semibold">Role</th>
                    <th className="pb-2 pr-4 font-semibold">Joined</th>
                    <th className="pb-2 font-semibold">Activity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {filteredUsers.map((u) => {
                    const isSelf = currentUser?.userId === u.id;
                    return (
                      <tr key={u.id}>
                        <td className="py-2.5 pr-4">
                          <p className="font-semibold text-ink">
                            {u.fullName}{' '}
                            {isSelf && (
                              <span className="ml-1 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-dark">
                                You
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-muted">{u.email}</p>
                        </td>
                        <td className="py-2.5 pr-4">
                          <select
                            aria-label={`Role for ${u.email}`}
                            value={u.role}
                            disabled={isSelf || roleMutation.isPending}
                            onChange={(e) =>
                              roleMutation.mutate({ userId: u.id, role: e.target.value as Role })
                            }
                            className="rounded-xl border border-line bg-white px-2.5 py-1.5 text-xs font-semibold text-ink outline-none focus:border-brand disabled:bg-mist disabled:text-muted"
                          >
                            {ROLES.map((r) => (
                              <option key={r} value={r}>
                                {ROLE_LABEL[r]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-2.5 pr-4 whitespace-nowrap text-xs text-muted">
                          {formatDate(u.createdAt)}
                        </td>
                        <td className="py-2.5 whitespace-nowrap text-xs text-muted">
                          {u.subscriptionsCount} subs · {u.visitsCount} visits
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* TAB 2: PLANS */}
      {tab === 'plans' && (
        <Card className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold">Subscription plans</h2>
              <p className="text-xs text-muted">
                Activate or deactivate plans here, or open the full plan editor to create and edit
                pricing.
              </p>
            </div>
            <Link to="/admin/plans">
              <Button>Create or edit plans</Button>
            </Link>
          </div>

          {planError && <Alert>{planError}</Alert>}

          {plans.length === 0 ? (
            <p className="text-sm text-muted">No subscription plans created yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                    <th className="pb-2 pr-4 font-semibold">Plan</th>
                    <th className="pb-2 pr-4 font-semibold">Price</th>
                    <th className="pb-2 pr-4 font-semibold">Duration</th>
                    <th className="pb-2 pr-4 font-semibold">Access</th>
                    <th className="pb-2 pr-4 font-semibold">Subscriptions</th>
                    <th className="pb-2 pr-4 font-semibold">Status</th>
                    <th className="pb-2 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {plans.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2.5 pr-4">
                        <p className="font-semibold text-ink">{p.name}</p>
                        {p.recurring && (
                          <span className="text-[11px] text-brand-dark">Recurring</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap font-medium text-ink">
                        {formatPrice(p.priceCents, p.currency)}
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap text-muted">
                        {formatPlanDuration(p.durationDays)}
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-muted">
                        {[p.includesClasses && 'Classes', p.includesLockers && 'Lockers']
                          .filter(Boolean)
                          .join(', ') || 'Gym only'}
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap text-xs text-muted">
                        {p.activeSubscriptions} active ({p.totalSubscriptions} total)
                      </td>
                      <td className="py-2.5 pr-4">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            p.active
                              ? 'bg-emerald-50 text-emerald-800'
                              : 'bg-mist text-muted'
                          }`}
                        >
                          {p.active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-2.5 text-right">
                        <Button
                          variant="ghost"
                          disabled={togglePlanMutation.isPending}
                          onClick={() =>
                            togglePlanMutation.mutate({ id: p.id, active: !p.active })
                          }
                        >
                          {p.active ? 'Deactivate' : 'Activate'}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* TAB 3: LOCKERS */}
      {tab === 'lockers' && (
        <div className="flex flex-col gap-6">
          {/* Create lockers */}
          <Card className="grid gap-6 md:grid-cols-2">
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                const code = newLockerCode.trim();
                if (!code) return;
                createLockerMutation.mutate(code);
              }}
            >
              <div>
                <h2 className="text-base font-bold">Add a single locker</h2>
                <p className="text-xs text-muted">Letters, digits, and dashes only (e.g. A-01).</p>
              </div>
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <Field
                    label="Locker code"
                    placeholder="e.g. A-01"
                    value={newLockerCode}
                    onChange={(e) => setNewLockerCode(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" disabled={createLockerMutation.isPending}>
                  Add locker
                </Button>
              </div>
            </form>

            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                const count = Number(bulkCount);
                if (!Number.isInteger(count) || count < 1 || count > 200) return;
                createBulkMutation.mutate({ count, prefix: bulkPrefix.trim() });
              }}
            >
              <div>
                <h2 className="text-base font-bold">Bulk create lockers</h2>
                <p className="text-xs text-muted">
                  Generates sequential codes using the next available numbers.
                </p>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <div className="w-24">
                  <Field
                    label="Count"
                    type="number"
                    min={1}
                    max={200}
                    value={bulkCount}
                    onChange={(e) => setBulkCount(e.target.value)}
                    required
                  />
                </div>
                <div className="w-28">
                  <Field
                    label="Prefix"
                    placeholder="L-"
                    value={bulkPrefix}
                    onChange={(e) => setBulkPrefix(e.target.value)}
                  />
                </div>
                <Button type="submit" variant="soft" disabled={createBulkMutation.isPending}>
                  Create batch
                </Button>
              </div>
            </form>
          </Card>

          {/* Locker grid + staff actions */}
          <Card className="flex flex-col gap-5">
            <div>
              <h2 className="text-lg font-bold">Locker management</h2>
              <p className="text-xs text-muted">
                Select any locker to inspect its occupant or run an administrative action.
              </p>
            </div>

            {lockerFeedback?.type === 'err' && <Alert>{lockerFeedback.text}</Alert>}
            {lockerFeedback?.type === 'ok' && (
              <p className="rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
                {lockerFeedback.text}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setLockerFilter('ALL')}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  lockerFilter === 'ALL'
                    ? 'bg-brand text-white'
                    : 'bg-mist text-muted hover:text-ink'
                }`}
              >
                All ({summary.lockerSummary.total})
              </button>
              {LOCKER_STATUSES.map((s) => (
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
                  {LOCKER_STATUS_LABEL[s]} ({summary.lockerSummary[s]})
                </button>
              ))}
            </div>

            {filteredLockers.length === 0 ? (
              <p className="text-sm text-muted">No lockers match the selected status.</p>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6">
                {filteredLockers.map((locker) => {
                  const isSelected = locker.id === selectedLockerId;
                  return (
                    <button
                      key={locker.id}
                      type="button"
                      onClick={() => {
                        setSelectedLockerId(isSelected ? null : locker.id);
                        setLockerFeedback(null);
                      }}
                      className={`flex flex-col items-start rounded-2xl p-3 text-left ring-1 transition-all ${
                        LOCKER_TILE[locker.status]
                      } ${isSelected ? 'ring-2 ring-ink shadow-sm' : 'hover:brightness-95'}`}
                    >
                      <span className="text-sm font-bold">{locker.code}</span>
                      <span className="text-[11px] font-medium opacity-85">
                        {LOCKER_STATUS_LABEL[locker.status]}
                      </span>
                      {locker.activeReservation && (
                        <span className="mt-1 w-full truncate text-[11px] opacity-80">
                          {locker.activeReservation.user.fullName}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}

            {selectedLocker && (
              <div className="flex flex-col gap-3 rounded-2xl border border-line bg-mist/60 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-ink">
                      Locker {selectedLocker.code} · {LOCKER_STATUS_LABEL[selectedLocker.status]}
                    </h3>
                    {selectedLocker.activeReservation ? (
                      <p className="text-xs text-muted">
                        Assigned to {selectedLocker.activeReservation.user.fullName} (
                        {selectedLocker.activeReservation.user.email}) since{' '}
                        {formatDateTime(selectedLocker.activeReservation.reservedAt)}
                      </p>
                    ) : (
                      <p className="text-xs text-muted">No active reservation.</p>
                    )}
                  </div>
                  <Button variant="ghost" onClick={() => setSelectedLockerId(null)}>
                    Close
                  </Button>
                </div>

                <div className="max-w-md">
                  <Field
                    label="Reason for staff action"
                    placeholder="e.g. Lock mechanism repaired"
                    value={actionReason}
                    onChange={(e) => setActionReason(e.target.value)}
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  {(selectedLocker.status === 'RESERVED' ||
                    selectedLocker.status === 'OCCUPIED' ||
                    selectedLocker.status === 'OPEN') && (
                    <>
                      <Button
                        disabled={staffLockerMutation.isPending}
                        onClick={() => runStaffAction(selectedLocker, 'force-open')}
                      >
                        Force open
                      </Button>
                      <Button
                        variant="soft"
                        disabled={staffLockerMutation.isPending}
                        onClick={() => runStaffAction(selectedLocker, 'force-release')}
                      >
                        Force release
                      </Button>
                    </>
                  )}
                  {selectedLocker.status !== 'FAULTY' && (
                    <Button
                      variant="danger"
                      disabled={staffLockerMutation.isPending}
                      onClick={() => runStaffAction(selectedLocker, 'mark-faulty')}
                    >
                      Mark faulty
                    </Button>
                  )}
                  {selectedLocker.status === 'FAULTY' && (
                    <Button
                      disabled={staffLockerMutation.isPending}
                      onClick={() => runStaffAction(selectedLocker, 'mark-repaired')}
                    >
                      Mark repaired
                    </Button>
                  )}
                </div>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* TAB 4: AUDIT LOG */}
      {tab === 'audit' && (
        <Card className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold">Locker audit log</h2>
              <p className="text-xs text-muted">
                Append-only history of member and staff locker operations.
              </p>
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-xs">
                <span className="font-medium text-ink">Action</span>
                <select
                  value={auditActionFilter}
                  onChange={(e) =>
                    setAuditActionFilter(e.target.value as LockerAuditAction | 'ALL')
                  }
                  className="rounded-xl border border-line bg-white px-2.5 py-1.5 text-xs text-ink outline-none focus:border-brand"
                >
                  <option value="ALL">All actions</option>
                  {AUDIT_ACTIONS.map((a) => (
                    <option key={a} value={a}>
                      {AUDIT_ACTION_LABEL[a]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="font-medium text-ink">Locker</span>
                <select
                  value={auditLockerFilter}
                  onChange={(e) => setAuditLockerFilter(e.target.value)}
                  className="rounded-xl border border-line bg-white px-2.5 py-1.5 text-xs text-ink outline-none focus:border-brand"
                >
                  <option value="ALL">All lockers</option>
                  {lockers.map((l) => (
                    <option key={l.id} value={String(l.id)}>
                      {l.code}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="font-medium text-ink">Rows</span>
                <select
                  value={auditLimit}
                  onChange={(e) => setAuditLimit(Number(e.target.value))}
                  className="rounded-xl border border-line bg-white px-2.5 py-1.5 text-xs text-ink outline-none focus:border-brand"
                >
                  {[50, 100, 200].map((n) => (
                    <option key={n} value={n}>
                      Latest {n}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {auditQuery.error && <Alert>{auditQuery.error.message}</Alert>}

          {auditQuery.isPending ? (
            <p className="text-sm text-muted">Loading audit log…</p>
          ) : auditEntries.length === 0 ? (
            <p className="text-sm text-muted">No audit log entries match the selected filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                    <th className="pb-2 pr-4 font-semibold">Time</th>
                    <th className="pb-2 pr-4 font-semibold">Locker</th>
                    <th className="pb-2 pr-4 font-semibold">Action</th>
                    <th className="pb-2 pr-4 font-semibold">Transition</th>
                    <th className="pb-2 pr-4 font-semibold">Actor</th>
                    <th className="pb-2 pr-4 font-semibold">Target</th>
                    <th className="pb-2 pr-4 font-semibold">Outcome</th>
                    <th className="pb-2 font-semibold">Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {auditEntries.map((entry) => (
                    <tr key={entry.id}>
                      <td className="py-2.5 pr-4 whitespace-nowrap text-xs text-muted">
                        {formatDateTime(entry.createdAt)}
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap font-semibold text-ink">
                        {entry.locker.code}
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap">
                        <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-dark">
                          {AUDIT_ACTION_LABEL[entry.action]}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap text-xs text-muted">
                        {entry.fromStatus && entry.toStatus
                          ? `${LOCKER_STATUS_LABEL[entry.fromStatus]} → ${LOCKER_STATUS_LABEL[entry.toStatus]}`
                          : '—'}
                      </td>
                      <td className="py-2.5 pr-4 text-xs">
                        {entry.actor ? (
                          <div>
                            <p className="font-medium text-ink">{entry.actor.fullName}</p>
                            <p className="text-muted">{entry.actor.email}</p>
                          </div>
                        ) : (
                          <span className="text-muted">System (scheduled)</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-4 text-xs text-muted">
                        {entry.targetUser ? entry.targetUser.fullName : '—'}
                      </td>
                      <td className="py-2.5 pr-4 whitespace-nowrap">
                        {entry.success ? (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                            Success
                          </span>
                        ) : (
                          <span className="rounded-full bg-danger-soft px-2 py-0.5 text-[11px] font-semibold text-danger">
                            Failed
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 text-xs text-muted">{entry.reason ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
