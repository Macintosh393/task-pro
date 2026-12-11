import { useMutation, useQueryClient } from '@tanstack/react-query';
import { updateColumn } from '../api/columns.api';
import { columnKeys } from '../queries/column-queries';
import type { Column, UpdateColumnInput } from '../types';

interface UpdateColumnVariables {
  boardId: string;
  columnId: string;
  input: UpdateColumnInput;
}

export function useUpdateColumn(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ boardId, columnId, input }: UpdateColumnVariables) =>
      updateColumn(boardId, columnId, input),
    // Not optimistic: the board keeps the old title until the server accepts the new one.
    // The board comes from the variables, so switching boards mid-request updates the right one.
    onSuccess: (column, { boardId }) => {
      queryClient.setQueryData<Column[]>(columnKeys.list(userId, boardId), (columns) =>
        columns?.map((item) => (item.id === column.id ? column : item)),
      );
      // Not awaited: the new title is already in the cache, so the modal closes without the refetch.
      void queryClient.invalidateQueries({ queryKey: columnKeys.list(userId, boardId) });
    },
  });
}
