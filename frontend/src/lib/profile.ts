import { api } from '../api';
import type { Role } from '../auth/auth-context';

export interface UserProfile {
  id: number;
  email: string;
  fullName: string;
  role: Role;
  avatarUrl: string | null;
  createdAt: string;
}

export const getMyProfile = () => api<UserProfile>('/users/me');

export const updateMyProfile = (data: { fullName?: string; avatarUrl?: string | null }) =>
  api<UserProfile>('/users/me', {
    method: 'PATCH',
    body: JSON.stringify(data),
  });

export const changeMyPassword = (data: { currentPassword: string; newPassword: string }) =>
  api<{ updated: boolean }>('/users/me/password', {
    method: 'PATCH',
    body: JSON.stringify(data),
  });

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_SOURCE_BYTES = 10 * 1024 * 1024; // 10 MB before client-side resize
const TARGET_SIZE = 256;

/**
 * Reads an image file, center-crops it to a 256x256 square, and returns a
 * compressed JPEG data URL suitable for storing as a profile photo.
 */
export async function processAvatarFile(file: File): Promise<string> {
  if (!ALLOWED_TYPES.has(file.type)) {
    throw new Error('Please choose a JPEG, PNG, or WebP image.');
  }
  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error('Image is too large. Please pick a file smaller than 10 MB.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Could not read the selected image.'));
    };
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('The selected file is not a valid image.'));
    el.src = rawDataUrl;
  });

  const canvas = document.createElement('canvas');
  canvas.width = TARGET_SIZE;
  canvas.height = TARGET_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image processing is not supported in this browser.');
  }

  const side = Math.min(img.naturalWidth, img.naturalHeight);
  const sx = Math.floor((img.naturalWidth - side) / 2);
  const sy = Math.floor((img.naturalHeight - side) / 2);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, TARGET_SIZE, TARGET_SIZE);
  ctx.drawImage(img, sx, sy, side, side, 0, 0, TARGET_SIZE, TARGET_SIZE);

  return canvas.toDataURL('image/jpeg', 0.85);
}

/**
 * Captures the current frame from a live video element, center-crops it to a
 * 256x256 square, and returns a compressed JPEG data URL.
 */
export function captureVideoAvatar(video: HTMLVideoElement, mirror = true): string {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) {
    throw new Error('Camera is not ready yet. Please try again.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = TARGET_SIZE;
  canvas.height = TARGET_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image processing is not supported in this browser.');
  }

  const side = Math.min(vw, vh);
  const sx = Math.floor((vw - side) / 2);
  const sy = Math.floor((vh - side) / 2);

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, TARGET_SIZE, TARGET_SIZE);
  if (mirror) {
    ctx.translate(TARGET_SIZE, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, sx, sy, side, side, 0, 0, TARGET_SIZE, TARGET_SIZE);

  return canvas.toDataURL('image/jpeg', 0.85);
}
