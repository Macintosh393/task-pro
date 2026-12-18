import { useForm } from '@tanstack/react-form';
import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  Button,
  DatePicker,
  FormField,
  Input,
  PriorityControl,
  Textarea,
} from '../../../components/ui';
import { firstErrorMessage, serverErrorMessage } from '../../../lib/form-errors';
import type { Card, CreateCardInput } from '../queries/card-queries';
import { cardSchema, type CardValues } from '../validation/card.schema';

export interface CardFormProps {
  /** Starting values: the defaults for a new card, the card's current values when editing. */
  initialValues: CardValues;
  /** Today's date in UTC: the earliest deadline the calendar offers. */
  today: string;
  /** The stored deadline of the card being edited, which may stay even when it is overdue. */
  keptDeadline?: string;
  submitLabel: string;
  /** Shown when the server gives no message of its own (e.g. a network error). */
  errorFallback: string;
  titleRef: RefObject<HTMLInputElement | null>;
  save: (input: CreateCardInput) => Promise<Card>;
  onSaved: (card: Card) => void;
}

const fieldNames = ['title', 'description', 'priority', 'deadline'] as const;

/** Title, description, label color and deadline with the submit button, shared by Add card and Edit card. */
export function CardForm({
  initialValues,
  today,
  keptDeadline,
  submitLabel,
  errorFallback,
  titleRef,
  save,
  onSaved,
}: CardFormProps) {
  const [serverError, setServerError] = useState<string | null>(null);
  // The modal cannot be closed while a save is pending, but the board can still be left
  // (e.g. Back); onSaved must not fire for a form that is gone by then.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Rebuilt when the UTC day changes, so an open form never accepts yesterday.
  const schema = cardSchema({ today, keptDeadline });
  const form = useForm({
    defaultValues: initialValues,
    validators: { onChange: schema, onSubmit: schema },
    onSubmit: async ({ value }) => {
      setServerError(null);
      try {
        const card = await save(schema.parse(value));
        if (mounted.current) onSaved(card);
      } catch (error) {
        // The draft stays in the fields, so the user can try again without retyping it.
        if (mounted.current) setServerError(serverErrorMessage(error, errorFallback));
      }
    },
  });

  // If the starting values change while the form is open (the card was saved elsewhere and
  // the list caught up, or a new day moved the default deadline), the fields the user has not
  // changed follow them, so the form never shows a stale value next to the user's own edits.
  const previousInitialValues = useRef(initialValues);
  useEffect(() => {
    const before = previousInitialValues.current;
    previousInitialValues.current = initialValues;
    for (const name of fieldNames) {
      if (initialValues[name] !== before[name] && form.getFieldValue(name) === before[name]) {
        form.setFieldValue(name, initialValues[name], { dontUpdateMeta: true });
      }
    }
    // A new day also changes which deadlines are valid.
    if (form.state.submissionAttempts > 0) void form.validateField('deadline', 'change');
  }, [form, initialValues, today]);

  return (
    <form.Subscribe
      selector={(state) => [state.isSubmitting, state.submissionAttempts > 0] as const}
    >
      {([isSubmitting, submitted]) => {
        const errorOf = (meta: { isTouched: boolean; errors: readonly unknown[] }) =>
          meta.isTouched || submitted ? firstErrorMessage(meta.errors) : undefined;
        return (
          <form
            noValidate
            aria-busy={isSubmitting}
            onSubmit={(event) => {
              event.preventDefault();
              event.stopPropagation();
              // Enter in a field while a save is pending must not send the card twice.
              if (!form.state.isSubmitting) void form.handleSubmit();
            }}
            className="flex flex-col"
          >
            <form.Field name="title">
              {(field) => (
                <FormField label="Title" labelClassName="sr-only" error={errorOf(field.state.meta)}>
                  <Input
                    ref={titleRef}
                    name={field.name}
                    placeholder="Title"
                    autoComplete="off"
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    disabled={isSubmitting}
                  />
                </FormField>
              )}
            </form.Field>
            <form.Field name="description">
              {(field) => (
                <FormField
                  label="Description"
                  labelClassName="sr-only"
                  className="mt-3.5"
                  error={errorOf(field.state.meta)}
                >
                  <Textarea
                    name={field.name}
                    placeholder="Description"
                    className="h-[154px] min-h-[154px] resize-none"
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    disabled={isSubmitting}
                  />
                </FormField>
              )}
            </form.Field>
            <div className="mt-6">
              <form.Field name="priority">
                {(field) => (
                  <PriorityControl
                    label="Label color"
                    value={field.state.value}
                    onChange={field.handleChange}
                    disabled={isSubmitting}
                  />
                )}
              </form.Field>
            </div>
            <form.Field name="deadline">
              {(field) => (
                <FormField
                  label="Deadline"
                  className="mt-3.5 gap-1"
                  labelClassName="text-xs/[18px] font-normal text-control-muted"
                  error={errorOf(field.state.meta)}
                >
                  <DatePicker
                    value={field.state.value}
                    min={today}
                    today={today}
                    calendarLabel="Choose a deadline"
                    onChange={field.handleChange}
                    disabled={isSubmitting}
                  />
                </FormField>
              )}
            </form.Field>
            {serverError && (
              <p role="alert" className="mt-3.5 text-sm wrap-anywhere text-text-error">
                {serverError}
              </p>
            )}
            <Button
              type="submit"
              fullWidth
              leadingIcon="boxed-plus"
              loading={isSubmitting}
              className="mt-10"
            >
              {submitLabel}
            </Button>
          </form>
        );
      }}
    </form.Subscribe>
  );
}
