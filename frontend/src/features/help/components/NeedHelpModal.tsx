import { useForm, useSelector } from '@tanstack/react-form';
import { useEffect, useRef, useState } from 'react';
import { Button, FormField, Input, Modal, Text, Textarea } from '../../../components/ui';
import { firstErrorMessage, serverErrorMessage } from '../../../lib/form-errors';
import { sendHelpRequest } from '../api/help.api';
import { helpRequestSchema } from '../validation/help-request.schema';

export function NeedHelpModal({ onClose }: { onClose: () => void }) {
  const emailRef = useRef<HTMLInputElement>(null);
  const sendRef = useRef<HTMLButtonElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const form = useForm({
    defaultValues: { email: '', comment: '' },
    validators: { onChange: helpRequestSchema, onSubmit: helpRequestSchema },
    onSubmit: async ({ value }) => {
      setServerError(null);
      try {
        await sendHelpRequest(helpRequestSchema.parse(value));
        setSent(true);
      } catch (error) {
        setServerError(
          serverErrorMessage(error, 'Could not send your message. Please try again later.'),
        );
      }
    },
  });
  const isSubmitting = useSelector(form.store, (state) => state.isSubmitting);
  const submitted = useSelector(form.store, (state) => state.submissionAttempts > 0);

  // The form, and the focused Send button with it, is gone: keep focus inside the dialog.
  useEffect(() => {
    if (sent) doneRef.current?.focus();
  }, [sent]);

  // Sending disables the focused control, which drops focus to the page behind the dialog.
  useEffect(() => {
    if (serverError && !isSubmitting) sendRef.current?.focus();
  }, [serverError, isSubmitting]);

  return (
    <Modal
      open
      title="Need help"
      variant="compact"
      // Closing mid-request would hide whether the message was sent.
      closeDisabled={isSubmitting}
      onClose={onClose}
      initialFocusRef={emailRef}
    >
      <div role="status">
        {sent && <Text>Thank you! Your message has been sent. We will reply to you by email.</Text>}
      </div>
      {sent ? (
        <Button ref={doneRef} fullWidth onClick={onClose} className="mt-6">
          Done
        </Button>
      ) : (
        <form
          noValidate
          aria-busy={isSubmitting}
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            void form.handleSubmit();
          }}
          className="flex flex-col gap-3.5"
        >
          {serverError && (
            <div
              role="alert"
              className="rounded-lg border border-action-danger bg-action-danger/10 p-3 text-xs font-medium wrap-anywhere text-action-danger"
            >
              {serverError}
            </div>
          )}
          <form.Field name="email">
            {(field) => (
              <FormField
                label="Email address"
                labelClassName="sr-only"
                error={
                  field.state.meta.isBlurred || submitted
                    ? firstErrorMessage(field.state.meta.errors)
                    : undefined
                }
              >
                <Input
                  ref={emailRef}
                  variant="subtle"
                  type="email"
                  name={field.name}
                  placeholder="Email address"
                  autoComplete="email"
                  required
                  disabled={isSubmitting}
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.target.value)}
                  onBlur={field.handleBlur}
                />
              </FormField>
            )}
          </form.Field>
          <form.Field name="comment">
            {(field) => (
              <FormField
                label="Comment"
                labelClassName="sr-only"
                error={
                  field.state.meta.isBlurred || submitted
                    ? firstErrorMessage(field.state.meta.errors)
                    : undefined
                }
              >
                <Textarea
                  variant="subtle"
                  name={field.name}
                  placeholder="Comment"
                  required
                  disabled={isSubmitting}
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.target.value)}
                  onBlur={field.handleBlur}
                  className="resize-none"
                />
              </FormField>
            )}
          </form.Field>
          <Button ref={sendRef} type="submit" fullWidth loading={isSubmitting} className="mt-2.5">
            Send
          </Button>
        </form>
      )}
    </Modal>
  );
}
