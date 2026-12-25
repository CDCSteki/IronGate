import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert } from '../components/Alert';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { PlanForm } from '../components/PlanForm';
import { createPlan, formatDuration, formatPrice, listAllPlans, updatePlan } from '../lib/plans';
import type { Plan, PlanInput } from '../lib/plans';

function Chip({ children, muted = false }: { children: string; muted?: boolean }) {
  return (
    <span
      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
        muted ? 'bg-line text-muted' : 'bg-brand-soft text-brand-dark'
      }`}
    >
      {children}
    </span>
  );
}

export default function PlansPage() {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Plan | 'new' | null>(null);

  const plans = useQuery({ queryKey: ['plans', 'all'], queryFn: listAllPlans });

  const save = useMutation({
    mutationFn: (input: PlanInput) =>
      editing && editing !== 'new' ? updatePlan(editing.id, input) : createPlan(input),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['plans'] });
      setEditing(null);
    },
  });

  const toggle = useMutation({
    mutationFn: (plan: Plan) => updatePlan(plan.id, { active: !plan.active }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['plans'] }),
  });

  function open(target: Plan | 'new') {
    save.reset();
    setEditing(target);
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">Membership plans</h1>
        {editing === null && <Button onClick={() => open('new')}>New plan</Button>}
      </div>

      {editing !== null && (
        <PlanForm
          key={editing === 'new' ? 'new' : editing.id}
          plan={editing === 'new' ? undefined : editing}
          busy={save.isPending}
          error={save.error?.message}
          onSubmit={(input) => save.mutate(input)}
          onCancel={() => setEditing(null)}
        />
      )}

      {toggle.error && <Alert>{toggle.error.message}</Alert>}
      {plans.isLoading && <p className="text-muted">Loading plans...</p>}
      {plans.error && <Alert>{plans.error.message}</Alert>}

      {plans.data?.length === 0 && editing === null && (
        <Card className="text-center">
          <p className="font-semibold">No plans yet</p>
          <p className="mt-1 text-sm text-muted">
            Create the first plan so members can buy a membership.
          </p>
          <Button className="mt-4" onClick={() => open('new')}>
            Create a plan
          </Button>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {plans.data?.map((plan) => (
          <Card key={plan.id} className={plan.active ? '' : 'opacity-70'}>
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-lg font-bold">{plan.name}</h2>
              <Chip muted={!plan.active}>{plan.active ? 'Active' : 'Inactive'}</Chip>
            </div>

            <p className="mt-3 text-3xl font-bold text-brand">
              {formatPrice(plan.priceCents, plan.currency)}
            </p>
            <p className="text-sm text-muted">for {formatDuration(plan.durationDays)}</p>

            {plan.description && <p className="mt-3 text-sm">{plan.description}</p>}

            <div className="mt-3 flex flex-wrap gap-2">
              <Chip>Gym access</Chip>
              {plan.includesClasses && <Chip>Classes</Chip>}
              {plan.includesLockers && <Chip>Lockers</Chip>}
              {plan.recurring && <Chip>Recurring</Chip>}
            </div>

            <div className="mt-5 flex gap-2">
              <Button variant="soft" onClick={() => open(plan)}>
                Edit
              </Button>
              <Button
                variant="ghost"
                disabled={toggle.isPending}
                onClick={() => toggle.mutate(plan)}
              >
                {plan.active ? 'Deactivate' : 'Activate'}
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}