import { useForm } from '@tanstack/react-form';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { Button, FormField, Input } from '../../../components/ui';
import { firstErrorMessage, serverErrorMessage } from '../../../lib/form-errors';
import type { Column, CreateColumnInput } from '../types';
import { createColumnSchema } from '../validation/create-column.schema';

export interface ColumnTitleFormProps {
  /** Starting value: empty for a new column, the current title when editing. */
  initialTitle: string;
  submitLabel: string;
  /** Shown when the server gives no message of its own (e.g. a network error). */
  errorFallback: string;
  titleRef: RefObject<HTMLInputElement | null>;
  save: (input: CreateColumnInput) => Promise<Column>;
  onSaved: (column: Column) => void;
}

/** Title field and submit button shared by Add column and Edit column. */
export function ColumnTitleForm({
  initialTitle,
  submitLabel,
  errorFallback,
  titleRef,
  save,
  onSaved,
}: ColumnTitleFormProps) {
  const [serverError, setServerError] = useState<string | null>(null);
  // Closing the modal while the request is pending still saves the column on the board,
  // but onSaved must not fire for a form the user already dismissed.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const form = useForm({
    defaultValues: { title: initialTitle },
    validators: { onChange: createColumnSchema, onSubmit: createColumnSchema },
    onSubmit: async ({ value }) => {
      setServerError(null);
      try {
        const column = await save(createColumnSchema.parse(value));
        if (mounted.current) onSaved(column);
      } catch (error) {
        if (mounted.current) setServerError(serverErrorMessage(error, errorFallback));
      }
    },
  });

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        event.stopPropagation();
        void form.handleSubmit();
      }}
      className="flex flex-col"
    >
      {serverError && (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-action-danger bg-action-danger/10 p-3 text-xs font-medium wrap-anywhere text-action-danger"
        >
          {serverError}
        </div>
      )}
      <form.Subscribe selector={(state) => state.submissionAttempts > 0}>
        {(submitted) => (
          <form.Field name="title">
            {(field) => {
              const error =
                field.state.meta.isTouched || submitted
                  ? firstErrorMessage(field.state.meta.errors)
                  : undefined;
              return (
                <FormField label="Title" labelClassName="sr-only" error={error}>
                  <Input
                    ref={titleRef}
                    name={field.name}
                    placeholder="Title"
                    autoComplete="off"
                    maxLength={255}
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                  />
                </FormField>
              );
            }}
          </form.Field>
        )}
      </form.Subscribe>
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          <Button
            type="submit"
            fullWidth
            leadingIcon="boxed-plus"
            loading={isSubmitting}
            className="mt-6"
          >
            {submitLabel}
          </Button>
        )}
      </form.Subscribe>
    </form>
  );
}
