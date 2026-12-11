import { useForm } from '@tanstack/react-form';
import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  BoardBackgroundPicker,
  BoardIconPicker,
  Button,
  FormField,
  Input,
} from '../../../components/ui';
import { firstErrorMessage, serverErrorMessage } from '../../../lib/form-errors';
import type { Board, BoardInput } from '../types';
import { boardSchema, type BoardValues } from '../validation/create-board.schema';

export interface BoardFormProps {
  /** Starting values: the defaults for a new board, the current values when editing. */
  initialValues: BoardValues;
  submitLabel: string;
  /** Shown when the server gives no message of its own (e.g. a network error). */
  errorFallback: string;
  titleRef: RefObject<HTMLInputElement | null>;
  save: (input: BoardInput) => Promise<Board>;
  onSaved: (board: Board) => void;
}

/** Title, icon and background fields with the submit button, shared by New board and Edit board. */
export function BoardForm({
  initialValues,
  submitLabel,
  errorFallback,
  titleRef,
  save,
  onSaved,
}: BoardFormProps) {
  const [serverError, setServerError] = useState<string | null>(null);
  // Closing the modal while the request is pending still saves the board, but onSaved
  // must not fire (and e.g. redirect the user) for a form they already dismissed.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const form = useForm({
    defaultValues: initialValues,
    validators: { onChange: boardSchema, onSubmit: boardSchema },
    onSubmit: async ({ value }) => {
      setServerError(null);
      try {
        const board = await save(boardSchema.parse(value));
        if (mounted.current) onSaved(board);
      } catch (error) {
        if (mounted.current) setServerError(serverErrorMessage(error, errorFallback));
      }
    },
  });

  // If the starting values change while the form is open (e.g. the board was saved in
  // another tab and the list caught up), fields the user has not changed follow them, so
  // the form never shows a stale value next to the user's own edits.
  const previousInitialValues = useRef(initialValues);
  useEffect(() => {
    const before = previousInitialValues.current;
    previousInitialValues.current = initialValues;
    for (const name of ['title', 'icon', 'background'] as const) {
      if (initialValues[name] !== before[name] && form.getFieldValue(name) === before[name]) {
        form.setFieldValue(name, initialValues[name], { dontUpdateMeta: true });
      }
    }
  }, [form, initialValues]);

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
      <div className="mt-6">
        <form.Field name="icon">
          {(field) => (
            <BoardIconPicker
              name="board-icon"
              label="Icons"
              value={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
      </div>
      <div className="mt-6">
        <form.Field name="background">
          {(field) => (
            <BoardBackgroundPicker
              name="board-background"
              value={field.state.value}
              onChange={field.handleChange}
            />
          )}
        </form.Field>
      </div>
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(isSubmitting) => (
          <Button
            type="submit"
            fullWidth
            leadingIcon="boxed-plus"
            loading={isSubmitting}
            className="mt-10"
          >
            {submitLabel}
          </Button>
        )}
      </form.Subscribe>
    </form>
  );
}
