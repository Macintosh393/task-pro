import { useMutation, useMutationState, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { serverErrorMessage } from '../../../lib/form-errors';
import { boardKeys } from '../../boards/queries/board-queries';
import { deleteColumn } from '../api/columns.api';
import { columnKeys } from '../queries/column-queries';
import type { Column } from '../types';

export const deleteColumnErrorFallback = 'Could not delete the column. Please try again.';

const isNotFound = (error: unknown) =>
  (error as { response?: { status?: number } } | null)?.response?.status === 404;

export function useDeleteColumn(userId: string, boardId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: columnKeys.deletion(userId, boardId),
    // 404: the column (or its whole board) is already gone, e.g. deleted in another tab.
    // That is the outcome the user asked for, so it settles like a successful delete.
    mutationFn: async (columnId: string) => {
      try {
        await deleteColumn(boardId, columnId);
        return { alreadyGone: false };
      } catch (error) {
        if (isNotFound(error)) return { alreadyGone: true };
        throw error;
      }
    },
    // Not optimistic: the column and its cards stay on the board until the server confirms.
    onSuccess: async ({ alreadyGone }, columnId) => {
      const list = columnKeys.list(userId, boardId);
      // A list request still in flight may have been answered before the delete and would
      // bring the column back when it lands; drop it; the invalidation below fetches anew.
      await queryClient.cancelQueries({ queryKey: list });
      queryClient.setQueryData<Column[]>(list, (columns) =>
        columns?.filter((column) => column.id !== columnId),
      );
      // After a 404 the board itself may be gone too; refetch it so that shows as not found.
      await queryClient.invalidateQueries({
        queryKey: alreadyGone ? boardKeys.detail(userId, boardId) : list,
      });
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
  // Errors belong to the visit of the board they happened on: opening another board, or the
  // same one again later, starts clean.
  if (errors.boardId !== boardId) setErrors({ boardId, byColumn: {} });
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
