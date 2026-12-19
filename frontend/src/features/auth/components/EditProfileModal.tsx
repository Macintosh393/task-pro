import { useForm, useSelector } from '@tanstack/react-form';
import { useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useEffect, useId, useRef, useState } from 'react';
import {
  AvatarUpload,
  Button,
  FormField,
  Input,
  Modal,
  PasswordInput,
} from '../../../components/ui';
import { firstErrorMessage } from '../../../lib/form-errors';
import { updateProfile, uploadAvatar } from '../api/profile.api';
import { AUTH_QUERY_KEY } from '../context/auth-context-definition';
import type { User } from '../types';
import {
  AVATAR_ACCEPT,
  AVATAR_SIZE_MESSAGE,
  AVATAR_TYPE_MESSAGE,
  validateAvatarFile,
} from '../validation/avatar';
import { profileSchema, toProfileUpdate } from '../validation/profile.schema';

function avatarUploadError(failure: unknown) {
  const status = axios.isAxiosError(failure) ? failure.response?.status : undefined;
  if (status === 413) return AVATAR_SIZE_MESSAGE;
  if (status === 400) return AVATAR_TYPE_MESSAGE;
  if (status === 502 || status === 503) {
    return 'Avatar upload is temporarily unavailable. Please try again later.';
  }
  return 'Could not upload your avatar. Please try again.';
}

export function EditProfileModal({ user, onClose }: { user: User; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [emailConflict, setEmailConflict] = useState('');
  const [uploading, setUploading] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  // `base` is the stored avatar at selection time: once the user prop changes, the stored one takes over.
  const [avatarPreview, setAvatarPreview] = useState<{ src: string; base: string | null }>();
  const [avatarStatus, setAvatarStatus] = useState('');
  const uploadingRef = useRef(false);
  const avatarBox = useRef<HTMLDivElement>(null);
  const restoreUploadFocus = useRef(false);
  const previewUrl = useRef<string>(undefined);
  const submitting = useRef(false);
  const mounted = useRef(true);
  const nameInput = useRef<HTMLInputElement>(null);
  const passwordHintId = useId();
  const authQueryAtSubmit = useRef<unknown>(undefined);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    };
  }, []);

  const findAuthQuery = () =>
    queryClient.getQueryCache().find({ queryKey: AUTH_QUERY_KEY, exact: true });
  // The session that was open when a request started: the same account, and the same login.
  const isCurrentSession = (authQuery: unknown) => {
    const currentUser = queryClient.getQueryData<User | null>(AUTH_QUERY_KEY);
    return Boolean(authQuery && findAuthQuery() === authQuery && currentUser?.id === user.id);
  };

  // The file input is disabled during the upload, and Chromium then drops its focus to <body>; give it back.
  useEffect(() => {
    if (uploading || !restoreUploadFocus.current) return;
    restoreUploadFocus.current = false;
    // Only when the focus was really lost: the user may have moved on to another field during the upload.
    if (document.activeElement && document.activeElement !== document.body) return;
    avatarBox.current?.querySelector<HTMLInputElement>('input[type="file"]')?.focus();
  }, [uploading]);

  const replacePreview = (file?: File) => {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = file ? URL.createObjectURL(file) : undefined;
    setAvatarPreview(
      previewUrl.current ? { src: previewUrl.current, base: user.avatarUrl } : undefined,
    );
  };

  // Uploads right away, independently of Send: the avatar has its own endpoint and error state.
  const selectAvatar = async (file: File) => {
    if (uploadingRef.current || submitting.current) return;
    const problem = validateAvatarFile(file);
    if (problem) {
      setAvatarStatus('');
      setAvatarError(problem);
      return;
    }
    setAvatarError('');
    restoreUploadFocus.current =
      document.activeElement === avatarBox.current?.querySelector('input[type="file"]');
    uploadingRef.current = true;
    setUploading(true);
    setAvatarStatus('Uploading avatar…');
    replacePreview(file);
    const authQuery = findAuthQuery();
    let stored = false;
    try {
      const updatedUser = await uploadAvatar(file);
      if (!isCurrentSession(authQuery)) return;
      await queryClient.cancelQueries({ queryKey: AUTH_QUERY_KEY });
      if (!isCurrentSession(authQuery)) return;
      queryClient.setQueryData(AUTH_QUERY_KEY, updatedUser);
      stored = true;
      if (mounted.current) setAvatarStatus('Avatar updated');
    } catch (failure) {
      if (mounted.current) {
        setAvatarStatus('');
        setAvatarError(avatarUploadError(failure));
      }
    } finally {
      uploadingRef.current = false;
      if (mounted.current) {
        // After a failure the previous avatar comes back. After a success the preview stays until the user
        // prop delivers the stored avatar, so the picture never blinks; it is revoked on the next change or unmount.
        if (!stored) {
          replacePreview();
          setAvatarStatus('');
        }
        setUploading(false);
      }
    }
  };

  const form = useForm({
    defaultValues: { username: user.username, email: user.email, password: '' },
    validators: { onChange: profileSchema, onSubmit: profileSchema },
    onSubmitInvalid: () => {
      submitting.current = false;
    },
    onSubmit: async ({ value }) => {
      setError('');
      setEmailConflict('');
      // Only the request itself locks the form; validation alone must not disable fields or Close.
      setSaving(true);
      const authQuery = authQueryAtSubmit.current;
      try {
        const updatedUser = await updateProfile(toProfileUpdate(value));
        if (!isCurrentSession(authQuery)) return;
        await queryClient.cancelQueries({ queryKey: AUTH_QUERY_KEY });
        if (!isCurrentSession(authQuery)) return;
        queryClient.setQueryData(AUTH_QUERY_KEY, updatedUser);
        if (mounted.current) onClose();
      } catch (failure) {
        if (mounted.current) {
          if (axios.isAxiosError(failure) && failure.response?.status === 409) {
            setEmailConflict('This email is already registered.');
          } else {
            setError('Could not save your profile. Check your details and try again.');
          }
        }
      } finally {
        submitting.current = false;
        setSaving(false);
      }
    },
  });
  const avatarSource =
    avatarPreview && avatarPreview.base === user.avatarUrl
      ? avatarPreview.src
      : (user.avatarUrl ?? undefined);
  const submitted = useSelector(form.store, (state) => state.submissionAttempts > 0);

  const close = () => {
    if (submitting.current || uploadingRef.current) return;
    mounted.current = false;
    onClose();
  };

  return (
    <Modal
      open
      title="Edit profile"
      variant="compact"
      closeDisabled={saving || uploading}
      onClose={close}
      initialFocusRef={nameInput}
    >
      <form
        noValidate
        aria-busy={saving}
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (submitting.current || uploadingRef.current) return;
          // Remember which session was open when the user pressed Send, to detect a switch mid-request.
          submitting.current = true;
          authQueryAtSubmit.current = findAuthQuery();
          void form.handleSubmit();
        }}
        className="flex flex-col gap-3.5"
      >
        <div ref={avatarBox} className="-mb-[9px] flex flex-col items-center">
          <AvatarUpload
            name={user.username}
            src={avatarSource}
            size={68}
            accept={AVATAR_ACCEPT}
            disabled={uploading || saving}
            aria-busy={uploading}
            className={uploading ? 'opacity-60' : undefined}
            onFileSelect={(file) => void selectAvatar(file)}
          />
          <p role="status" className="sr-only">
            {avatarStatus}
          </p>
          {avatarError && (
            <p role="alert" className="mt-1 text-center text-sm text-text-error wrap-anywhere">
              {avatarError}
            </p>
          )}
        </div>
        <form.Field name="username">
          {(field) => (
            <FormField
              label="Name"
              labelClassName="sr-only"
              error={
                field.state.meta.isBlurred || submitted
                  ? firstErrorMessage(field.state.meta.errors)
                  : undefined
              }
            >
              <Input
                ref={nameInput}
                variant="subtle"
                name={field.name}
                autoComplete="name"
                required
                disabled={saving}
                value={field.state.value}
                onChange={(event) => field.handleChange(event.target.value)}
                onBlur={field.handleBlur}
              />
            </FormField>
          )}
        </form.Field>
        <form.Field name="email">
          {(field) => (
            <FormField
              label="Email"
              labelClassName="sr-only"
              error={
                emailConflict ||
                (field.state.meta.isBlurred || submitted
                  ? firstErrorMessage(field.state.meta.errors)
                  : undefined)
              }
            >
              <Input
                variant="subtle"
                type="email"
                name={field.name}
                autoComplete="email"
                required
                maxLength={255}
                disabled={saving}
                value={field.state.value}
                onChange={(event) => {
                  setEmailConflict('');
                  field.handleChange(event.target.value);
                }}
                onBlur={field.handleBlur}
              />
            </FormField>
          )}
        </form.Field>
        <form.Field name="password">
          {(field) => (
            <FormField
              label="New password"
              labelClassName="sr-only"
              error={
                field.state.meta.isBlurred || submitted
                  ? firstErrorMessage(field.state.meta.errors)
                  : undefined
              }
            >
              <PasswordInput
                aria-describedby={passwordHintId}
                variant="subtle"
                name={field.name}
                placeholder="New password"
                autoComplete="new-password"
                disabled={saving}
                value={field.state.value}
                onChange={(event) => field.handleChange(event.target.value)}
                onBlur={field.handleBlur}
              />
            </FormField>
          )}
        </form.Field>
        <span id={passwordHintId} className="sr-only">
          Leave empty to keep your current password
        </span>
        {error && (
          <p role="alert" className="text-sm text-text-error wrap-anywhere">
            {error}
          </p>
        )}
        <Button type="submit" loading={saving} disabled={uploading} className="mt-2.5">
          Send
        </Button>
      </form>
    </Modal>
  );
}
