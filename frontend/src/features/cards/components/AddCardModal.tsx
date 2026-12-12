import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import {
  Button,
  FormField,
  Input,
  Modal,
  PriorityControl,
  Textarea,
  type Priority,
} from '../../../components/ui';
import {
  cardsKey,
  createCard,
  type Card,
  type CardColumnScope,
  type CreateCardInput,
} from '../queries/card-queries';

export function AddCardModal({
  scope,
  today,
  onClose,
}: {
  scope: CardColumnScope;
  today: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const queryKey = cardsKey(scope);
  const titleRef = useRef<HTMLInputElement>(null);
  const submitting = useRef(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<Priority>('none');
  const [selectedDeadline, setSelectedDeadline] = useState<string>();
  const deadline = selectedDeadline ?? today;
  const [errors, setErrors] = useState<{ title?: string; description?: string; deadline?: string }>(
    {},
  );
  const creation = useMutation({
    mutationFn: (input: CreateCardInput) => createCard(scope, input),
    onSuccess: async (card) => {
      await queryClient.cancelQueries({ queryKey, exact: true });
      queryClient.setQueryData<Card[]>(queryKey, (cards) => {
        if (!cards || cards.some(({ id }) => id === card.id)) return cards;
        return [...cards, card];
      });
      void queryClient.invalidateQueries({ queryKey, exact: true });
    },
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    const cleanTitle = title.trim();
    const cleanDescription = description.trim();
    const nextErrors: typeof errors = {};
    if (!cleanTitle || Array.from(cleanTitle).length > 255 || cleanTitle.includes('\u0000')) {
      nextErrors.title = 'Enter a title between 1 and 255 characters.';
    }
    if (!cleanDescription || cleanDescription.includes('\u0000')) {
      nextErrors.description = 'Enter a description.';
    }
    if (!deadline || deadline < today) nextErrors.deadline = 'Choose today or a later date.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    submitting.current = true;
    try {
      await creation.mutateAsync({
        title: cleanTitle,
        description: cleanDescription,
        priority,
        deadline,
      });
      onClose();
    } catch {
      return;
    } finally {
      submitting.current = false;
    }
  }

  return (
    <Modal
      open
      title="Add card"
      size="compact"
      initialFocusRef={titleRef}
      closeDisabled={creation.isPending}
      onClose={() => {
        if (!submitting.current) onClose();
      }}
    >
      <form
        noValidate
        onSubmit={submit}
        className="flex flex-col gap-3.5"
        aria-busy={creation.isPending}
      >
        <FormField label="Title" labelClassName="sr-only" error={errors.title}>
          <Input
            ref={titleRef}
            placeholder="Title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            required
            disabled={creation.isPending}
          />
        </FormField>
        <FormField label="Description" labelClassName="sr-only" error={errors.description}>
          <Textarea
            placeholder="Description"
            className="min-h-[154px]"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={4}
            required
            disabled={creation.isPending}
          />
        </FormField>
        <PriorityControl
          label="Label color"
          value={priority}
          onChange={setPriority}
          disabled={creation.isPending}
        />
        <FormField label="Deadline" error={errors.deadline}>
          <Input
            type="date"
            className="w-auto self-start border-transparent bg-transparent px-0 text-icon-action-active shadow-none"
            value={deadline}
            min={today}
            onChange={(event) => setSelectedDeadline(event.target.value)}
            required
            disabled={creation.isPending}
          />
        </FormField>
        {creation.isError && (
          <p role="alert" className="text-sm text-text-error">
            Could not create this card. Try again.
          </p>
        )}
        <Button
          type="submit"
          leadingIcon="boxed-plus"
          className="mt-3"
          loading={creation.isPending}
        >
          Add
        </Button>
      </form>
    </Modal>
  );
}
