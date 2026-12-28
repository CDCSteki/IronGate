import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/useAuth';
import { Alert } from '../components/Alert';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Field } from '../components/Field';
import { useAutoDismiss } from '../hooks/useAutoDismiss';
import {
  STATUS_LABEL,
  closeLocker,
  createLocker,
  createLockersBulk,
  forceOpenLocker,
  forceReleaseLocker,
  getMyLocker,
  listLockerGrid,
  listStaffLockers,
  markLockerFaulty,
  markLockerRepaired,
  openLocker,
  releaseLocker,
  renameLocker,
  reserveLocker,
  updateLockerLayout,
} from '../lib/lockers';
import type { GridLocker, LockerStatus, StaffLocker } from '../lib/lockers';
import { formatDateTime } from '../lib/subscriptions';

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

type StaffLockerAction = 'force-open' | 'force-release' | 'mark-faulty' | 'mark-repaired';

type DisplayLocker = GridLocker & {
  activeReservation?: {
    id: number;
    reservedAt: string;
    user: { id: number; email: string; fullName: string };
  } | null;
};

export default function LockersPage() {
  const { user } = useAuth();
  const isMember = user?.role === 'MEMBER';
  const isAdmin = user?.role === 'ADMIN';
  const canStaffAct = user?.role === 'HELPDESK' || user?.role === 'ADMIN';
  const isStaff =
    user?.role === 'HELPDESK' || user?.role === 'MANAGER' || user?.role === 'ADMIN';

  const qc = useQueryClient();

  const [selectedLockerId, setSelectedLockerId] = useState<number | null>(null);
  const [statusHighlight, setStatusHighlight] = useState<LockerStatus | 'ALL'>('ALL');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  useAutoDismiss(feedback, () => setFeedback(null), 5000);

  // Staff action state
  const [actionReason, setActionReason] = useState('');

  // Admin rename state
  const [renameCode, setRenameCode] = useState('');

  // Admin create lockers panel
  const [showCreatePanel, setShowCreatePanel] = useState(false);
  const [newLockerCode, setNewLockerCode] = useState('');
  const [bulkCount, setBulkCount] = useState('5');
  const [bulkPrefix, setBulkPrefix] = useState('L-');

  // Admin layout editor state
  const [editingLayout, setEditingLayout] = useState(false);
  const [draftPositions, setDraftPositions] = useState<Record<number, { row: number; col: number }>>(
    {},
  );
  const [extraRows, setExtraRows] = useState(0);
  const [extraCols, setExtraCols] = useState(0);
  const [pickedLockerId, setPickedLockerId] = useState<number | null>(null);
  const [draggedLockerId, setDraggedLockerId] = useState<number | null>(null);

  const memberGrid = useQuery({
    queryKey: ['lockers', 'grid'],
    queryFn: listLockerGrid,
    enabled: !isStaff,
    refetchInterval: editingLayout ? false : REFRESH_MS,
  });

  const staffGrid = useQuery({
    queryKey: ['lockers', 'staff'],
    queryFn: listStaffLockers,
    enabled: isStaff,
    refetchInterval: editingLayout ? false : REFRESH_MS,
  });

  const mine = useQuery({
    queryKey: ['lockers', 'me'],
    queryFn: getMyLocker,
    enabled: isMember,
    refetchInterval: REFRESH_MS,
  });

  const lockers: DisplayLocker[] = useMemo(() => {
    if (isStaff) {
      return (staffGrid.data ?? []).map((l: StaffLocker) => ({
        id: l.id,
        code: l.code,
        status: l.status,
        row: l.row,
        col: l.col,
        activeReservation: l.reservations[0] ?? null,
      }));
    }
    return memberGrid.data ?? [];
  }, [isStaff, staffGrid.data, memberGrid.data]);

  const refreshAll = () => {
    qc.invalidateQueries({ queryKey: ['lockers'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  // Member mutations
  const memberMutationOpts = {
    onMutate: () => setFeedback(null),
    onSuccess: (updated: GridLocker) => {
      setFeedback({
        type: 'ok',
        text: `Locker ${updated.code} is now ${STATUS_LABEL[updated.status].toLowerCase()}.`,
      });
      refreshAll();
    },
    onError: (e: Error) => {
      setFeedback({ type: 'err', text: e.message });
      refreshAll();
    },
  };
  const reserve = useMutation({ mutationFn: reserveLocker, ...memberMutationOpts });
  const open = useMutation({ mutationFn: openLocker, ...memberMutationOpts });
  const close = useMutation({ mutationFn: closeLocker, ...memberMutationOpts });
  const release = useMutation({ mutationFn: releaseLocker, ...memberMutationOpts });

  // Staff mutations
  const staffAction = useMutation({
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
    onMutate: () => setFeedback(null),
    onSuccess: (updated) => {
      setActionReason('');
      setFeedback({
        type: 'ok',
        text: `Locker ${updated.code} is now ${STATUS_LABEL[updated.status].toLowerCase()}.`,
      });
      refreshAll();
    },
    onError: (e: Error) => {
      setFeedback({ type: 'err', text: e.message });
      refreshAll();
    },
  });

  // Admin mutations
  const createSingle = useMutation({
    mutationFn: (code: string) => createLocker(code),
    onMutate: () => setFeedback(null),
    onSuccess: (created) => {
      setNewLockerCode('');
      setFeedback({ type: 'ok', text: `Created locker ${created.code}.` });
      refreshAll();
    },
    onError: (e: Error) => setFeedback({ type: 'err', text: e.message }),
  });

  const createBulk = useMutation({
    mutationFn: ({ count, prefix }: { count: number; prefix: string }) =>
      createLockersBulk(count, prefix),
    onMutate: () => setFeedback(null),
    onSuccess: (created) => {
      setFeedback({
        type: 'ok',
        text: `Created ${created.length} ${created.length === 1 ? 'locker' : 'lockers'}.`,
      });
      refreshAll();
    },
    onError: (e: Error) => setFeedback({ type: 'err', text: e.message }),
  });

  const rename = useMutation({
    mutationFn: ({ id, code }: { id: number; code: string }) => renameLocker(id, code),
    onMutate: () => setFeedback(null),
    onSuccess: (updated) => {
      setRenameCode(updated.code);
      setFeedback({ type: 'ok', text: `Renamed locker to ${updated.code}.` });
      refreshAll();
    },
    onError: (e: Error) => setFeedback({ type: 'err', text: e.message }),
  });

  const saveLayout = useMutation({
    mutationFn: (items: { id: number; row: number; col: number }[]) => updateLockerLayout(items),
    onMutate: () => setFeedback(null),
    onSuccess: () => {
      setEditingLayout(false);
      setPickedLockerId(null);
      setDraggedLockerId(null);
      setExtraRows(0);
      setExtraCols(0);
      setFeedback({ type: 'ok', text: 'Saved locker grid layout.' });
      refreshAll();
    },
    onError: (e: Error) => setFeedback({ type: 'err', text: e.message }),
  });

  const busy =
    reserve.isPending ||
    open.isPending ||
    close.isPending ||
    release.isPending ||
    staffAction.isPending ||
    rename.isPending ||
    saveLayout.isPending;

  const isLoading = isStaff ? staffGrid.isLoading : memberGrid.isLoading;
  const loadError = isStaff ? staffGrid.error : memberGrid.error;

  const counts = STATUSES.map((s) => ({ s, n: lockers.filter((l) => l.status === s).length }));
  const myLocker = mine.data?.locker ?? null;

  // Effective positions (either saved or draft while editing layout)
  const effectiveLockers = useMemo(() => {
    if (!editingLayout) return lockers;
    return lockers.map((l) => {
      const pos = draftPositions[l.id];
      return pos ? { ...l, row: pos.row, col: pos.col } : l;
    });
  }, [lockers, editingLayout, draftPositions]);

  // Grid dimensions
  const { numRows, numCols, cellMap } = useMemo(() => {
    const map = new Map<string, DisplayLocker>();
    let maxRow = 0;
    let maxCol = 0;
    for (const l of effectiveLockers) {
      map.set(`${l.row}:${l.col}`, l);
      if (l.row > maxRow) maxRow = l.row;
      if (l.col > maxCol) maxCol = l.col;
    }
    const baseRows = effectiveLockers.length > 0 ? maxRow + 1 : 0;
    const baseCols = effectiveLockers.length > 0 ? maxCol + 1 : 0;
    return {
      numRows: editingLayout ? Math.max(1, baseRows) + extraRows : baseRows,
      numCols: editingLayout ? Math.max(1, baseCols) + extraCols : baseCols,
      cellMap: map,
    };
  }, [effectiveLockers, editingLayout, extraRows, extraCols]);

  const selectedLocker = lockers.find((l) => l.id === selectedLockerId) ?? null;

  const selectLocker = (locker: DisplayLocker) => {
    if (selectedLockerId === locker.id) {
      setSelectedLockerId(null);
      return;
    }
    setSelectedLockerId(locker.id);
    setRenameCode(locker.code);
    setActionReason('');
    setFeedback(null);
  };

  const enterLayoutMode = () => {
    const initial: Record<number, { row: number; col: number }> = {};
    for (const l of lockers) {
      initial[l.id] = { row: l.row, col: l.col };
    }
    setDraftPositions(initial);
    setExtraRows(1);
    setExtraCols(1);
    setSelectedLockerId(null);
    setPickedLockerId(null);
    setDraggedLockerId(null);
    setFeedback(null);
    setEditingLayout(true);
  };

  const cancelLayoutMode = () => {
    setEditingLayout(false);
    setPickedLockerId(null);
    setDraggedLockerId(null);
    setExtraRows(0);
    setExtraCols(0);
    setFeedback(null);
  };

  const moveOrSwapTo = (lockerId: number, targetRow: number, targetCol: number) => {
    setDraftPositions((prev) => {
      const current = prev[lockerId];
      if (!current || (current.row === targetRow && current.col === targetCol)) {
        return prev;
      }
      const next = { ...prev };
      // Check if another locker currently occupies (targetRow, targetCol)
      const occupantEntry = Object.entries(prev).find(
        ([idStr, pos]) =>
          Number(idStr) !== lockerId && pos.row === targetRow && pos.col === targetCol,
      );
      if (occupantEntry) {
        next[Number(occupantEntry[0])] = { row: current.row, col: current.col };
      }
      next[lockerId] = { row: targetRow, col: targetCol };
      return next;
    });
  };

  const handleSaveLayout = () => {
    const items = effectiveLockers.map((l) => ({
      id: l.id,
      row: l.row,
      col: l.col,
    }));
    if (items.length === 0) return;
    saveLayout.mutate(items);
  };

  const runStaffAction = (locker: DisplayLocker, action: StaffLockerAction) => {
    const trimmed = actionReason.trim();
    if (trimmed.length < 3) {
      setFeedback({
        type: 'err',
        text: 'Please enter a reason (at least 3 characters) before running a locker action.',
      });
      return;
    }
    staffAction.mutate({ lockerId: locker.id, action, reason: trimmed });
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Lockers</h1>
          <p className="mt-1 text-sm text-muted">
            {editingLayout
              ? 'Drag lockers to any cell (or click a locker, then click a destination) to match the physical locker room layout.'
              : 'Select any locker to view details and available actions. Updates automatically.'}
          </p>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap gap-2">
            {!editingLayout ? (
              <>
                <Button
                  variant={showCreatePanel ? 'primary' : 'soft'}
                  onClick={() => {
                    setShowCreatePanel((v) => !v);
                    setFeedback(null);
                  }}
                >
                  {showCreatePanel ? 'Hide add lockers' : 'Add lockers'}
                </Button>
                {lockers.length > 0 && (
                  <Button variant="soft" onClick={enterLayoutMode}>
                    Rearrange layout
                  </Button>
                )}
              </>
            ) : (
              <>
                <Button
                  variant="soft"
                  onClick={() => setExtraRows((r) => r + 1)}
                  disabled={saveLayout.isPending}
                >
                  + Row
                </Button>
                <Button
                  variant="soft"
                  onClick={() => setExtraCols((c) => c + 1)}
                  disabled={saveLayout.isPending}
                >
                  + Column
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setExtraRows(0);
                    setExtraCols(0);
                  }}
                  disabled={saveLayout.isPending}
                >
                  Trim edges
                </Button>
                <Button onClick={handleSaveLayout} disabled={saveLayout.isPending}>
                  {saveLayout.isPending ? 'Saving…' : 'Save layout'}
                </Button>
                <Button variant="ghost" onClick={cancelLayoutMode} disabled={saveLayout.isPending}>
                  Cancel
                </Button>
              </>
            )}
          </div>
        )}
      </div>

      {feedback?.type === 'err' && <Alert>{feedback.text}</Alert>}
      {feedback?.type === 'ok' && (
        <p className="rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
          {feedback.text}
        </p>
      )}
      {loadError && <Alert>{loadError.message}</Alert>}

      {/* Admin: Add single or bulk lockers */}
      {isAdmin && showCreatePanel && !editingLayout && (
        <Card className="grid gap-6 md:grid-cols-2">
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              const code = newLockerCode.trim();
              if (!code) return;
              createSingle.mutate(code);
            }}
          >
            <div>
              <h2 className="text-base font-bold">Add a single locker</h2>
              <p className="text-xs text-muted">
                Letters, digits, and dashes only (e.g. A-01 or 101). Placed in the next free grid
                slot.
              </p>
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
              <Button type="submit" disabled={createSingle.isPending}>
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
              createBulk.mutate({ count, prefix: bulkPrefix.trim() });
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
              <Button type="submit" variant="soft" disabled={createBulk.isPending}>
                Create batch
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Member quick bar for their own locker */}
      {isMember && myLocker && (
        <Card className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">
              Your locker: {myLocker.code}{' '}
              <span className="text-sm font-medium text-muted">
                ({STATUS_LABEL[myLocker.status]})
              </span>
            </h2>
            {myLocker.status === 'OCCUPIED' && (
              <p className="mt-0.5 text-xs text-muted">Open your locker before releasing it.</p>
            )}
          </div>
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
        </Card>
      )}

      {/* Selected locker action panel */}
      {selectedLocker && !editingLayout && (
        <Card className="flex flex-col gap-4 border-l-4 border-brand">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-ink">
                Locker {selectedLocker.code}{' '}
                <span className="text-sm font-medium text-muted">
                  · {STATUS_LABEL[selectedLocker.status]}
                </span>
              </h2>
              {isStaff && (
                <p className="mt-0.5 text-xs text-muted">
                  {selectedLocker.activeReservation
                    ? `Assigned to ${selectedLocker.activeReservation.user.fullName} (${selectedLocker.activeReservation.user.email}) since ${formatDateTime(selectedLocker.activeReservation.reservedAt)}`
                    : 'No active reservation.'}
                </p>
              )}
              {isMember && (
                <p className="mt-0.5 text-xs text-muted">
                  {myLocker?.id === selectedLocker.id
                    ? 'This is your currently reserved locker.'
                    : selectedLocker.status === 'FREE'
                      ? myLocker
                        ? `You already have locker ${myLocker.code}. Release it first to reserve another.`
                        : 'Available to reserve (active subscription required).'
                      : selectedLocker.status === 'FAULTY'
                        ? 'This locker is currently out of service.'
                        : 'This locker is currently in use.'}
                </p>
              )}
            </div>
            <Button variant="ghost" onClick={() => setSelectedLockerId(null)}>
              Close
            </Button>
          </div>

          {/* Member actions */}
          {isMember && (
            <div className="flex flex-wrap gap-2">
              {selectedLocker.status === 'FREE' && !myLocker && (
                <Button disabled={busy} onClick={() => reserve.mutate(selectedLocker.id)}>
                  Reserve locker
                </Button>
              )}
              {myLocker?.id === selectedLocker.id && (
                <>
                  {(selectedLocker.status === 'RESERVED' ||
                    selectedLocker.status === 'OCCUPIED') && (
                    <Button disabled={busy} onClick={() => open.mutate(selectedLocker.id)}>
                      Open locker
                    </Button>
                  )}
                  {selectedLocker.status === 'OPEN' && (
                    <Button disabled={busy} onClick={() => close.mutate(selectedLocker.id)}>
                      Close locker
                    </Button>
                  )}
                  {(selectedLocker.status === 'RESERVED' || selectedLocker.status === 'OPEN') && (
                    <Button
                      variant="soft"
                      disabled={busy}
                      onClick={() => release.mutate(selectedLocker.id)}
                    >
                      Release locker
                    </Button>
                  )}
                </>
              )}
            </div>
          )}

          {/* Staff (HELPDESK / ADMIN) actions */}
          {canStaffAct && (
            <div className="flex flex-col gap-3">
              <div className="max-w-md">
                <Field
                  label="Reason for staff action"
                  placeholder="e.g. Member forgot items inside"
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
                      disabled={busy}
                      onClick={() => runStaffAction(selectedLocker, 'force-open')}
                    >
                      Force open
                    </Button>
                    <Button
                      variant="soft"
                      disabled={busy}
                      onClick={() => runStaffAction(selectedLocker, 'force-release')}
                    >
                      Force release
                    </Button>
                  </>
                )}
                {selectedLocker.status !== 'FAULTY' && (
                  <Button
                    variant="danger"
                    disabled={busy}
                    onClick={() => runStaffAction(selectedLocker, 'mark-faulty')}
                  >
                    Mark faulty
                  </Button>
                )}
                {selectedLocker.status === 'FAULTY' && (
                  <Button
                    disabled={busy}
                    onClick={() => runStaffAction(selectedLocker, 'mark-repaired')}
                  >
                    Mark repaired
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* Admin rename */}
          {isAdmin && (
            <form
              className="flex flex-wrap items-end gap-2 border-t border-line pt-3"
              onSubmit={(e) => {
                e.preventDefault();
                const code = renameCode.trim();
                if (!code || code.toUpperCase() === selectedLocker.code) return;
                rename.mutate({ id: selectedLocker.id, code });
              }}
            >
              <div className="w-56">
                <Field
                  label="Rename locker code"
                  placeholder="e.g. 101 or A-01"
                  value={renameCode}
                  onChange={(e) => setRenameCode(e.target.value)}
                  required
                />
              </div>
              <Button
                type="submit"
                variant="soft"
                disabled={
                  busy ||
                  !renameCode.trim() ||
                  renameCode.trim().toUpperCase() === selectedLocker.code
                }
              >
                Rename locker
              </Button>
            </form>
          )}
        </Card>
      )}

      {/* Physical locker grid */}
      <Card className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter highlight by status">
            <button
              type="button"
              onClick={() => setStatusHighlight('ALL')}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                statusHighlight === 'ALL'
                  ? 'bg-brand text-white'
                  : 'bg-mist text-muted hover:text-ink'
              }`}
            >
              All ({lockers.length})
            </button>
            {counts.map(({ s, n }) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusHighlight(s)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                  statusHighlight === s
                    ? 'bg-brand text-white'
                    : 'bg-mist text-muted hover:text-ink'
                }`}
              >
                <span aria-hidden="true" className={`h-2 w-2 rounded-full ${DOT[s]}`} />
                {STATUS_LABEL[s]} ({n})
              </button>
            ))}
          </div>

          {editingLayout && (
            <span className="rounded-full bg-honey/30 px-3 py-1 text-xs font-semibold text-ink">
              {pickedLockerId
                ? `Moving ${lockers.find((l) => l.id === pickedLockerId)?.code ?? ''} — click any cell to place or swap`
                : 'Layout edit mode'}
            </span>
          )}
        </div>

        {isLoading && <p className="text-muted">Loading lockers…</p>}
        {!isLoading && lockers.length === 0 && (
          <p className="text-sm text-muted">
            No lockers have been created yet.{' '}
            {isAdmin ? 'Use "Add lockers" above to create your first lockers.' : 'An admin can add them.'}
          </p>
        )}

        {numRows > 0 && numCols > 0 && (
          <div className="-m-1.5 overflow-x-auto p-1.5">
            <div
              className="grid gap-2.5"
              style={{
                gridTemplateColumns: `repeat(${numCols}, minmax(92px, 1fr))`,
              }}
            >
              {Array.from({ length: numRows }, (_, row) =>
                Array.from({ length: numCols }, (_, col) => {
                  const key = `${row}:${col}`;
                  const locker = cellMap.get(key);

                  if (!locker) {
                    if (!editingLayout) {
                      return <div key={key} className="min-h-[72px]" aria-hidden="true" />;
                    }
                    return (
                      <button
                        key={key}
                        type="button"
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (draggedLockerId !== null) {
                            moveOrSwapTo(draggedLockerId, row, col);
                            setDraggedLockerId(null);
                          }
                        }}
                        onClick={() => {
                          if (pickedLockerId !== null) {
                            moveOrSwapTo(pickedLockerId, row, col);
                            setPickedLockerId(null);
                          }
                        }}
                        aria-label={`Empty slot row ${row + 1} column ${col + 1}`}
                        className={`flex min-h-[72px] items-center justify-center rounded-xl border-2 border-dashed text-xs transition-colors ${
                          pickedLockerId !== null
                            ? 'border-brand/60 bg-brand-soft/30 text-brand-dark hover:bg-brand-soft/60'
                            : 'border-line bg-mist/40 text-muted/60 hover:border-brand/40'
                        }`}
                      >
                        {pickedLockerId !== null ? 'Place here' : ''}
                      </button>
                    );
                  }

                  const mineTile = myLocker?.id === locker.id;
                  const isSelected = selectedLockerId === locker.id;
                  const isPicked = pickedLockerId === locker.id;
                  const dimmed =
                    statusHighlight !== 'ALL' && locker.status !== statusHighlight;

                  return (
                    <button
                      key={key}
                      type="button"
                      draggable={editingLayout}
                      onDragStart={() => {
                        if (!editingLayout) return;
                        setDraggedLockerId(locker.id);
                      }}
                      onDragEnd={() => setDraggedLockerId(null)}
                      onDragOver={(e) => {
                        if (editingLayout) e.preventDefault();
                      }}
                      onDrop={(e) => {
                        if (!editingLayout) return;
                        e.preventDefault();
                        if (draggedLockerId !== null && draggedLockerId !== locker.id) {
                          moveOrSwapTo(draggedLockerId, row, col);
                          setDraggedLockerId(null);
                        }
                      }}
                      onClick={() => {
                        if (editingLayout) {
                          if (pickedLockerId === null) {
                            setPickedLockerId(locker.id);
                          } else if (pickedLockerId === locker.id) {
                            setPickedLockerId(null);
                          } else {
                            moveOrSwapTo(pickedLockerId, row, col);
                            setPickedLockerId(null);
                          }
                          return;
                        }
                        selectLocker(locker);
                      }}
                      aria-label={`Locker ${locker.code}, ${STATUS_LABEL[locker.status]}`}
                      className={`flex min-h-[72px] w-full flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-2.5 text-sm font-bold ring-1 transition-all hover:brightness-95 ${
                        TILE[locker.status]
                      } ${editingLayout ? 'cursor-grab active:cursor-grabbing' : ''} ${
                        mineTile || isSelected || isPicked
                          ? 'ring-2 ring-ink shadow-sm'
                          : ''
                      } ${dimmed ? 'opacity-30' : ''}`}
                    >
                      <span className="truncate max-w-full">{locker.code}</span>
                      <span className="text-[11px] font-medium opacity-85">
                        {mineTile ? 'Yours' : STATUS_LABEL[locker.status]}
                      </span>
                      {isStaff && locker.activeReservation && (
                        <span className="w-full truncate text-center text-[10px] font-normal opacity-80">
                          {locker.activeReservation.user.fullName}
                        </span>
                      )}
                    </button>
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
