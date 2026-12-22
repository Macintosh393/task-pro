import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button, IconButton, Modal } from '../../../components/ui';
import { cardsKey, moveCard, type Card, type CardColumnScope } from '../queries/card-queries';

export function MoveCardAction({
  card,
  scope,
  destinations,
}: {
  card: Card;
  scope: CardColumnScope;
  destinations: readonly { id: string; title: string }[];
}) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const move = useMutation({
    mutationFn: (columnId: string) => moveCard(scope, card.id, columnId),
    onSuccess: (_response, columnId) => {
      setOpen(false);
      const sourceKey = cardsKey(scope);
      const destinationKey = cardsKey({ ...scope, columnId });
      void queryClient.invalidateQueries({ queryKey: sourceKey, exact: true });
      void queryClient.invalidateQueries({ queryKey: destinationKey, exact: true });
    },
  });

  return (
    <>
      <IconButton
        variant="ghost"
        size="small"
        icon="move"
        iconSize={16}
        aria-label={`Move card ${card.title}`}
        aria-haspopup="dialog"
        disabled={destinations.length === 0}
        onClick={() => {
          move.reset();
          setOpen(true);
        }}
      />
      {open && (
        <Modal
          open
          title="Move card"
          size="compact"
          closeDisabled={move.isPending}
          onClose={() => setOpen(false)}
        >
          <div className="flex flex-col gap-2">
            {destinations.map((column) => (
              <Button
                key={column.id}
                variant="secondary"
                className="whitespace-normal wrap-anywhere"
                disabled={move.isPending && move.variables !== column.id}
                loading={move.isPending && move.variables === column.id}
                onClick={() => {
                  if (!move.isPending) move.mutate(column.id);
                }}
              >
                {column.title}
              </Button>
            ))}
            {destinations.length === 0 && (
              <p className="text-sm text-text-description">No other columns available.</p>
            )}
            {move.isError && (
              <p role="alert" className="text-sm text-text-error">
                Could not move this card. Try again.
              </p>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
