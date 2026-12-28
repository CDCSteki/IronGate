import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Role } from '../auth/auth-context';
import { useAuth } from '../auth/useAuth';
import { Alert } from '../components/Alert';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Field } from '../components/Field';
import { useAutoDismiss } from '../hooks/useAutoDismiss';
import { getAdminDashboard, updateUserRole } from '../lib/dashboards';
import {
  AUDIT_ACTION_LABEL,
  STATUS_LABEL as LOCKER_STATUS_LABEL,
  listLockerAuditLog,
} from '../lib/lockers';
import type { LockerAuditAction } from '../lib/lockers';
import { formatDuration as formatPlanDuration, formatPrice, updatePlan } from '../lib/plans';
import { formatDate, formatDateTime } from '../lib/subscriptions';

type AdminTab = 'users' | 'plans' | 'audit';

const ROLES: Role[] = ['MEMBER', 'INSTRUCTOR', 'HELPDESK', 'MANAGER', 'ADMIN'];

const ROLE_LABEL: Record<Role, string> = {
  MEMBER: 'Member',
  INSTRUCTOR: 'Instructor',
  HELPDESK: 'Help desk',
  MANAGER: 'Manager',
  ADMIN: 'Admin',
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
  useAutoDismiss(userFeedback, () => setUserFeedback(null), 5000);

  // Plans tab state
  const [planError, setPlanError] = useState<string | null>(null);
  useAutoDismiss(planError, () => setPlanError(null), 5000);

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

  const auditEntries = tab === 'audit' ? (auditQuery.data ?? recentAuditLog) : recentAuditLog;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Admin dashboard</h1>
          <p className="mt-1 text-sm text-muted">
            Manage users, subscription plans, and inspect the locker audit log.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/lockers">
            <Button variant="soft">Manage lockers</Button>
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
                          <div className="flex items-center gap-2.5">
                            <Avatar name={u.fullName} avatarUrl={u.avatarUrl} size="sm" />
                            <div>
                              <p className="font-semibold text-ink">
                                {u.fullName}{' '}
                                {isSelf && (
                                  <span className="ml-1 rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-semibold text-brand-dark">
                                    You
                                  </span>
                                )}
                              </p>
                              <p className="text-xs text-muted">{u.email}</p>
                            </div>
                          </div>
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

      {/* TAB 3: AUDIT LOG */}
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
