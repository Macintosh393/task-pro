import { useMutation, useQueryClient } from '@tanstack/react-query';
import { createColumn } from '../api/columns.api';
import { columnKeys } from '../queries/column-queries';
import type { Column, CreateColumnInput } from '../types';

interface CreateColumnVariables {
  boardId: string;
  input: CreateColumnInput;
}

export function useCreateColumn(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ boardId, input }: CreateColumnVariables) => createColumn(boardId, input),
    // The board comes from the variables, not the hook: the user may switch boards while the
    // request is pending, and the column still belongs to the board it was created on.
    onSuccess: (column, { boardId }) => {
      // The backend appends, so the new column goes last, right before Add another column.
      queryClient.setQueryData<Column[]>(columnKeys.list(userId, boardId), (columns) =>
        columns && !columns.some((item) => item.id === column.id) ? [...columns, column] : columns,
      );
      // Not awaited: the column is already in the cache, so the modal closes without the refetch.
      void queryClient.invalidateQueries({ queryKey: columnKeys.list(userId, boardId) });
    },
  });
}
