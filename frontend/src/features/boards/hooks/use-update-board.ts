import { useMutation, useQueryClient } from '@tanstack/react-query';
import { updateBoard } from '../api/boards.api';
import { boardKeys } from '../queries/board-queries';
import type { Board, UpdateBoardInput } from '../types';

interface UpdateBoardVariables {
  boardId: string;
  input: UpdateBoardInput;
}

export function useUpdateBoard(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ boardId, input }: UpdateBoardVariables) => updateBoard(boardId, input),
    // Not optimistic: the sidebar and the board keep the old values until the server accepts.
    onSuccess: async (board) => {
      const listKey = boardKeys.list(userId);
      const detailKey = boardKeys.detail(userId, board.id);
      // A read still in flight may have been answered before the save; its late response
      // must not replace the saved board. `exact`: the board's columns live under its key.
      await Promise.all([
        queryClient.cancelQueries({ queryKey: listKey, exact: true }),
        queryClient.cancelQueries({ queryKey: detailKey, exact: true }),
      ]);
      queryClient.setQueryData<Board[]>(listKey, (boards) =>
        boards?.map((item) => (item.id === board.id ? board : item)),
      );
      queryClient.setQueryData(detailKey, board);
      await queryClient.invalidateQueries({ queryKey: listKey });
    },
  });
}
