import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Plan, PlanInput } from '../lib/plans';
import { Alert } from './Alert';
import { Button } from './Button';
import { Card } from './Card';
import { Field } from './Field';

interface Props {
  plan?: Plan;
  busy: boolean;
  error?: string;
  onSubmit: (input: PlanInput) => void;
  onCancel: () => void;
}

export function PlanForm({ plan, busy, error, onSubmit, onCancel }: Props) {
  const [name, setName] = useState(plan?.name ?? '');
  const [description, setDescription] = useState(plan?.description ?? '');
  const [price, setPrice] = useState(plan ? String(plan.priceCents / 100) : '');
  const [durationDays, setDurationDays] = useState(plan ? String(plan.durationDays) : '30');
  const [includesClasses, setIncludesClasses] = useState(plan?.includesClasses ?? true);
  const [includesLockers, setIncludesLockers] = useState(plan?.includesLockers ?? true);
  const [recurring, setRecurring] = useState(plan?.recurring ?? false);
  const [floor, setFloor] = useState(
    plan?.recurringFloorCents != null ? String(plan.recurringFloorCents / 100) : '',
  );
  const [step, setStep] = useState(
    plan?.recurringStepCents != null ? String(plan.recurringStepCents / 100) : '',
  );

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    onSubmit({
      name: name.trim(),
      description: description.trim(),
      priceCents: Math.round(parseFloat(price) * 100),
      durationDays: parseInt(durationDays, 10),
      includesClasses,
      includesLockers,
      recurring,
      ...(recurring
        ? {
            recurringFloorCents: Math.round(parseFloat(floor) * 100),
            recurringStepCents: Math.round(parseFloat(step) * 100),
          }
        : {}),
    });
  }

  return (
    <Card>
      <h2 className="text-lg font-bold">{plan ? 'Edit plan' : 'New plan'}</h2>
      <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-1">
            <Field
              label="Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              minLength={2}
              maxLength={60}
            />
          </div>
          <Field
            label="Price (RON)"
            type="number"
            min="0"
            step="0.01"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            required
          />
          <Field
            label="Duration (days)"
            type="number"
            min="1"
            step="1"
            value={durationDays}
            onChange={(e) => setDurationDays(e.target.value)}
            required
          />
        </div>

        <Field
          label="Description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={300}
        />

        <div className="flex flex-wrap gap-6">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-brand"
              checked={includesClasses}
              onChange={(e) => setIncludesClasses(e.target.checked)}
            />
            Includes classes
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-brand"
              checked={includesLockers}
              onChange={(e) => setIncludesLockers(e.target.checked)}
            />
            Includes lockers
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4 accent-brand"
              checked={recurring}
              onChange={(e) => setRecurring(e.target.checked)}
            />
            Recurring (renews automatically, price drops over time)
          </label>
        </div>

        {recurring && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Lowest price (RON)"
              type="number"
              min="0"
              step="0.01"
              value={floor}
              onChange={(e) => setFloor(e.target.value)}
              required
            />
            <Field
              label="Price drop per renewal (RON)"
              type="number"
              min="0.01"
              step="0.01"
              value={step}
              onChange={(e) => setStep(e.target.value)}
              required
            />
          </div>
        )}

        {error && <Alert>{error}</Alert>}

        <div className="flex gap-2">
          <Button disabled={busy}>
            {busy ? 'Saving...' : plan ? 'Save changes' : 'Create plan'}
          </Button>
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  );
}