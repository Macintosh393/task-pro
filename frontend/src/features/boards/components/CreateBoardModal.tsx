import { useRef } from 'react';
import { Modal } from '../../../components/ui';
import { useCreateBoard } from '../hooks/use-create-board';
import type { Board } from '../types';
import { createBoardDefaults } from '../validation/create-board.schema';
import { BoardForm } from './BoardForm';

export interface CreateBoardModalProps {
  open: boolean;
  userId: string;
  onClose: () => void;
  onCreated: (board: Board) => void;
}

export function CreateBoardModal({ open, userId, onClose, onCreated }: CreateBoardModalProps) {
  const titleRef = useRef<HTMLInputElement>(null);
  const createBoard = useCreateBoard(userId);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New board"
      size="compact"
      initialFocusRef={titleRef}
    >
      {open && (
        <BoardForm
          initialValues={createBoardDefaults}
          submitLabel="Create"
          errorFallback="Could not create the board. Please try again."
          titleRef={titleRef}
          save={createBoard.mutateAsync}
          onSaved={onCreated}
        />
      )}
    </Modal>
  );
}
