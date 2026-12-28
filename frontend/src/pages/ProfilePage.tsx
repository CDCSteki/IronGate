import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/useAuth';
import type { Role } from '../auth/auth-context';
import { Alert } from '../components/Alert';
import { Avatar } from '../components/Avatar';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Field } from '../components/Field';
import { useAutoDismiss } from '../hooks/useAutoDismiss';
import {
  captureVideoAvatar,
  changeMyPassword,
  processAvatarFile,
  updateMyProfile,
} from '../lib/profile';
import { formatDate } from '../lib/subscriptions';

const ROLE_LABEL: Record<Role, string> = {
  MEMBER: 'Member',
  INSTRUCTOR: 'Instructor',
  HELPDESK: 'Help desk',
  MANAGER: 'Manager',
  ADMIN: 'Admin',
};

export default function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const qc = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  useAutoDismiss(profileNotice, () => setProfileNotice(null), 5000);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedPreview, setCapturedPreview] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);
  useAutoDismiss(passwordNotice, () => setPasswordNotice(null), 5000);

  const invalidateUserViews = () => {
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['class-sessions'] });
    qc.invalidateQueries({ queryKey: ['class-bookings'] });
    qc.invalidateQueries({ queryKey: ['checkin'] });
  };

  const photoMutation = useMutation({
    mutationFn: (avatarUrl: string | null) => updateMyProfile({ avatarUrl }),
    onMutate: () => {
      setPhotoError(null);
      setProfileNotice(null);
    },
    onSuccess: async (_updated, avatarUrl) => {
      await refreshUser();
      invalidateUserViews();
      setCameraOpen(false);
      setCapturedPreview(null);
      setProfileNotice(avatarUrl ? 'Profile photo updated.' : 'Profile photo removed.');
    },
    onError: (err: Error) => {
      setPhotoError(err.message);
    },
  });

  const nameMutation = useMutation({
    mutationFn: (nextName: string) => updateMyProfile({ fullName: nextName }),
    onMutate: () => {
      setProfileNotice(null);
    },
    onSuccess: async (updated) => {
      setFullName(updated.fullName);
      await refreshUser();
      invalidateUserViews();
      setProfileNotice('Profile name updated.');
    },
  });

  const passwordMutation = useMutation({
    mutationFn: changeMyPassword,
    onMutate: () => {
      setPasswordError(null);
      setPasswordNotice(null);
    },
    onSuccess: () => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordNotice('Password updated successfully.');
    },
    onError: (err: Error) => {
      setPasswordError(err.message);
    },
  });

  useEffect(() => {
    if (!cameraOpen || capturedPreview) return;

    let cancelled = false;
    let activeStream: MediaStream | null = null;
    const videoEl = videoRef.current;

    async function startCamera() {
      setCameraStarting(true);
      setCameraError(null);
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Camera access is not supported in this browser.');
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 640 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        activeStream = stream;
        if (videoEl) {
          videoEl.srcObject = stream;
          await videoEl.play().catch(() => undefined);
        }
        setCameraStarting(false);
      } catch (err) {
        if (cancelled) return;
        setCameraStarting(false);
        setCameraError(
          err instanceof Error
            ? `Could not access camera: ${err.message}`
            : 'Could not access camera. Check your browser permissions.',
        );
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      setCameraStarting(false);
      if (activeStream) {
        activeStream.getTracks().forEach((t) => t.stop());
      }
      if (videoEl) {
        videoEl.srcObject = null;
      }
    };
  }, [cameraOpen, capturedPreview]);

  useEffect(() => {
    if (!cameraOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !photoMutation.isPending) {
        setCameraOpen(false);
        setCapturedPreview(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cameraOpen, photoMutation.isPending]);

  if (!user) return null;

  function openCamera() {
    setPhotoError(null);
    setCameraError(null);
    setCapturedPreview(null);
    setCameraOpen(true);
  }

  function closeCamera() {
    if (photoMutation.isPending) return;
    setCameraOpen(false);
    setCapturedPreview(null);
    setCameraError(null);
  }

  function handleCapture() {
    if (!videoRef.current) return;
    try {
      const dataUrl = captureVideoAvatar(videoRef.current, true);
      setCapturedPreview(dataUrl);
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Could not capture photo.');
    }
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setPhotoError(null);
    try {
      const dataUrl = await processAvatarFile(file);
      photoMutation.mutate(dataUrl);
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Could not process image.');
    }
  }

  function handleNameSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = fullName.trim();
    if (trimmed.length < 2) return;
    nameMutation.mutate(trimmed);
  }

  function handlePasswordSubmit(e: FormEvent) {
    e.preventDefault();
    setPasswordError(null);

    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }
    passwordMutation.mutate({ currentPassword, newPassword });
  }

  const trimmedName = fullName.trim();
  const nameUnchanged = trimmedName === user.fullName;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">Profile</h1>
        <p className="mt-1 text-sm text-muted">
          Manage your profile photo, display name, and account password.
        </p>
      </div>

      {profileNotice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl bg-brand-soft px-4 py-3 text-sm font-medium text-brand-dark"
        >
          <span>{profileNotice}</span>
          <button
            type="button"
            onClick={() => setProfileNotice(null)}
            className="text-xs font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Profile photo & account info */}
        <Card className="flex flex-col gap-6">
          <div>
            <h2 className="text-lg font-bold">Profile photo & details</h2>
            <p className="mt-0.5 text-xs text-muted">
              Your photo appears next to your name in classes, attendance lists, and entrance
              check-ins.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <Avatar name={user.fullName} avatarUrl={user.avatarUrl} size="xl" />

            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <p className="truncate text-lg font-bold text-ink">{user.fullName}</p>
                <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-semibold text-brand-dark">
                  {ROLE_LABEL[user.role]}
                </span>
              </div>
              <p className="truncate text-sm text-muted">{user.email}</p>
              {user.createdAt && (
                <p className="text-xs text-muted">Member since {formatDate(user.createdAt)}</p>
              )}

              <div className="mt-2 flex flex-wrap gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={handleFileChange}
                />
                <Button
                  type="button"
                  variant="soft"
                  disabled={photoMutation.isPending}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {photoMutation.isPending
                    ? 'Uploading…'
                    : user.avatarUrl
                      ? 'Change photo'
                      : 'Upload photo'}
                </Button>
                <Button
                  type="button"
                  variant="soft"
                  disabled={photoMutation.isPending}
                  onClick={openCamera}
                >
                  Take photo
                </Button>
                {user.avatarUrl && (
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={photoMutation.isPending}
                    onClick={() => photoMutation.mutate(null)}
                  >
                    Remove photo
                  </Button>
                )}
              </div>
            </div>
          </div>

          <p className="text-xs text-muted">
            JPEG, PNG, or WebP. Automatically cropped to a square and resized for fast loading.
          </p>

          {photoError && <Alert>{photoError}</Alert>}

          <form onSubmit={handleNameSubmit} className="flex flex-col gap-3.5 border-t border-line pt-5">
            <Field
              label="Full name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              minLength={2}
              maxLength={80}
              required
            />
            {nameMutation.error && <Alert>{nameMutation.error.message}</Alert>}
            <div>
              <Button
                type="submit"
                disabled={nameMutation.isPending || trimmedName.length < 2 || nameUnchanged}
              >
                {nameMutation.isPending ? 'Saving…' : 'Save name'}
              </Button>
            </div>
          </form>
        </Card>

        {/* Change password */}
        <Card className="flex flex-col gap-5">
          <div>
            <h2 className="text-lg font-bold">Change password</h2>
            <p className="mt-0.5 text-xs text-muted">
              Choose a strong password with at least 8 characters.
            </p>
          </div>

          {passwordNotice && (
            <div
              role="status"
              className="flex items-center justify-between gap-3 rounded-xl bg-brand-soft px-4 py-3 text-sm font-medium text-brand-dark"
            >
              <span>{passwordNotice}</span>
              <button
                type="button"
                onClick={() => setPasswordNotice(null)}
                className="text-xs font-semibold underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {passwordError && <Alert>{passwordError}</Alert>}

          <form onSubmit={handlePasswordSubmit} className="flex flex-col gap-4">
            <Field
              label="Current password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
            <Field
              label="New password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              minLength={8}
              maxLength={128}
              required
            />
            <Field
              label="Confirm new password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              minLength={8}
              maxLength={128}
              required
            />

            <div>
              <Button
                type="submit"
                disabled={
                  passwordMutation.isPending ||
                  !currentPassword ||
                  newPassword.length < 8 ||
                  !confirmPassword
                }
              >
                {passwordMutation.isPending ? 'Updating…' : 'Update password'}
              </Button>
            </div>
          </form>
        </Card>
      </div>

      {cameraOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Take profile photo"
          onClick={closeCamera}
          className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-sm flex-col items-center gap-4 rounded-3xl bg-white p-6 text-center shadow-xl ring-1 ring-line"
          >
            <div>
              <h2 className="text-lg font-bold text-ink">Take a profile photo</h2>
              <p className="mt-0.5 text-xs text-muted">
                Center your face inside the circle and press capture.
              </p>
            </div>

            {cameraError && <Alert>{cameraError}</Alert>}

            <div className="relative flex h-56 w-56 items-center justify-center overflow-hidden rounded-full bg-mist ring-4 ring-brand-soft">
              {capturedPreview ? (
                <img
                  src={capturedPreview}
                  alt="Captured profile preview"
                  className="h-full w-full object-cover"
                />
              ) : (
                <>
                  {cameraStarting && (
                    <span className="absolute z-10 px-4 text-xs font-medium text-muted">
                      Starting camera…
                    </span>
                  )}
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className="h-full w-full -scale-x-100 object-cover"
                  />
                </>
              )}
            </div>

            {photoError && <Alert>{photoError}</Alert>}

            <div className="flex w-full flex-wrap justify-center gap-2">
              {capturedPreview ? (
                <>
                  <Button
                    type="button"
                    disabled={photoMutation.isPending}
                    onClick={() => photoMutation.mutate(capturedPreview)}
                    className="flex-1"
                  >
                    {photoMutation.isPending ? 'Saving…' : 'Use photo'}
                  </Button>
                  <Button
                    type="button"
                    variant="soft"
                    disabled={photoMutation.isPending}
                    onClick={() => setCapturedPreview(null)}
                  >
                    Retake
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  disabled={cameraStarting || Boolean(cameraError)}
                  onClick={handleCapture}
                  className="flex-1"
                >
                  Capture
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                disabled={photoMutation.isPending}
                onClick={closeCamera}
              >
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
