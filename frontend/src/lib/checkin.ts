import { api } from '../api';

export interface QrToken {
  token: string;
  expiresAt: string;
  ttlSeconds: number;
}

export const getQrToken = () => api<QrToken>('/checkin/qr-token');
