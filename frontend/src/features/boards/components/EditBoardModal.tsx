import { useRef } from 'react';
import { Modal } from '../../../components/ui';
import { useUpdateBoard } from '../hooks/use-update-board';
import type { Board } from '../types';
import { BoardForm } from './BoardForm';

export interface EditBoardModalProps {
  /** The board being edited; `null` keeps the modal closed. */
  board: Pick<Board, 'id' | 'title' | 'icon' | 'background'> | null;
  userId: string;
  onClose: () => void;
  onSaved: (board: Board) => void;
}

export function EditBoardModal({ board, userId, onClose, onSaved }: EditBoardModalProps) {
  const titleRef = useRef<HTMLInputElement>(null);
  const updateBoard = useUpdateBoard(userId);
  return (
    <Modal
      open={board !== null}
      onClose={onClose}
      title="Edit board"
      size="compact"
      initialFocusRef={titleRef}
    >
      {board && (
        <BoardForm
          // A fresh form per board, so it always starts from that board's current values.
          key={board.id}
          initialValues={{ title: board.title, icon: board.icon, background: board.background }}
          submitLabel="Edit"
          errorFallback="Could not save the board. Please try again."
          titleRef={titleRef}
          save={(input) => updateBoard.mutateAsync({ boardId: board.id, input })}
          onSaved={onSaved}
        />
      )}
    </Modal>
  );
}
