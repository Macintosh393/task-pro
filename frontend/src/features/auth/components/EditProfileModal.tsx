import { useForm, useSelector } from '@tanstack/react-form';
import { useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { useEffect, useId, useRef, useState } from 'react';
import { Avatar, Button, FormField, Input, Modal, PasswordInput } from '../../../components/ui';
import { firstErrorMessage } from '../../../lib/form-errors';
import { updateProfile } from '../api/profile.api';
import { AUTH_QUERY_KEY } from '../context/auth-context-definition';
import type { User } from '../types';
import { profileSchema, toProfileUpdate } from '../validation/profile.schema';

export function EditProfileModal({ user, onClose }: { user: User; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [emailConflict, setEmailConflict] = useState('');
  const submitting = useRef(false);
  const mounted = useRef(true);
  const nameInput = useRef<HTMLInputElement>(null);
  const passwordHintId = useId();
  const authQueryAtSubmit = useRef<unknown>(undefined);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const findAuthQuery = () =>
    queryClient.getQueryCache().find({ queryKey: AUTH_QUERY_KEY, exact: true });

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
      const isCurrentSession = () => {
        const currentUser = queryClient.getQueryData<User | null>(AUTH_QUERY_KEY);
        return Boolean(authQuery && findAuthQuery() === authQuery && currentUser?.id === user.id);
      };
      try {
        const updatedUser = await updateProfile(toProfileUpdate(value));
        if (!isCurrentSession()) return;
        await queryClient.cancelQueries({ queryKey: AUTH_QUERY_KEY });
        if (!isCurrentSession()) return;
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
  const submitted = useSelector(form.store, (state) => state.submissionAttempts > 0);

  const close = () => {
    if (submitting.current) return;
    mounted.current = false;
    onClose();
  };

  return (
    <Modal
      open
      title="Edit profile"
      variant="compact"
      closeDisabled={saving}
      onClose={close}
      initialFocusRef={nameInput}
    >
      <form
        noValidate
        aria-busy={saving}
        onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (submitting.current) return;
          // Remember which session was open when the user pressed Send, to detect a switch mid-request.
          submitting.current = true;
          authQueryAtSubmit.current = findAuthQuery();
          void form.handleSubmit();
        }}
        className="flex flex-col gap-3.5"
      >
        <div className="mb-[11px] flex justify-center">
          <Avatar name={user.username} src={user.avatarUrl ?? undefined} size={68} />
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
        <Button type="submit" loading={saving} className="mt-2.5">
          Send
        </Button>
      </form>
    </Modal>
  );
}
