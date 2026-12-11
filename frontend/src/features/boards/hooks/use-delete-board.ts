import { useMutation, useMutationState, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { serverErrorMessage } from '../../../lib/form-errors';
import { deleteBoard } from '../api/boards.api';
import { boardKeys, responseStatus } from '../queries/board-queries';
import type { Board } from '../types';

export const deleteBoardErrorFallback = 'Could not delete the board. Please try again.';

/**
 * Called once the server confirmed the delete (or that the board was already gone),
 * before the board leaves the cache.
 * `neighbour` is the board that takes its place in the list: the next one, else the
 * previous one, else `undefined` when no boards remain.
 */
export type BoardDeletedHandler = (boardId: string, neighbour: Board | undefined) => unknown;

/** A board that is already gone (e.g. deleted in another tab) counts as deleted. */
async function deleteBoardIfPresent(boardId: string): Promise<void> {
  try {
    await deleteBoard(boardId);
  } catch (error) {
    if (responseStatus(error) !== 404) throw error;
  }
}

/**
 * The board that takes the deleted one's place: the next one, else the previous one.
 * A refetch during the delete may already have dropped the board (and some of its
 * neighbours), so its place is looked up in the list as it was when the delete started,
 * and the nearest board that is still listed wins.
 */
function neighbourOf(boardId: string, current: Board[], before: Board[]): Board | undefined {
  const index = current.findIndex((board) => board.id === boardId);
  if (index !== -1) return current[index + 1] ?? current[index - 1];
  const at = before.findIndex((board) => board.id === boardId);
  const candidates = at === -1 ? [] : [...before.slice(at + 1), ...before.slice(0, at).reverse()];
  for (const candidate of candidates) {
    const listed = current.find((board) => board.id === candidate.id);
    if (listed) return listed;
  }
  return current[0];
}

export function useDeleteBoard(userId: string, onDeleted?: BoardDeletedHandler) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: boardKeys.deletion(userId),
    mutationFn: deleteBoardIfPresent,
    onMutate: () => queryClient.getQueryData<Board[]>(boardKeys.list(userId)) ?? [],
    // Not optimistic: the board stays in the list (and open) until the server confirms.
    onSuccess: async (_data, boardId, listBefore) => {
      const listKey = boardKeys.list(userId);
      const boards = queryClient.getQueryData<Board[]>(listKey) ?? [];
      const neighbour = neighbourOf(boardId, boards, listBefore);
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
