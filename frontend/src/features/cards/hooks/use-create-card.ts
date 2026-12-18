import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  cardsKey,
  createCard,
  type Card,
  type CardColumnScope,
  type CreateCardInput,
} from '../queries/card-queries';

export function useCreateCard(scope: CardColumnScope) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateCardInput) => createCard(scope, input),
    onSuccess: async (card) => {
      const queryKey = cardsKey(scope);
      // A read still in flight may have been answered before the save; its late response
      // must not drop the new card, so it is cancelled and the card shown right away.
      await queryClient.cancelQueries({ queryKey, exact: true });
      queryClient.setQueryData<Card[]>(queryKey, (cards) => {
        if (!cards || cards.some(({ id }) => id === card.id)) return cards;
        return [...cards, card];
      });
      void queryClient.invalidateQueries({ queryKey, exact: true });
    },
  });
}
