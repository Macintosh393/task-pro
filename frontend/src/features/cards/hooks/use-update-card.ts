import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  cardsKey,
  updateCard,
  type Card,
  type CardColumnScope,
  type UpdateCardInput,
} from '../queries/card-queries';

interface UpdateCardVariables {
  cardId: string;
  input: UpdateCardInput;
}

export function useUpdateCard(scope: CardColumnScope) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ cardId, input }: UpdateCardVariables) => updateCard(scope, cardId, input),
    // Not optimistic: the board keeps showing the saved card until the server accepts.
    onSuccess: async (card) => {
      const queryKey = cardsKey(scope);
      // A read still in flight may have been answered before the save; its late response
      // must not bring the old values back.
      await queryClient.cancelQueries({ queryKey, exact: true });
      queryClient.setQueryData<Card[]>(queryKey, (cards) =>
        cards?.map((item) => (item.id === card.id ? card : item)),
      );
      void queryClient.invalidateQueries({ queryKey, exact: true });
    },
  });
}
