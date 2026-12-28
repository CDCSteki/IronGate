import { api } from '../api';

export type ClassSessionStatus = 'SCHEDULED' | 'CANCELED';

export interface ClassType {
  id: number;
  name: string;
  description: string | null;
  durationMin: number;
  active: boolean;
}

export interface ClassTypeInput {
  name: string;
  description?: string;
  durationMin: number;
}

export interface InstructorOption {
  id: number;
  fullName: string;
}

export interface ClassSession {
  id: number;
  classTypeId: number;
  instructorId: number;
  startsAt: string;
  endsAt: string;
  capacity: number;
  status: ClassSessionStatus;
  classType: {
    id: number;
    name: string;
    durationMin: number;
  };
  instructor: {
    id: number;
    fullName: string;
  };
}

export interface ClassSessionInput {
  classTypeId: number;
  instructorId?: number;
  startsAt: string;
  endsAt?: string;
  capacity: number;
}

export const listAllClassTypes = () => api<ClassType[]>('/classes/types/all');

export const createClassType = (data: ClassTypeInput) =>
  api<ClassType>('/classes/types', { method: 'POST', body: JSON.stringify(data) });

export const updateClassType = (id: number, data: Partial<ClassTypeInput> & { active?: boolean }) =>
  api<ClassType>(`/classes/types/${id}`, { method: 'PATCH', body: JSON.stringify(data) });

export const listInstructors = () => api<InstructorOption[]>('/classes/instructors');

export const listSessions = (params?: { from?: string; includeCanceled?: boolean }) => {
  const qs = new URLSearchParams();
  if (params?.from) qs.set('from', params.from);
  if (params?.includeCanceled) qs.set('includeCanceled', 'true');
  const query = qs.toString();
  return api<ClassSession[]>(`/classes/sessions${query ? `?${query}` : ''}`);
};

export const listMySessions = () => api<ClassSession[]>('/classes/sessions/mine');

export const createSession = (data: ClassSessionInput) =>
  api<ClassSession>('/classes/sessions', { method: 'POST', body: JSON.stringify(data) });

export const updateSession = (id: number, data: Partial<ClassSessionInput>) =>
  api<ClassSession>(`/classes/sessions/${id}`, { method: 'PATCH', body: JSON.stringify(data) });

export const cancelSession = (id: number) =>
  api<ClassSession>(`/classes/sessions/${id}/cancel`, { method: 'POST' });

export const deleteSession = (id: number) =>
  api<{ deleted: boolean }>(`/classes/sessions/${id}`, { method: 'DELETE' });
