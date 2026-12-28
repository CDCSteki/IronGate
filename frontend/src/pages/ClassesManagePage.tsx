import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/useAuth';
import { Alert } from '../components/Alert';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Field } from '../components/Field';
import {
  cancelSession,
  createClassType,
  createSession,
  deleteSession,
  listAllClassTypes,
  listInstructors,
  listMySessions,
  listSessions,
  updateClassType,
  updateSession,
} from '../lib/classes';
import type {
  ClassSession,
  ClassSessionInput,
  ClassType,
  ClassTypeInput,
  InstructorOption,
} from '../lib/classes';

function Chip({
  children,
  tone = 'brand',
}: {
  children: string;
  tone?: 'brand' | 'muted' | 'danger';
}) {
  const styles = {
    brand: 'bg-brand-soft text-brand-dark',
    muted: 'bg-line text-muted',
    danger: 'bg-danger-soft text-danger',
  };
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${styles[tone]}`}>
      {children}
    </span>
  );
}

function toDatetimeLocal(iso: string) {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatSessionTime(startsAt: string, endsAt: string) {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  const dateStr = start.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
  const timeFmt: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' };
  return `${dateStr} · ${start.toLocaleTimeString('en-GB', timeFmt)} – ${end.toLocaleTimeString('en-GB', timeFmt)}`;
}

function ClassTypeForm({
  classType,
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  classType?: ClassType;
  busy: boolean;
  error?: string;
  onSubmit: (input: ClassTypeInput) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(classType?.name ?? '');
  const [durationMin, setDurationMin] = useState(String(classType?.durationMin ?? 60));
  const [description, setDescription] = useState(classType?.description ?? '');

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    onSubmit({
      name: name.trim(),
      durationMin: Number(durationMin),
      description: description.trim() || undefined,
    });
  }

  return (
    <Card>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <h2 className="text-lg font-bold">{classType ? 'Edit class type' : 'New class type'}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            minLength={2}
            maxLength={60}
          />
          <Field
            label="Default duration (minutes)"
            type="number"
            min={5}
            max={480}
            step={5}
            value={durationMin}
            onChange={(e) => setDurationMin(e.target.value)}
            required
          />
        </div>
        <Field
          label="Description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={300}
        />
        {error && <Alert>{error}</Alert>}
        <div className="flex gap-2">
          <Button disabled={busy}>
            {busy ? 'Saving...' : classType ? 'Save changes' : 'Create class type'}
          </Button>
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  );
}

function SessionForm({
  session,
  canManageAll,
  classTypes,
  instructors,
  busy,
  error,
  onSubmit,
  onCancel,
}: {
  session?: ClassSession;
  canManageAll: boolean;
  classTypes: ClassType[];
  instructors: InstructorOption[];
  busy: boolean;
  error?: string;
  onSubmit: (input: ClassSessionInput) => void;
  onCancel: () => void;
}) {
  const typeSelectId = useId();
  const instructorSelectId = useId();

  const selectableTypes = classTypes.filter((t) => t.active || t.id === session?.classTypeId);
  const [classTypeId, setClassTypeId] = useState(
    String(session?.classTypeId ?? selectableTypes[0]?.id ?? ''),
  );
  const [instructorId, setInstructorId] = useState(
    String(session?.instructorId ?? instructors[0]?.id ?? ''),
  );
  const [startsAt, setStartsAt] = useState(session ? toDatetimeLocal(session.startsAt) : '');
  const [endsAt, setEndsAt] = useState(session ? toDatetimeLocal(session.endsAt) : '');
  const [capacity, setCapacity] = useState(String(session?.capacity ?? 15));

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    onSubmit({
      classTypeId: Number(classTypeId),
      ...(canManageAll && instructorId ? { instructorId: Number(instructorId) } : {}),
      startsAt: new Date(startsAt).toISOString(),
      ...(endsAt ? { endsAt: new Date(endsAt).toISOString() } : {}),
      capacity: Number(capacity),
    });
  }

  return (
    <Card>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <h2 className="text-lg font-bold">{session ? 'Edit session' : 'Schedule session'}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={typeSelectId} className="text-sm font-medium">
              Class type
            </label>
            <select
              id={typeSelectId}
              value={classTypeId}
              onChange={(e) => setClassTypeId(e.target.value)}
              required
              className="rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm focus-visible:border-brand"
            >
              {selectableTypes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.durationMin} min)
                </option>
              ))}
            </select>
          </div>

          {canManageAll && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={instructorSelectId} className="text-sm font-medium">
                Instructor
              </label>
              <select
                id={instructorSelectId}
                value={instructorId}
                onChange={(e) => setInstructorId(e.target.value)}
                required
                className="rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm focus-visible:border-brand"
              >
                {instructors.length === 0 && <option value="">No instructors found</option>}
                {instructors.map((inst) => (
                  <option key={inst.id} value={inst.id}>
                    {inst.fullName}
                  </option>
                ))}
              </select>
            </div>
          )}

          <Field
            label="Starts at"
            type="datetime-local"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
            required
          />
          <Field
            label="Ends at (optional)"
            type="datetime-local"
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
          />
          <Field
            label="Capacity"
            type="number"
            min={1}
            max={500}
            step={1}
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
            required
          />
        </div>

        <p className="text-xs text-muted">
          Leave "Ends at" empty to use the class type's default duration.
        </p>

        {error && <Alert>{error}</Alert>}

        <div className="flex gap-2">
          <Button disabled={busy || selectableTypes.length === 0 || (canManageAll && instructors.length === 0)}>
            {busy ? 'Saving...' : session ? 'Save changes' : 'Schedule session'}
          </Button>
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  );
}

export default function ClassesManagePage() {
  const { user } = useAuth();
  const canManageAll = user?.role === 'ADMIN' || user?.role === 'MANAGER';
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<'sessions' | 'types'>('sessions');
  const [editingType, setEditingType] = useState<ClassType | 'new' | null>(null);
  const [editingSession, setEditingSession] = useState<ClassSession | 'new' | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    kind: 'cancel' | 'delete';
    session: ClassSession;
  } | null>(null);

  const types = useQuery({ queryKey: ['class-types', 'all'], queryFn: listAllClassTypes });
  const instructors = useQuery({
    queryKey: ['class-instructors'],
    queryFn: listInstructors,
    enabled: canManageAll,
  });
  const sessions = useQuery({
    queryKey: ['class-sessions', canManageAll ? 'all' : 'mine'],
    queryFn: () =>
      canManageAll ? listSessions({ includeCanceled: true }) : listMySessions(),
  });

  const saveType = useMutation({
    mutationFn: (input: ClassTypeInput) =>
      editingType && editingType !== 'new'
        ? updateClassType(editingType.id, input)
        : createClassType(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['class-types'] });
      setEditingType(null);
    },
  });

  const toggleType = useMutation({
    mutationFn: (t: ClassType) => updateClassType(t.id, { active: !t.active }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['class-types'] }),
  });

  const saveSession = useMutation({
    mutationFn: (input: ClassSessionInput) =>
      editingSession && editingSession !== 'new'
        ? updateSession(editingSession.id, input)
        : createSession(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['class-sessions'] });
      setEditingSession(null);
    },
  });

  const runConfirmAction = useMutation({
    mutationFn: async (target: { kind: 'cancel' | 'delete'; session: ClassSession }) => {
      if (target.kind === 'cancel') {
        await cancelSession(target.session.id);
      } else {
        await deleteSession(target.session.id);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['class-sessions'] });
      setConfirmAction(null);
    },
  });

  const activeTypes = types.data?.filter((t) => t.active) ?? [];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Manage classes</h1>
          <p className="mt-1 text-sm text-muted">
            Create class types and schedule sessions with capacity and instructor assignments.
          </p>
        </div>

        <div className="flex gap-2">
          <Button
            variant={tab === 'sessions' ? 'primary' : 'soft'}
            onClick={() => setTab('sessions')}
          >
            Scheduled sessions
          </Button>
          <Button
            variant={tab === 'types' ? 'primary' : 'soft'}
            onClick={() => setTab('types')}
          >
            Class types
          </Button>
        </div>
      </div>

      {tab === 'sessions' && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-lg font-bold">
              {canManageAll ? 'Upcoming sessions' : 'My sessions'}
            </h2>
            {editingSession === null && (
              <Button
                disabled={activeTypes.length === 0}
                onClick={() => {
                  saveSession.reset();
                  setEditingSession('new');
                }}
              >
                New session
              </Button>
            )}
          </div>

          {activeTypes.length === 0 && !types.isLoading && (
            <Alert>Create at least one active class type before scheduling a session.</Alert>
          )}

          {editingSession !== null && (
            <SessionForm
              key={editingSession === 'new' ? 'new' : editingSession.id}
              session={editingSession === 'new' ? undefined : editingSession}
              canManageAll={canManageAll}
              classTypes={types.data ?? []}
              instructors={instructors.data ?? []}
              busy={saveSession.isPending}
              error={saveSession.error?.message}
              onSubmit={(input) => saveSession.mutate(input)}
              onCancel={() => setEditingSession(null)}
            />
          )}

          {runConfirmAction.error && <Alert>{runConfirmAction.error.message}</Alert>}
          {sessions.isLoading && <p className="text-muted">Loading sessions...</p>}
          {sessions.error && <Alert>{sessions.error.message}</Alert>}

          {sessions.data?.length === 0 && editingSession === null && (
            <Card className="text-center">
              <p className="font-semibold">No sessions scheduled yet</p>
              <p className="mt-1 text-sm text-muted">
                Schedule the first class session so members can see upcoming classes.
              </p>
              {activeTypes.length > 0 && (
                <Button
                  className="mt-4"
                  onClick={() => {
                    saveSession.reset();
                    setEditingSession('new');
                  }}
                >
                  Schedule a session
                </Button>
              )}
            </Card>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            {sessions.data?.map((s) => {
              const isPast = new Date(s.startsAt).getTime() <= sessions.dataUpdatedAt;
              const isCanceled = s.status === 'CANCELED';
              return (
                <Card key={s.id} className={isCanceled ? 'opacity-70' : ''}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-bold">{s.classType.name}</h3>
                      <div className="mt-1.5 flex items-center gap-2">
                        <Avatar
                          name={s.instructor.fullName}
                          avatarUrl={s.instructor.avatarUrl}
                          size="sm"
                        />
                        <p className="text-sm text-muted">{s.instructor.fullName}</p>
                      </div>
                    </div>
                    <Chip tone={isCanceled ? 'danger' : isPast ? 'muted' : 'brand'}>
                      {isCanceled ? 'Canceled' : isPast ? 'Past' : 'Scheduled'}
                    </Chip>
                  </div>

                  <p className="mt-3 text-sm font-medium">
                    {formatSessionTime(s.startsAt, s.endsAt)}
                  </p>
                  <p className="mt-1 text-sm text-muted">
                    Booked: {s._count?.bookings ?? 0} / {s.capacity} spots
                  </p>
                  {isCanceled && s.cancelReason && (
                    <p className="mt-1 text-xs text-danger">Reason: {s.cancelReason}</p>
                  )}

                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link
                      to={`/classes/sessions/${s.id}/attendance`}
                      className="inline-flex items-center justify-center rounded-xl bg-brand-soft px-4 py-2.5 text-sm font-semibold text-brand-dark transition-colors hover:brightness-95"
                    >
                      Participants
                    </Link>
                    {!isCanceled && !isPast && (
                      <Button
                        variant="soft"
                        onClick={() => {
                          saveSession.reset();
                          setEditingSession(s);
                        }}
                      >
                        Edit
                      </Button>
                    )}
                    {!isCanceled && (
                      <Button
                        variant="ghost"
                        onClick={() => {
                          runConfirmAction.reset();
                          setConfirmAction({ kind: 'cancel', session: s });
                        }}
                      >
                        Cancel session
                      </Button>
                    )}
                    {canManageAll && (
                      <Button
                        variant="ghost"
                        onClick={() => {
                          runConfirmAction.reset();
                          setConfirmAction({ kind: 'delete', session: s });
                        }}
                      >
                        Delete
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'types' && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-lg font-bold">Class types</h2>
            {canManageAll && editingType === null && (
              <Button
                onClick={() => {
                  saveType.reset();
                  setEditingType('new');
                }}
              >
                New class type
              </Button>
            )}
          </div>

          {canManageAll && editingType !== null && (
            <ClassTypeForm
              key={editingType === 'new' ? 'new' : editingType.id}
              classType={editingType === 'new' ? undefined : editingType}
              busy={saveType.isPending}
              error={saveType.error?.message}
              onSubmit={(input) => saveType.mutate(input)}
              onCancel={() => setEditingType(null)}
            />
          )}

          {toggleType.error && <Alert>{toggleType.error.message}</Alert>}
          {types.isLoading && <p className="text-muted">Loading class types...</p>}
          {types.error && <Alert>{types.error.message}</Alert>}

          {types.data?.length === 0 && editingType === null && (
            <Card className="text-center">
              <p className="font-semibold">No class types yet</p>
              <p className="mt-1 text-sm text-muted">
                {canManageAll
                  ? 'Create class types like Yoga, HIIT, or Spinning before scheduling sessions.'
                  : 'Ask a manager or admin to create class types before scheduling sessions.'}
              </p>
              {canManageAll && (
                <Button
                  className="mt-4"
                  onClick={() => {
                    saveType.reset();
                    setEditingType('new');
                  }}
                >
                  Create class type
                </Button>
              )}
            </Card>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {types.data?.map((t) => (
              <Card key={t.id} className={t.active ? '' : 'opacity-70'}>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-lg font-bold">{t.name}</h3>
                  <Chip tone={t.active ? 'brand' : 'muted'}>
                    {t.active ? 'Active' : 'Inactive'}
                  </Chip>
                </div>
                <p className="mt-2 text-sm font-medium text-brand">{t.durationMin} minutes</p>
                {t.description && <p className="mt-2 text-sm text-muted">{t.description}</p>}
                {canManageAll && (
                  <div className="mt-4 flex gap-2">
                    <Button
                      variant="soft"
                      onClick={() => {
                        saveType.reset();
                        setEditingType(t);
                      }}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      disabled={toggleType.isPending}
                      onClick={() => toggleType.mutate(t)}
                    >
                      {t.active ? 'Deactivate' : 'Activate'}
                    </Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmAction !== null}
        title={confirmAction?.kind === 'cancel' ? 'Cancel class session?' : 'Delete class session?'}
        confirmLabel={confirmAction?.kind === 'cancel' ? 'Cancel session' : 'Delete session'}
        danger
        busy={runConfirmAction.isPending}
        onConfirm={() => confirmAction && runConfirmAction.mutate(confirmAction)}
        onClose={() => setConfirmAction(null)}
      >
        {confirmAction && (
          <p>
            {confirmAction.kind === 'cancel'
              ? `This will mark "${confirmAction.session.classType.name}" as canceled.`
              : `This will permanently delete "${confirmAction.session.classType.name}".`}
          </p>
        )}
      </ConfirmDialog>
    </div>
  );
}
