import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  cardsKey,
  updateCard,
  type Card,
  type CardColumnScope,
  type UpdateCardInput,
} from '../queries/card-queries';

interface UpdateCardVariables {
  scope: CardColumnScope;
  cardId: string;
  input: UpdateCardInput;
}

export function useUpdateCard() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ scope, cardId, input }: UpdateCardVariables) => updateCard(scope, cardId, input),
    // Not optimistic: the board keeps showing the saved card until the server accepts.
    // The column comes from the variables, not the hook: the user may leave the board while the
    // request is pending, and the saved card still belongs to the list it was edited in.
    onSuccess: async (card, { scope }) => {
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
