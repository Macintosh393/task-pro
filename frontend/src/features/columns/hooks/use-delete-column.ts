import { useMutation, useMutationState, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { serverErrorMessage } from '../../../lib/form-errors';
import { deleteColumn } from '../api/columns.api';
import { columnKeys } from '../queries/column-queries';
import type { Column } from '../types';

export const deleteColumnErrorFallback = 'Could not delete the column. Please try again.';

export function useDeleteColumn(userId: string, boardId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: columnKeys.deletion(userId, boardId),
    mutationFn: (columnId: string) => deleteColumn(boardId, columnId),
    // Not optimistic: the column and its cards stay on the board until the server confirms.
    onSuccess: async (_data, columnId) => {
      queryClient.setQueryData<Column[]>(columnKeys.list(userId, boardId), (columns) =>
        columns?.filter((column) => column.id !== columnId),
      );
      await queryClient.invalidateQueries({ queryKey: columnKeys.list(userId, boardId) });
    },
  });
}

/**
 * Deletes columns of one board without confirmation and tracks, per column, whether a delete
 * is in flight and why the last one failed. Several columns can be deleted at once.
 */
export function useColumnDeletion(userId: string, boardId: string) {
  const mutation = useDeleteColumn(userId, boardId);
  const pending = useMutationState({
    filters: { mutationKey: columnKeys.deletion(userId, boardId), status: 'pending' },
    select: (entry) => entry.state.variables as string,
  });
  const [errors, setErrors] = useState<{ boardId: string; byColumn: Record<string, string> }>({
    boardId,
    byColumn: {},
  });
  // Errors belong to the board they happened on; another board starts clean.
  const byColumn = errors.boardId === boardId ? errors.byColumn : {};
  // The board on screen now; a delete that fails after the user moved on reports nothing.
  const shownBoard = useRef(boardId);
  useEffect(() => {
    shownBoard.current = boardId;
  }, [boardId]);

  const setError = (columnId: string, message?: string) => {
    if (shownBoard.current !== boardId) return;
    setErrors((current) => {
      const rest = { ...(current.boardId === boardId ? current.byColumn : {}) };
      delete rest[columnId];
      return { boardId, byColumn: message ? { ...rest, [columnId]: message } : rest };
    });
  };

  const remove = async (columnId: string) => {
    if (pending.includes(columnId)) return;
    setError(columnId);
    try {
      await mutation.mutateAsync(columnId);
    } catch (error) {
      setError(columnId, serverErrorMessage(error, deleteColumnErrorFallback));
    }
  };

  return {
    remove,
    isDeleting: (columnId: string) => pending.includes(columnId),
    errorFor: (columnId: string): string | undefined => byColumn[columnId],
  };
}
