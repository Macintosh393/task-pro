import { useMutation, useMutationState, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { serverErrorMessage } from '../../../lib/form-errors';
import { deleteBoard } from '../api/boards.api';
import { boardKeys } from '../queries/board-queries';
import type { Board } from '../types';

export const deleteBoardErrorFallback = 'Could not delete the board. Please try again.';

/**
 * Called once the server confirmed the delete, before the board leaves the cache.
 * `neighbour` is the board that takes its place in the list: the next one, else the
 * previous one, else `undefined` when no boards remain.
 */
export type BoardDeletedHandler = (boardId: string, neighbour: Board | undefined) => unknown;

export function useDeleteBoard(userId: string, onDeleted?: BoardDeletedHandler) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: boardKeys.deletion(userId),
    mutationFn: deleteBoard,
    // Not optimistic: the board stays in the list (and open) until the server confirms.
    onSuccess: async (_data, boardId) => {
      const listKey = boardKeys.list(userId);
      const boards = queryClient.getQueryData<Board[]>(listKey) ?? [];
      const index = boards.findIndex((board) => board.id === boardId);
      const neighbour = index === -1 ? undefined : (boards[index + 1] ?? boards[index - 1]);
      // Leave the deleted board first (e.g. navigate away), so that nothing still shows
      // it when its detail and columns are dropped below and nothing refetches them.
      await onDeleted?.(boardId, neighbour);
      queryClient.setQueryData<Board[]>(listKey, (current) =>
        current?.filter((board) => board.id !== boardId),
      );
      // Prefix match: the board detail and its columns, nested under it.
      queryClient.removeQueries({ queryKey: boardKeys.detail(userId, boardId) });
      await queryClient.invalidateQueries({ queryKey: listKey });
    },
  });
}

/**
 * Deletes boards without confirmation and tracks, per board, whether a delete is in flight
 * and why the last one failed. Several boards can be deleted at once.
 */
export function useBoardDeletion(userId: string, onDeleted?: BoardDeletedHandler) {
  // The handler of the latest render, so it sees the board that is open now rather than
  // the one that was open when the delete started.
  const latestOnDeleted = useRef(onDeleted);
  const mounted = useRef(false);
  useEffect(() => {
    latestOnDeleted.current = onDeleted;
  });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const mutation = useDeleteBoard(userId, (boardId, neighbour) =>
    mounted.current ? latestOnDeleted.current?.(boardId, neighbour) : undefined,
  );
  const pending = useMutationState({
    filters: { mutationKey: boardKeys.deletion(userId), status: 'pending' },
    select: (entry) => entry.state.variables as string,
  });
  const [errors, setErrors] = useState<{ userId: string; byBoard: Record<string, string> }>({
    userId,
    byBoard: {},
  });
  // Errors belong to the account they happened in.
  const byBoard = errors.userId === userId ? errors.byBoard : {};

  const setError = (boardId: string, message?: string) => {
    if (!mounted.current) return;
    setErrors((current) => {
      const rest = { ...(current.userId === userId ? current.byBoard : {}) };
      delete rest[boardId];
      return { userId, byBoard: message ? { ...rest, [boardId]: message } : rest };
    });
  };

  const remove = async (boardId: string) => {
    if (pending.includes(boardId)) return;
    setError(boardId);
    try {
      await mutation.mutateAsync(boardId);
    } catch (error) {
      setError(boardId, serverErrorMessage(error, deleteBoardErrorFallback));
    }
  };

  return {
    remove,
    isDeleting: (boardId: string) => pending.includes(boardId),
    errorFor: (boardId: string): string | undefined => byBoard[boardId],
  };
}
