import { api } from '../api';

export interface Plan {
  id: number;
  name: string;
  description: string | null;
  priceCents: number;
  currency: string;
  durationDays: number;
  includesClasses: boolean;
  includesLockers: boolean;
  recurring: boolean;
  recurringFloorCents: number | null;
  recurringStepCents: number | null;
  active: boolean;
}

export interface PlanInput {
  name: string;
  description?: string;
  priceCents: number;
  durationDays: number;
  includesClasses: boolean;
  includesLockers: boolean;
  recurring: boolean;
  recurringFloorCents?: number;
  recurringStepCents?: number;
}

export const listAllPlans = () => api<Plan[]>('/plans/all');

export const createPlan = (data: PlanInput) =>
  api<Plan>('/plans', { method: 'POST', body: JSON.stringify(data) });

export const updatePlan = (id: number, data: Partial<PlanInput> & { active?: boolean }) =>
  api<Plan>(`/plans/${id}`, { method: 'PATCH', body: JSON.stringify(data) });

export function formatPrice(cents: number, currency: string) {
  return new Intl.NumberFormat('ro-RO', { style: 'currency', currency }).format(cents / 100);
}

export function formatDuration(days: number) {
  if (days === 365) return '1 year';
  if (days % 30 === 0) {
    const months = days / 30;
    return months === 1 ? '1 month' : `${months} months`;
  }
  return days === 1 ? '1 day' : `${days} days`;
}