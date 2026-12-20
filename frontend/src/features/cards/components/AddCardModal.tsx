import { useMemo, useRef } from 'react';
import { Modal } from '../../../components/ui';
import { useCreateCard } from '../hooks/use-create-card';
import type { CardColumnScope } from '../queries/card-queries';
import type { CardValues } from '../validation/card.schema';
import { CardForm } from './CardForm';

export interface AddCardModalProps {
  scope: CardColumnScope;
  /** Today's date in UTC: the default and earliest deadline. */
  today: string;
  onClose: () => void;
}

export function AddCardModal({ scope, today, onClose }: AddCardModalProps) {
  const titleRef = useRef<HTMLInputElement>(null);
  const createCard = useCreateCard(scope);
  // The deadline starts at today and moves to the next day at UTC midnight until it is chosen.
  const initialValues = useMemo<CardValues>(
    () => ({ title: '', description: '', priority: 'none', deadline: today }),
    [today],
  );
  return (
    <Modal
      open
      title="Add card"
      size="compact"
      initialFocusRef={titleRef}
      // The request cannot be taken back, so the form stays until it is answered.
      closeDisabled={createCard.isPending}
      onClose={onClose}
    >
      <CardForm
        initialValues={initialValues}
        today={today}
        submitLabel="Add"
        errorFallback="Could not create this card. Try again."
        titleRef={titleRef}
        save={createCard.mutateAsync}
        onSaved={onClose}
      />
    </Modal>
  );
}
