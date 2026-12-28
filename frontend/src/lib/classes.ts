import { api } from '../api';

export type ClassSessionStatus = 'SCHEDULED' | 'CANCELED';
export type ClassBookingStatus = 'CONFIRMED' | 'WAITLISTED' | 'CANCELED';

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
  avatarUrl?: string | null;
}

export interface ClassSession {
  id: number;
  classTypeId: number;
  instructorId: number;
  startsAt: string;
  endsAt: string;
  capacity: number;
  status: ClassSessionStatus;
  canceledAt?: string | null;
  cancelReason?: string | null;
  classType: {
    id: number;
    name: string;
    durationMin: number;
  };
  instructor: {
    id: number;
    fullName: string;
    avatarUrl?: string | null;
  };
  _count?: {
    bookings: number;
  };
}

export interface ClassSessionInput {
  classTypeId: number;
  instructorId?: number;
  startsAt: string;
  endsAt?: string;
  capacity: number;
}

export interface ClassBooking {
  id: number;
  sessionId: number;
  userId: number;
  status: ClassBookingStatus;
  attended: boolean | null;
  attendanceMarkedAt: string | null;
  createdAt: string;
  promotedAt: string | null;
  canceledAt: string | null;
  waitlistPosition?: number | null;
  session: ClassSession;
}

export interface SessionParticipant {
  id: number;
  sessionId: number;
  userId: number;
  status: ClassBookingStatus;
  attended: boolean | null;
  attendanceMarkedAt: string | null;
  createdAt: string;
  promotedAt: string | null;
  user: {
    id: number;
    fullName: string;
    email: string;
    avatarUrl?: string | null;
  };
}

export interface SessionWaitlistEntry extends SessionParticipant {
  position: number;
}

export const listActiveClassTypes = () => api<ClassType[]>('/classes/types');

export const listAllClassTypes = () => api<ClassType[]>('/classes/types/all');

export const createClassType = (data: ClassTypeInput) =>
  api<ClassType>('/classes/types', { method: 'POST', body: JSON.stringify(data) });

export const updateClassType = (id: number, data: Partial<ClassTypeInput> & { active?: boolean }) =>
  api<ClassType>(`/classes/types/${id}`, { method: 'PATCH', body: JSON.stringify(data) });

export const listInstructors = () => api<InstructorOption[]>('/classes/instructors');

export const listSessions = (params?: {
  from?: string;
  to?: string;
  classTypeId?: number;
  instructorId?: number;
  includeCanceled?: boolean;
}) => {
  const qs = new URLSearchParams();
  if (params?.from) qs.set('from', params.from);
  if (params?.to) qs.set('to', params.to);
  if (params?.classTypeId) qs.set('classTypeId', String(params.classTypeId));
  if (params?.instructorId) qs.set('instructorId', String(params.instructorId));
  if (params?.includeCanceled) qs.set('includeCanceled', 'true');
  const query = qs.toString();
  return api<ClassSession[]>(`/classes/sessions${query ? `?${query}` : ''}`);
};

export const getSession = (id: number) => api<ClassSession>(`/classes/sessions/${id}`);

export const listMySessions = () => api<ClassSession[]>('/classes/sessions/mine');

export const createSession = (data: ClassSessionInput) =>
  api<ClassSession>('/classes/sessions', { method: 'POST', body: JSON.stringify(data) });

export const updateSession = (id: number, data: Partial<ClassSessionInput>) =>
  api<ClassSession>(`/classes/sessions/${id}`, { method: 'PATCH', body: JSON.stringify(data) });

export const cancelSession = (id: number, reason?: string) =>
  api<ClassSession & { canceledBookingsCount: number }>(`/classes/sessions/${id}/cancel`, {
    method: 'POST',
    body: JSON.stringify(reason ? { reason } : {}),
  });

export const deleteSession = (id: number) =>
  api<{ deleted: boolean }>(`/classes/sessions/${id}`, { method: 'DELETE' });

export const bookSession = (sessionId: number) =>
  api<ClassBooking>(`/classes/sessions/${sessionId}/book`, { method: 'POST' });

export const joinWaitlist = (sessionId: number) =>
  api<ClassBooking & { waitlistPosition: number }>(`/classes/sessions/${sessionId}/waitlist`, {
    method: 'POST',
  });

export const listMyBookings = (upcoming?: boolean) =>
  api<ClassBooking[]>(`/classes/bookings/mine${upcoming ? '?upcoming=true' : ''}`);

export const cancelBooking = (bookingId: number) =>
  api<{ booking: ClassBooking; waitlistPromoted: boolean }>(
    `/classes/bookings/${bookingId}/cancel`,
    { method: 'POST' },
  );

export const listSessionBookings = (sessionId: number) =>
  api<SessionParticipant[]>(`/classes/sessions/${sessionId}/bookings`);

export const listSessionWaitlist = (sessionId: number) =>
  api<SessionWaitlistEntry[]>(`/classes/sessions/${sessionId}/waitlist`);

export const markAttendance = (sessionId: number, bookingId: number, attended: boolean) =>
  api<SessionParticipant>(`/classes/sessions/${sessionId}/bookings/${bookingId}/attendance`, {
    method: 'PATCH',
    body: JSON.stringify({ attended }),
  });
