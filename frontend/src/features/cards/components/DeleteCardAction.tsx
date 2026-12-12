import { useMutation, useQueryClient } from '@tanstack/react-query';
import { IconButton } from '../../../components/ui';
import { cardsKey, deleteCard, type Card, type CardColumnScope } from '../queries/card-queries';

export function DeleteCardAction({ card, scope }: { card: Card; scope: CardColumnScope }) {
  const queryClient = useQueryClient();
  const queryKey = cardsKey(scope);
  const deletion = useMutation({
    mutationFn: () => deleteCard(scope, card.id),
    onSuccess: async () => {
      await queryClient.cancelQueries({ queryKey, exact: true });
      queryClient.setQueryData<Card[]>(queryKey, (cards) =>
        cards?.filter((current) => current.id !== card.id),
      );
      void queryClient.invalidateQueries({ queryKey, exact: true });
    },
  });

  return (
    <div className="flex flex-col items-end">
      <IconButton
        variant="ghost"
        size="small"
        icon="trash"
        iconSize={16}
        aria-label={`Delete card ${card.title}`}
        loading={deletion.isPending}
        onClick={() => {
          if (!deletion.isPending) deletion.mutate();
        }}
      />
      {deletion.isError && (
        <p role="alert" className="max-w-36 text-right text-xs text-text-error">
          Could not delete this card. Try again.
        </p>
      )}
    </div>
  );
}
