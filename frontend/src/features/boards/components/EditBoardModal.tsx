import { useRef, useState, type RefObject } from 'react';
import { Modal } from '../../../components/ui';
import { useUpdateBoard } from '../hooks/use-update-board';
import type { Board, BoardInput, UpdateBoardInput } from '../types';
import { BoardForm } from './BoardForm';

type EditableBoard = Pick<Board, 'id' | 'title' | 'icon' | 'background'>;

export interface EditBoardModalProps {
  /** The board being edited; `null` keeps the modal closed. */
  board: EditableBoard | null;
  userId: string;
  onClose: () => void;
  onSaved: (board: Board) => void;
}

export function EditBoardModal({ board, userId, onClose, onSaved }: EditBoardModalProps) {
  const titleRef = useRef<HTMLInputElement>(null);
  return (
    <Modal
      open={board !== null}
      onClose={onClose}
      title="Edit board"
      size="compact"
      initialFocusRef={titleRef}
    >
      {board && (
        <EditBoardForm
          // A fresh form per board, so it always starts from that board's current values.
          key={board.id}
          board={board}
          userId={userId}
          titleRef={titleRef}
          onSaved={onSaved}
        />
      )}
    </Modal>
  );
}

interface EditBoardFormProps {
  board: EditableBoard;
  userId: string;
  titleRef: RefObject<HTMLInputElement | null>;
  onSaved: (board: Board) => void;
}

function EditBoardForm({ board, userId, titleRef, onSaved }: EditBoardFormProps) {
  const updateBoard = useUpdateBoard(userId);
  // The values the form opened with, kept even if the board changes meanwhile (e.g. saved
  // in another tab). Only the fields the user changed from them are sent, so saving here
  // never reverts a field this form did not touch.
  const [initialValues] = useState<BoardInput>(() => ({
    title: board.title,
    icon: board.icon,
    background: board.background,
  }));
  return (
    <BoardForm
      initialValues={initialValues}
      submitLabel="Edit"
      errorFallback="Could not save the board. Please try again."
      titleRef={titleRef}
      save={(input) =>
        updateBoard.mutateAsync({ boardId: board.id, input: changedFields(initialValues, input) })
      }
      onSaved={onSaved}
    />
  );
}

function changedFields(initial: BoardInput, next: BoardInput): UpdateBoardInput {
  const changes: UpdateBoardInput = {};
  if (next.title !== initial.title) changes.title = next.title;
  if (next.icon !== initial.icon) changes.icon = next.icon;
  if (next.background !== initial.background) changes.background = next.background;
  return changes;
}
