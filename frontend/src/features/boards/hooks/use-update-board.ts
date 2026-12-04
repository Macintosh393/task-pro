import { useMutation, useQueryClient } from '@tanstack/react-query';
import { updateBoard } from '../api/boards.api';
import { boardKeys } from '../queries/board-queries';
import type { Board, BoardInput } from '../types';

interface UpdateBoardVariables {
  boardId: string;
  input: BoardInput;
}

export function useUpdateBoard(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ boardId, input }: UpdateBoardVariables) => updateBoard(boardId, input),
    // Not optimistic: the sidebar and the board keep the old values until the server accepts.
    onSuccess: async (board) => {
      queryClient.setQueryData<Board[]>(boardKeys.list(userId), (boards) =>
        boards?.map((item) => (item.id === board.id ? board : item)),
      );
      queryClient.setQueryData(boardKeys.detail(userId, board.id), board);
      await queryClient.invalidateQueries({ queryKey: boardKeys.list(userId) });
    },
  });
}
