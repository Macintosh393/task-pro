import { useMemo, useRef, type RefObject } from 'react';
import { Modal } from '../../../components/ui';
import { useUpdateCard } from '../hooks/use-update-card';
import type {
  Card,
  CardColumnScope,
  CreateCardInput,
  UpdateCardInput,
} from '../queries/card-queries';
import { CardForm } from './CardForm';

export interface EditCardModalProps {
  /** The card being edited, as the board shows it now; `null` keeps the modal closed. */
  card: Card | null;
  scope: CardColumnScope;
  /** Today's date in UTC: the earliest deadline the calendar offers. */
  today: string;
  onClose: () => void;
}

export function EditCardModal({ card, scope, today, onClose }: EditCardModalProps) {
  const titleRef = useRef<HTMLInputElement>(null);
  const updateCard = useUpdateCard(scope);
  return (
    <Modal
      open={card !== null}
      title="Edit card"
      size="compact"
      initialFocusRef={titleRef}
      // The request cannot be taken back, so the form stays until it is answered.
      closeDisabled={updateCard.isPending}
      onClose={onClose}
    >
      {card && (
        <EditCardForm
          // A fresh form per card, so it always starts from that card's current values.
          key={card.id}
          card={card}
          today={today}
          titleRef={titleRef}
          save={(input) => updateCard.mutateAsync({ cardId: card.id, input })}
          onSaved={onClose}
        />
      )}
    </Modal>
  );
}

interface EditCardFormProps {
  card: Card;
  today: string;
  titleRef: RefObject<HTMLInputElement | null>;
  save: (input: UpdateCardInput) => Promise<Card>;
  onSaved: () => void;
}

function EditCardForm({ card, today, titleRef, save, onSaved }: EditCardFormProps) {
  // The card as this tab knows it now. CardForm moves untouched fields along when it
  // changes, so only the fields the user changed differ from it, and only those are sent:
  // saving never reverts a field saved meanwhile elsewhere (e.g. in another tab).
  const { title, description, priority, deadline } = card;
  const current = useMemo<CreateCardInput>(
    () => ({ title, description, priority, deadline }),
    [title, description, priority, deadline],
  );
  return (
    <CardForm
      initialValues={current}
      today={today}
      // An overdue card can still be edited without moving its deadline.
      keptDeadline={deadline}
      submitLabel="Edit"
      errorFallback="Could not save this card. Try again."
      titleRef={titleRef}
      save={async (input) => {
        const changes = changedFields(current, input);
        // Nothing to send: the card on the board is already what the form shows.
        return Object.keys(changes).length > 0 ? save(changes) : card;
      }}
      onSaved={onSaved}
    />
  );
}

function changedFields(initial: CreateCardInput, next: CreateCardInput): UpdateCardInput {
  const changes: UpdateCardInput = {};
  if (next.title !== initial.title) changes.title = next.title;
  if (next.description !== initial.description) changes.description = next.description;
  if (next.priority !== initial.priority) changes.priority = next.priority;
  if (next.deadline !== initial.deadline) changes.deadline = next.deadline;
  return changes;
}
