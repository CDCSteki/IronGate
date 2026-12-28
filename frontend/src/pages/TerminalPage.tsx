import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Html5Qrcode } from 'html5-qrcode';
import { Alert } from '../components/Alert';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Field } from '../components/Field';
import { useAutoDismiss } from '../hooks/useAutoDismiss';
import {
  listOpenVisits,
  listRecentVisits,
  manualOverride,
  scanQrToken,
  triggerAutoCheckout,
} from '../lib/checkin';
import type { ScanAction, ScanResult } from '../lib/checkin';

type Feedback =
  | { kind: 'scan'; result: ScanResult }
  | { kind: 'info'; message: string }
  | { kind: 'error'; message: string };

const SCAN_COOLDOWN_MS = 4000;
const SCANNER_ELEMENT_ID = 'terminal-qr-scanner';

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function TerminalPage() {
  const qc = useQueryClient();
  const lastScanRef = useRef<{ token: string; at: number } | null>(null);
  const scanPendingRef = useRef(false);
  const overrideSectionRef = useRef<HTMLDivElement>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualToken, setManualToken] = useState('');

  const [overrideEmail, setOverrideEmail] = useState('');
  const [overrideAction, setOverrideAction] = useState<'AUTO' | ScanAction>('AUTO');
  const [overrideReason, setOverrideReason] = useState('');

  const [feedback, setFeedback] = useState<Feedback | null>(null);
  useAutoDismiss(feedback, () => setFeedback(null), 6000);
  const [scanPopup, setScanPopup] = useState<ScanResult | null>(null);
  useAutoDismiss(scanPopup, () => setScanPopup(null), 5000);
  const [confirmAutoCheckout, setConfirmAutoCheckout] = useState(false);

  useEffect(() => {
    if (!scanPopup) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setScanPopup(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [scanPopup]);

  const openVisits = useQuery({
    queryKey: ['checkin', 'open'],
    queryFn: listOpenVisits,
    refetchInterval: 15_000,
  });

  const recentVisits = useQuery({
    queryKey: ['checkin', 'visits'],
    queryFn: listRecentVisits,
    refetchInterval: 15_000,
  });

  const refreshVisitLists = () => {
    qc.invalidateQueries({ queryKey: ['checkin', 'open'] });
    qc.invalidateQueries({ queryKey: ['checkin', 'visits'] });
  };

  const scanMutation = useMutation({
    mutationFn: (token: string) => scanQrToken(token),
    onMutate: () => {
      scanPendingRef.current = true;
    },
    onSuccess: (result) => {
      setFeedback({ kind: 'scan', result });
      setScanPopup(result);
      setManualToken('');
      refreshVisitLists();
    },
    onError: (err: Error) => {
      setFeedback({ kind: 'error', message: err.message });
    },
    onSettled: () => {
      scanPendingRef.current = false;
    },
  });

  const overrideMutation = useMutation({
    mutationFn: manualOverride,
    onSuccess: (result) => {
      setFeedback({ kind: 'scan', result });
      setScanPopup(result);
      setOverrideEmail('');
      setOverrideReason('');
      setOverrideAction('AUTO');
      refreshVisitLists();
    },
    onError: (err: Error) => {
      setFeedback({ kind: 'error', message: err.message });
    },
  });

  const autoCheckoutMutation = useMutation({
    mutationFn: triggerAutoCheckout,
    onSuccess: ({ checkedOutCount }) => {
      setConfirmAutoCheckout(false);
      setFeedback({
        kind: 'info',
        message:
          checkedOutCount === 0
            ? 'No open visits to close.'
            : `Automatically checked out ${checkedOutCount} open ${checkedOutCount === 1 ? 'visit' : 'visits'}.`,
      });
      refreshVisitLists();
    },
    onError: (err: Error) => {
      setConfirmAutoCheckout(false);
      setFeedback({ kind: 'error', message: err.message });
    },
  });

  const scanMutateRef = useRef(scanMutation.mutate);
  useEffect(() => {
    scanMutateRef.current = scanMutation.mutate;
  }, [scanMutation.mutate]);

  // Mount Html5Qrcode only after the visible container is in the DOM
  useEffect(() => {
    if (!cameraOpen) return;

    let cancelled = false;
    const scanner = new Html5Qrcode(SCANNER_ELEMENT_ID);

    async function init() {
      setCameraStarting(true);
      setCameraError(null);
      try {
        const cameras = await Html5Qrcode.getCameras().catch(() => []);
        if (cancelled) return;

        const preferred =
          cameras.find((c) => /back|rear|environment/i.test(c.label)) ?? cameras[0];
        const cameraConfig = preferred ? preferred.id : { facingMode: 'environment' };

        await scanner.start(
          cameraConfig,
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decodedText) => {
            const token = decodedText.trim();
            const now = Date.now();
            if (scanPendingRef.current) return;
            if (
              lastScanRef.current &&
              lastScanRef.current.token === token &&
              now - lastScanRef.current.at < SCAN_COOLDOWN_MS
            ) {
              return;
            }
            lastScanRef.current = { token, at: now };
            scanMutateRef.current(token);
          },
          () => {
            // Ignore per-frame decode misses
          },
        );

        if (cancelled) {
          await scanner.stop().catch(() => undefined);
          scanner.clear();
          return;
        }
        setCameraStarting(false);
      } catch (err) {
        if (cancelled) return;
        setCameraStarting(false);
        setCameraOpen(false);
        setCameraError(
          err instanceof Error
            ? `Could not access camera: ${err.message}`
            : 'Could not access camera. You can still paste or scan a token below.',
        );
      }
    }

    void init();

    return () => {
      cancelled = true;
      setCameraStarting(false);
      Promise.resolve(scanner.isScanning ? scanner.stop() : undefined)
        .catch(() => undefined)
        .finally(() => {
          try {
            scanner.clear();
          } catch {
            // ignore
          }
        });
    };
  }, [cameraOpen]);

  function handleTokenSubmit(e: FormEvent) {
    e.preventDefault();
    const token = manualToken.trim();
    if (!token) return;
    scanMutation.mutate(token);
  }

  function handleOverrideSubmit(e: FormEvent) {
    e.preventDefault();
    overrideMutation.mutate({
      email: overrideEmail.trim(),
      reason: overrideReason.trim(),
      action: overrideAction === 'AUTO' ? undefined : overrideAction,
    });
  }

  function prepareManualCheckOut(email: string) {
    setOverrideEmail(email);
    setOverrideAction('CHECK_OUT');
    setOverrideReason('');
    overrideSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  const insideCount = openVisits.data?.length ?? 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Entrance terminal</h1>
          <p className="text-sm text-muted">
            Scan member QR codes or record a manual override. Open visits auto check out daily at 23:00.
          </p>
        </div>
        <span className="rounded-full bg-brand-soft px-3.5 py-1.5 text-sm font-semibold text-brand-dark">
          {insideCount} {insideCount === 1 ? 'member' : 'members'} inside
        </span>
      </div>

      {feedback && (
        <div aria-live="polite">
          {feedback.kind === 'error' && (
            <div
              className="flex items-start justify-between gap-3 rounded-2xl bg-danger-soft px-4 py-3.5 text-danger ring-1 ring-danger/20"
              role="alert"
            >
              <div>
                <p className="font-semibold">Access denied</p>
                <p className="text-sm">{feedback.message}</p>
              </div>
              <Button variant="ghost" onClick={() => setFeedback(null)} className="shrink-0 px-2.5 py-1 text-xs">
                Dismiss
              </Button>
            </div>
          )}

          {feedback.kind === 'info' && (
            <div
              className="flex items-start justify-between gap-3 rounded-2xl bg-brand-soft px-4 py-3.5 text-brand-dark ring-1 ring-brand/20"
              role="status"
            >
              <p className="text-sm font-medium">{feedback.message}</p>
              <Button variant="ghost" onClick={() => setFeedback(null)} className="shrink-0 px-2.5 py-1 text-xs">
                Dismiss
              </Button>
            </div>
          )}

          {feedback.kind === 'scan' && (
            <div
              role="status"
              className="flex items-start justify-between gap-3 rounded-2xl bg-brand-soft px-4 py-4 text-brand-dark ring-1 ring-brand/25"
            >
              <div className="flex items-center gap-3.5">
                <Avatar
                  name={feedback.result.member.fullName}
                  avatarUrl={feedback.result.member.avatarUrl}
                  size="lg"
                />
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-brand px-2.5 py-0.5 text-xs font-bold text-white">
                      {feedback.result.action === 'CHECK_IN' ? 'CHECKED IN' : 'CHECKED OUT'}
                    </span>
                    {feedback.result.override && (
                      <span className="rounded-full bg-honey/35 px-2.5 py-0.5 text-xs font-semibold text-ink">
                        Manual override
                      </span>
                    )}
                  </div>
                  <p className="text-base font-bold text-ink">{feedback.result.member.fullName}</p>
                  <p className="text-xs text-muted">
                    {feedback.result.member.email} ·{' '}
                    {feedback.result.action === 'CHECK_IN'
                      ? `Entered at ${formatTime(feedback.result.visit.checkInAt)}`
                      : `In ${formatTime(feedback.result.visit.checkInAt)} → Out ${
                          feedback.result.visit.checkOutAt
                            ? formatTime(feedback.result.visit.checkOutAt)
                            : 'now'
                        }`}
                  </p>
                  {feedback.result.visit.overrideReason && (
                    <p className="text-xs text-ink">
                      <span className="font-semibold">Reason:</span> {feedback.result.visit.overrideReason}
                    </p>
                  )}
                </div>
              </div>
              <Button variant="ghost" onClick={() => setFeedback(null)} className="shrink-0 px-2.5 py-1 text-xs">
                Dismiss
              </Button>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold">QR scanner</h2>
              <p className="text-xs text-muted">Automatically decides between check-in and check-out.</p>
            </div>
            {cameraOpen ? (
              <Button variant="soft" onClick={() => setCameraOpen(false)}>
                Stop camera
              </Button>
            ) : (
              <Button onClick={() => setCameraOpen(true)}>Start camera</Button>
            )}
          </div>

          {cameraError && <Alert>{cameraError}</Alert>}

          {cameraOpen ? (
            <div className="relative overflow-hidden rounded-2xl border border-line bg-mist">
              {cameraStarting && (
                <p className="px-4 py-8 text-center text-sm text-muted">Starting camera…</p>
              )}
              <div id={SCANNER_ELEMENT_ID} className="w-full" />
            </div>
          ) : (
            <div className="flex min-h-[120px] items-center justify-center rounded-2xl border border-dashed border-line bg-mist px-4 text-center text-sm text-muted">
              Click “Start camera” to scan with a webcam, or enter a QR token below.
            </div>
          )}

          <form onSubmit={handleTokenSubmit} className="flex flex-col gap-3 border-t border-line pt-4">
            <Field
              label="QR token (scanner input or paste)"
              value={manualToken}
              onChange={(e) => setManualToken(e.target.value)}
              placeholder="IG1.12.59600000...."
              autoComplete="off"
              required
            />
            <Button type="submit" disabled={scanMutation.isPending || !manualToken.trim()}>
              {scanMutation.isPending ? 'Verifying…' : 'Verify QR token'}
            </Button>
          </form>
        </Card>

        <div ref={overrideSectionRef}>
          <Card className="flex h-full flex-col gap-4">
            <div>
              <h2 className="text-lg font-bold">Manual override</h2>
              <p className="text-xs text-muted">
                Check a member in or out without a QR code. Auto chooses based on whether they are currently inside.
              </p>
            </div>

            <form onSubmit={handleOverrideSubmit} className="flex flex-col gap-3.5">
              <Field
                label="Member email"
                type="email"
                value={overrideEmail}
                onChange={(e) => setOverrideEmail(e.target.value)}
                placeholder="member@example.com"
                required
              />

              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">Action</span>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { value: 'AUTO', label: 'Auto' },
                      { value: 'CHECK_IN', label: 'Check in' },
                      { value: 'CHECK_OUT', label: 'Check out' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setOverrideAction(opt.value)}
                      className={`rounded-xl border px-3 py-2 text-sm font-medium transition-colors ${
                        overrideAction === opt.value
                          ? 'border-brand bg-brand-soft text-brand-dark'
                          : 'border-line bg-white text-muted hover:text-ink'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <Field
                label="Override reason"
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="e.g. Phone battery dead, forgot to scan out"
                minLength={3}
                maxLength={300}
                required
              />

              <Button
                type="submit"
                disabled={
                  overrideMutation.isPending ||
                  !overrideEmail.trim() ||
                  overrideReason.trim().length < 3
                }
              >
                {overrideMutation.isPending ? 'Applying…' : 'Apply manual override'}
              </Button>
            </form>
          </Card>
        </div>
      </div>

      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">Currently inside</h2>
            <p className="text-xs text-muted">
              Refreshes every 15 seconds. All remaining visits close automatically at 23:00.
            </p>
          </div>
          <Button
            variant="danger"
            disabled={insideCount === 0 || autoCheckoutMutation.isPending}
            onClick={() => setConfirmAutoCheckout(true)}
          >
            Run closing check-out
          </Button>
        </div>

        {openVisits.isLoading && <p className="text-sm text-muted">Loading open visits…</p>}
        {openVisits.error && <Alert>{openVisits.error.message}</Alert>}

        {openVisits.data && openVisits.data.length === 0 && (
          <p className="rounded-2xl bg-mist px-4 py-6 text-center text-sm text-muted">
            No members are currently checked in.
          </p>
        )}

        {openVisits.data && openVisits.data.length > 0 && (
          <ul className="divide-y divide-line">
            {openVisits.data.map((visit) => (
              <li
                key={visit.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="flex items-center gap-3">
                  <Avatar
                    name={visit.user.fullName}
                    avatarUrl={visit.user.avatarUrl}
                    size="md"
                  />
                  <div className="flex flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">{visit.user.fullName}</span>
                      {visit.overrideReason && (
                        <span className="rounded-full bg-honey/35 px-2 py-0.5 text-xs font-medium text-ink">
                          Override
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted">
                      {visit.user.email} · Checked in at {formatTime(visit.checkInAt)}
                    </p>
                    {visit.overrideReason && (
                      <p className="text-xs text-muted">Reason: {visit.overrideReason}</p>
                    )}
                  </div>
                </div>
                <Button variant="soft" onClick={() => prepareManualCheckOut(visit.user.email)}>
                  Manual check-out
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="flex flex-col gap-4">
        <div>
          <h2 className="text-lg font-bold">Recent visit log</h2>
          <p className="text-xs text-muted">
            Latest 25 check-ins and check-outs recorded in the database.
          </p>
        </div>

        {recentVisits.isLoading && <p className="text-sm text-muted">Loading visit log…</p>}
        {recentVisits.error && <Alert>{recentVisits.error.message}</Alert>}

        {recentVisits.data && recentVisits.data.length === 0 && (
          <p className="rounded-2xl bg-mist px-4 py-6 text-center text-sm text-muted">
            No visits recorded yet.
          </p>
        )}

        {recentVisits.data && recentVisits.data.length > 0 && (
          <ul className="divide-y divide-line">
            {recentVisits.data.map((visit) => (
              <li
                key={visit.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="flex items-center gap-3">
                  <Avatar
                    name={visit.user.fullName}
                    avatarUrl={visit.user.avatarUrl}
                    size="sm"
                  />
                  <div className="flex flex-col gap-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-ink">{visit.user.fullName}</span>
                      {!visit.checkOutAt ? (
                        <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-semibold text-brand-dark">
                          Inside
                        </span>
                      ) : visit.autoCheckedOut ? (
                        <span className="rounded-full bg-mist px-2 py-0.5 text-xs font-medium text-muted ring-1 ring-line">
                          Auto check-out
                        </span>
                      ) : (
                        <span className="rounded-full bg-mist px-2 py-0.5 text-xs font-medium text-muted ring-1 ring-line">
                          Checked out
                        </span>
                      )}
                      {visit.overrideReason && (
                        <span className="rounded-full bg-honey/35 px-2 py-0.5 text-xs font-medium text-ink">
                          Override
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted">
                      {visit.user.email} · In {formatDateTime(visit.checkInAt)}
                      {visit.checkOutAt ? ` → Out ${formatDateTime(visit.checkOutAt)}` : ''}
                    </p>
                    {visit.overrideReason && (
                      <p className="text-xs text-muted">Reason: {visit.overrideReason}</p>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {scanPopup && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Member scan verification"
          onClick={() => setScanPopup(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-sm flex-col items-center gap-4 rounded-3xl bg-white p-7 text-center shadow-xl ring-1 ring-line"
          >
            <div className="flex flex-wrap items-center justify-center gap-2">
              <span
                className={`rounded-full px-3.5 py-1 text-xs font-bold tracking-wide text-white ${
                  scanPopup.action === 'CHECK_IN' ? 'bg-emerald-600' : 'bg-brand'
                }`}
              >
                {scanPopup.action === 'CHECK_IN' ? 'CHECKED IN' : 'CHECKED OUT'}
              </span>
              {scanPopup.override && (
                <span className="rounded-full bg-honey/35 px-3 py-1 text-xs font-semibold text-ink">
                  Manual override
                </span>
              )}
            </div>

            <Avatar
              name={scanPopup.member.fullName}
              avatarUrl={scanPopup.member.avatarUrl}
              size="xl"
              className="h-28 w-28 ring-4 ring-brand-soft"
            />

            <div>
              <p className="text-xl font-bold text-ink">{scanPopup.member.fullName}</p>
              <p className="mt-0.5 text-sm text-muted">{scanPopup.member.email}</p>
              <p className="mt-2 text-xs font-medium text-muted">
                {scanPopup.action === 'CHECK_IN'
                  ? `Entered at ${formatTime(scanPopup.visit.checkInAt)}`
                  : `In ${formatTime(scanPopup.visit.checkInAt)} → Out ${
                      scanPopup.visit.checkOutAt ? formatTime(scanPopup.visit.checkOutAt) : 'now'
                    }`}
              </p>
              {scanPopup.visit.overrideReason && (
                <p className="mt-1.5 text-xs text-ink">
                  <span className="font-semibold">Reason:</span> {scanPopup.visit.overrideReason}
                </p>
              )}
            </div>

            <Button variant="soft" onClick={() => setScanPopup(null)} className="w-full">
              Close
            </Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmAutoCheckout}
        title="Run closing-time check-out?"
        confirmLabel="Check out all"
        danger
        busy={autoCheckoutMutation.isPending}
        onConfirm={() => autoCheckoutMutation.mutate()}
        onClose={() => setConfirmAutoCheckout(false)}
      >
        This will immediately check out all {insideCount}{' '}
        {insideCount === 1 ? 'member' : 'members'} currently inside and mark their visits as
        automatically closed.
      </ConfirmDialog>
    </div>
  );
}
